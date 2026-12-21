/** An image as straight (not premultiplied) RGBA, 8 bits per channel, row by row. */
export interface RgbaImage {
  width: number;
  height: number;
  /** `width * height * 4` bytes: red, green, blue, alpha. */
  data: Uint8ClampedArray;
}

/** An 8-bit RGB colour. */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/**
 * Which engine fits an image.
 *
 * - `graphic`: a logo, icon, illustration or screenshot on a plain background.
 *   Removed by colour, exactly, without a model.
 * - `photo`: anything else. Needs a segmentation model ({@link MaskModel}).
 */
export type ImageKind = "graphic" | "photo";

/** What {@link classifyImage} found. */
export interface Classification {
  /** The engine that fits the image. */
  kind: ImageKind;
  /** True when the image already has transparent pixels; there may be nothing to remove. */
  alreadyTransparent: boolean;
  /** The background colour read from the border, when the border is plain. */
  background: Rgb | null;
  /** Share of border pixels that match {@link background}, 0 to 1. */
  borderMatch: number;
  /** Share of foreground pixels covered by the 16 most common colours, 0 to 1. */
  flatness: number;
}

/** Options for {@link removeGraphicBackground}. */
export interface GraphicOptions {
  /**
   * Also clear background-coloured areas that the subject encloses, such as
   * the inside of an "o". Default `true`. Set it to `false` for a badge with
   * white lettering on a white page, where the enclosed white is part of the
   * design.
   */
  clearEnclosed?: boolean;
  /** Use this background colour instead of reading it from the border. */
  background?: Rgb;
}

/** Why the graphic engine refused an image. */
export type GraphicFailure =
  /** The border is not one plain colour, so there is no single background to remove. */
  | "NO_PLAIN_BACKGROUND"
  /** After removal nothing (or almost nothing) is left. */
  | "NOTHING_LEFT"
  /** The background colour covers less than 2 % of the image; nothing to remove. */
  | "NO_BACKGROUND";

/** The result of a removal. */
export type RemovalResult =
  | {
      status: "removed";
      /** The image with a transparent background, at the input's full size. */
      image: RgbaImage;
      /** The engine that produced it. */
      kind: ImageKind;
      /** The background colour that was removed (graphic engine only). */
      background: Rgb | null;
      /** Number of enclosed background areas found (graphic engine only). */
      enclosedAreas: number;
    }
  | { status: "not_removed"; reason: GraphicFailure };

/**
 * A segmentation model: takes the image resized to `inputSize × inputSize`
 * as a normalised NCHW float tensor and returns one value per pixel, the
 * foreground probability before or after a sigmoid (see {@link logits}).
 *
 * The package does not ship or load a model itself, so that it stays free of
 * dependencies; the browser and Node entry points wire one up with ONNX
 * Runtime.
 */
export interface MaskModel {
  /** Edge length of the square input the model expects, such as 1024. */
  inputSize: number;
  /** Per-channel mean and standard deviation used to normalise 0–1 RGB. */
  mean: [number, number, number];
  std: [number, number, number];
  /** True when {@link run} returns raw logits that still need a sigmoid. */
  logits: boolean;
  /** Runs the model on a `1 × 3 × inputSize × inputSize` tensor. */
  run(input: Float32Array): Promise<Float32Array>;
}
