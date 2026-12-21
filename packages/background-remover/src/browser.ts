/**
 * `@wingbackcloud/background-remover/browser`: decoding, encoding and an
 * ONNX Runtime Web model for the photo engine. Everything runs on the
 * visitor's device; nothing is uploaded.
 *
 * Works in a Web Worker (recommended, so the page stays responsive while the
 * model runs) and on the main thread.
 *
 * ONNX Runtime is passed in rather than imported, so this package keeps no
 * dependencies and the page decides which build (WebGPU or WebAssembly) to
 * load and from where:
 *
 * ```ts
 * import * as ort from "onnxruntime-web/webgpu";
 * import { createOnnxModel, decodeImage, fetchModel, removeBackground } from "@wingbackcloud/background-remover/browser";
 *
 * const bytes = await fetchModel("/models/birefnet-lite.onnx");
 * const model = await createOnnxModel(ort, bytes);
 * const result = await removeBackground(await decodeImage(file), { model });
 * ```
 */
import type { MaskModel, RgbaImage } from "./types.js";

export * from "./index.js";

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;

function makeCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function context2d(
  canvas: AnyCanvas,
): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D {
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new Error("background-remover: 2D canvas is not available");
  return ctx;
}

/** Largest image, in pixels, that {@link decodeImage} accepts (about 50 megapixels). */
export const MAX_PIXELS = 50_000_000;

/**
 * Decodes an image file (PNG, JPEG, WebP, GIF, AVIF, whatever the browser
 * reads) into straight RGBA at its full size.
 *
 * @throws When the browser cannot decode the file, or it is larger than {@link MAX_PIXELS}.
 */
export async function decodeImage(file: Blob): Promise<RgbaImage> {
  const bitmap = await createImageBitmap(file, {
    premultiplyAlpha: "none",
    colorSpaceConversion: "none",
  });
  try {
    const { width, height } = bitmap;
    if (width * height > MAX_PIXELS) throw new Error("background-remover: image is too large");
    const ctx = context2d(makeCanvas(width, height));
    ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, width, height);
    return { width, height, data };
  } finally {
    bitmap.close();
  }
}

/** Encodes an RGBA image as a PNG file. */
export async function encodePng(img: RgbaImage): Promise<Blob> {
  const canvas = makeCanvas(img.width, img.height);
  const ctx = context2d(canvas);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type: "image/png" });
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("PNG encoding failed"))),
      "image/png",
    ),
  );
}

/** The parts of ONNX Runtime Web this module uses. */
export interface OrtLike {
  InferenceSession: {
    create(model: ArrayBuffer | Uint8Array, options?: Record<string, unknown>): Promise<OrtSession>;
  };
  Tensor: new (type: "float32", data: Float32Array, dims: number[]) => unknown;
  env?: unknown;
}

interface OrtSession {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run(feeds: Record<string, unknown>): Promise<Record<string, { data: unknown }>>;
  release?(): Promise<void>;
}

/** Options for {@link createOnnxModel}. */
export interface OnnxModelOptions {
  /** Execution providers in order of preference. Default `["webgpu", "wasm"]`. */
  executionProviders?: string[];
  /** Input edge length. Default 1024 (BiRefNet). */
  inputSize?: number;
}

/**
 * A {@link MaskModel} for a BiRefNet-style ONNX model (ImageNet
 * normalisation, logits out), run with ONNX Runtime Web.
 */
export async function createOnnxModel(
  ort: OrtLike,
  model: ArrayBuffer | Uint8Array,
  options: OnnxModelOptions = {},
): Promise<MaskModel & { executionProvider: string; release(): Promise<void> }> {
  const size = options.inputSize ?? 1024;
  const providers = options.executionProviders ?? ["webgpu", "wasm"];
  let session: OrtSession | null = null;
  let used = "";
  let lastError: unknown;
  // Try each provider on its own, so a failing WebGPU adapter falls back to
  // WebAssembly instead of failing the whole tool.
  for (const provider of providers) {
    try {
      session = await ort.InferenceSession.create(model, {
        executionProviders: [provider],
        graphOptimizationLevel: "all",
      });
      used = provider;
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!session)
    throw lastError instanceof Error
      ? lastError
      : new Error("background-remover: model failed to load");
  const s = session;
  return {
    inputSize: size,
    mean: [0.485, 0.456, 0.406],
    std: [0.229, 0.224, 0.225],
    logits: true,
    executionProvider: used,
    async run(input) {
      const feeds = { [s.inputNames[0]!]: new ort.Tensor("float32", input, [1, 3, size, size]) };
      const out = await s.run(feeds);
      return out[s.outputNames[0]!]!.data as Float32Array;
    },
    async release() {
      await s.release?.();
    },
  };
}

/** Options for {@link fetchModel}. */
export interface FetchModelOptions {
  /** Called with bytes received and total (0 when unknown). */
  onProgress?: (received: number, total: number) => void;
  /** Cache Storage name. Default `"wingback-background-remover"`. Set to `null` to skip caching. */
  cacheName?: string | null;
}

/**
 * Downloads a model with progress, keeping it in Cache Storage so later
 * visits load it from disk. Pass several URLs for a model split into parts
 * (static hosts often cap the size of one file); they are joined in order.
 * Use versioned URLs: a new model needs new URLs.
 */
export async function fetchModel(
  urls: string | string[],
  options: FetchModelOptions = {},
): Promise<ArrayBuffer> {
  const parts = typeof urls === "string" ? [urls] : urls;
  const cacheName =
    options.cacheName === undefined ? "wingback-background-remover" : options.cacheName;
  const cache =
    cacheName && typeof caches !== "undefined"
      ? await caches.open(cacheName).catch(() => null)
      : null;
  const cacheKey = parts.length === 1 ? parts[0]! : `${parts[0]!}#${parts.length}`;
  const cached = cache ? await cache.match(cacheKey).catch(() => undefined) : undefined;
  if (cached) {
    const buffer = await cached.arrayBuffer();
    options.onProgress?.(buffer.byteLength, buffer.byteLength);
    return buffer;
  }
  // Start every part at once; report progress over all of them.
  const responses = await Promise.all(parts.map((url) => fetch(url)));
  for (const r of responses) {
    if (!r.ok || !r.body)
      throw new Error(`background-remover: model download failed (${r.status})`);
  }
  const total = responses.reduce((sum, r) => sum + Number(r.headers.get("content-length") ?? 0), 0);
  let received = 0;
  const chunks = await Promise.all(
    responses.map(async (r) => {
      const reader = r.body!.getReader();
      const list: Uint8Array[] = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        list.push(value);
        received += value.byteLength;
        options.onProgress?.(received, total);
      }
      return list;
    }),
  );
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const list of chunks) {
    for (const chunk of list) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  }
  if (cache) {
    // Store a copy; a full disk must not break the tool.
    await cache
      .put(
        cacheKey,
        new Response(bytes.slice(), { headers: { "content-type": "application/octet-stream" } }),
      )
      .catch(() => undefined);
  }
  return bytes.buffer;
}
