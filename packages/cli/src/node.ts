/**
 * `@wingbackcloud/background-remover-cli`: the background remover for files
 * in Node. Decodes PNG and JPEG, runs the engine that fits each image and
 * writes a transparent PNG.
 *
 * Graphics need nothing else. Photos need the segmentation model file and
 * `onnxruntime-node` (an optional peer dependency): see the README.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import {
  classifyImage,
  removeBackground,
  type ImageKind,
  type MaskModel,
  type RemovalResult,
  type RgbaImage,
} from "@wingbackcloud/background-remover";

/** Plain-English text for every reason an image can be refused. */
export const REASON_TEXT: Record<string, string> = {
  NO_PLAIN_BACKGROUND:
    "the background is not one plain colour; this needs the photo engine (--model)",
  NO_BACKGROUND: "there is hardly any background to remove",
  NOTHING_LEFT: "nothing would be left; the subject may have the same colour as the background",
  ALREADY_TRANSPARENT: "the image already has a transparent background",
};

/** Decodes a PNG file into RGBA. */
export function decodePng(buf: Buffer): RgbaImage {
  const png = PNG.sync.read(buf);
  return { width: png.width, height: png.height, data: new Uint8ClampedArray(png.data) };
}

/** Decodes a JPEG file into RGBA. */
export function decodeJpeg(buf: Buffer): RgbaImage {
  const raw = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 2048 });
  return { width: raw.width, height: raw.height, data: new Uint8ClampedArray(raw.data) };
}

/**
 * Decodes a PNG or JPEG by its first bytes.
 *
 * @throws For any other format.
 */
export function decodeImage(buf: Buffer, name = "input"): RgbaImage {
  if (buf[0] === 0x89 && buf[1] === 0x50) return decodePng(buf);
  if (buf[0] === 0xff && buf[1] === 0xd8) return decodeJpeg(buf);
  throw new Error(`${name}: only PNG and JPEG files are supported here`);
}

/** Encodes RGBA as PNG. */
export function encodePng(img: RgbaImage): Buffer {
  const png = new PNG({ width: img.width, height: img.height });
  png.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength);
  return PNG.sync.write(png);
}

/**
 * Loads a BiRefNet-style ONNX model with ONNX Runtime for Node.
 *
 * @throws When `onnxruntime-node` is not installed or the file cannot be read.
 */
export async function loadModel(path: string): Promise<MaskModel> {
  let ort: typeof import("onnxruntime-node");
  try {
    ort = await import("onnxruntime-node");
  } catch {
    throw new Error("Photos need onnxruntime-node: npm install onnxruntime-node");
  }
  const session = await ort.InferenceSession.create(path, { logSeverityLevel: 3 });
  const input = session.inputNames[0]!;
  const output = session.outputNames[0]!;
  return {
    inputSize: 1024,
    mean: [0.485, 0.456, 0.406],
    std: [0.229, 0.224, 0.225],
    logits: true,
    async run(data) {
      const result = await session.run({
        [input]: new ort.Tensor("float32", data, [1, 3, 1024, 1024]),
      });
      return result[output]!.data as Float32Array;
    },
  };
}

/** Options for {@link removePath}. */
export interface PathOptions {
  /** Directory for the output; default next to the input. */
  outDir?: string;
  /** Analyse only; write nothing. */
  dryRun?: boolean;
  /** Force an engine. */
  kind?: ImageKind;
  /** Keep background-coloured areas the subject encloses. */
  keepEnclosed?: boolean;
  /** Model for photos. */
  model?: MaskModel;
}

/** What {@link removePath} did with one file. */
export interface PathResult {
  input: string;
  /** The engine the image was classified for. */
  classified: ImageKind;
  result: RemovalResult | { status: "not_removed"; reason: "ALREADY_TRANSPARENT" };
  /** The file written, when one was. */
  written?: string;
}

/**
 * Removes the background from one file and writes `<name>_transparent.png`.
 *
 * @throws When the file cannot be read or decoded.
 */
export async function removePath(input: string, options: PathOptions = {}): Promise<PathResult> {
  let buf: Buffer;
  try {
    buf = readFileSync(input);
  } catch (error) {
    throw new Error(`${input}: ${(error as Error).message}`);
  }
  const img = decodeImage(buf, input);
  const cls = classifyImage(img);
  if (cls.alreadyTransparent && !options.kind) {
    return {
      input,
      classified: cls.kind,
      result: { status: "not_removed", reason: "ALREADY_TRANSPARENT" },
    };
  }
  const result = await removeBackground(img, {
    ...(options.kind ? { kind: options.kind } : {}),
    ...(options.model ? { model: options.model } : {}),
    clearEnclosed: !options.keepEnclosed,
  });
  if (result.status !== "removed" || options.dryRun) return { input, classified: cls.kind, result };
  const dir = options.outDir ?? dirname(input);
  mkdirSync(dir, { recursive: true });
  const written = join(dir, `${basename(input, extname(input))}_transparent.png`);
  writeFileSync(written, encodePng(result.image));
  return { input, classified: cls.kind, result, written };
}
