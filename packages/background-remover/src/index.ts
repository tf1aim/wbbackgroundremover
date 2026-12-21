/**
 * `@wingbackcloud/background-remover`: remove the background from an image.
 *
 * Two engines, chosen per image by {@link classifyImage}:
 *
 * - **graphic**: logos, icons, illustrations and screenshots on a plain
 *   background. Removed by colour, exactly, with no model.
 * - **photo**: everything else. A segmentation model ({@link MaskModel})
 *   finds the subject; the package scales its mask to full resolution and
 *   takes the background colour out of the edges.
 *
 * Pure TypeScript with no dependencies. The browser entry point
 * (`@wingbackcloud/background-remover/browser`) and the CLI package add
 * decoding, encoding and a model.
 */
import { classifyImage } from "./classify.js";
import { removeGraphicBackground } from "./graphic.js";
import { removePhotoBackground, type PhotoOptions } from "./photo.js";
import type { GraphicOptions, ImageKind, MaskModel, RemovalResult, RgbaImage } from "./types.js";

export * from "./types.js";
export { classifyImage, GRAPHIC_BORDER_MATCH, GRAPHIC_FLATNESS } from "./classify.js";
export { removeGraphicBackground, thresholds } from "./graphic.js";
export { removePhotoBackground, predictMask, type PhotoOptions } from "./photo.js";
export { readBorder, type BorderReading } from "./border.js";

/** Options for {@link removeBackground}. */
export interface RemoveOptions extends GraphicOptions, PhotoOptions {
  /** Force an engine instead of choosing one from the image. */
  kind?: ImageKind;
  /**
   * The model for photos. Without one, a photo is refused with
   * `NO_PLAIN_BACKGROUND` unless the graphic engine can handle it.
   */
  model?: MaskModel;
}

/**
 * Removes the background with the engine that fits the image (or the one
 * named in `options.kind`). When the graphic engine is chosen automatically
 * but refuses the image, and a model is available, the photo engine runs.
 */
export async function removeBackground(
  img: RgbaImage,
  options: RemoveOptions = {},
): Promise<RemovalResult> {
  const kind = options.kind ?? classifyImage(img).kind;
  if (kind === "graphic" || !options.model) {
    const result = removeGraphicBackground(img, options);
    if (result.status === "removed" || options.kind === "graphic" || !options.model) return result;
  }
  return removePhotoBackground(img, options.model, options);
}
