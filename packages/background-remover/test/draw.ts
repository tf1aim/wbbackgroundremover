/** Test images drawn in code, anti-aliased by supersampling. */
import type { Rgb, RgbaImage } from "../src/index.js";

/** A shape as a function: is the point (x, y) inside? */
export type Shape = (x: number, y: number) => boolean;

export const disc =
  (cx: number, cy: number, r: number): Shape =>
  (x, y) =>
    (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
export const ring =
  (cx: number, cy: number, r: number, inner: number): Shape =>
  (x, y) => {
    const d = (x - cx) ** 2 + (y - cy) ** 2;
    return d <= r * r && d >= inner * inner;
  };
export const rect =
  (x0: number, y0: number, x1: number, y1: number): Shape =>
  (x, y) =>
    x >= x0 && x < x1 && y >= y0 && y < y1;

/**
 * Draws layers of shapes over a background. Each pixel is sampled 4 × 4
 * times, so edges are anti-aliased like a real rendering. Returns the input
 * image and the true cut-out (the layers on transparency).
 */
export function draw(
  width: number,
  height: number,
  background: Rgb,
  layers: { shape: Shape; color: Rgb }[],
): { input: RgbaImage; truth: RgbaImage } {
  const input = new Uint8ClampedArray(width * height * 4);
  const truth = new Uint8ClampedArray(width * height * 4);
  const S = 4;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0,
        g = 0,
        b = 0,
        cover = 0;
      for (let j = 0; j < S; j++) {
        for (let i = 0; i < S; i++) {
          const px = x + (i + 0.5) / S;
          const py = y + (j + 0.5) / S;
          let hit: Rgb | null = null;
          for (const l of layers) if (l.shape(px, py)) hit = l.color;
          if (hit) {
            r += hit.r;
            g += hit.g;
            b += hit.b;
            cover++;
          }
        }
      }
      const k = (y * width + x) * 4;
      const a = cover / (S * S);
      truth[k] = cover ? r / cover : 0;
      truth[k + 1] = cover ? g / cover : 0;
      truth[k + 2] = cover ? b / cover : 0;
      truth[k + 3] = a * 255;
      input[k] = (cover ? r / cover : 0) * a + background.r * (1 - a);
      input[k + 1] = (cover ? g / cover : 0) * a + background.g * (1 - a);
      input[k + 2] = (cover ? b / cover : 0) * a + background.b * (1 - a);
      input[k + 3] = 255;
    }
  }
  return { input: { width, height, data: input }, truth: { width, height, data: truth } };
}

/** Mean absolute alpha difference, 0–1. */
export function alphaError(a: RgbaImage, b: RgbaImage): number {
  let sum = 0;
  for (let i = 3; i < a.data.length; i += 4) sum += Math.abs(a.data[i]! - b.data[i]!);
  return sum / (a.data.length / 4) / 255;
}

/** Alpha at (x, y), 0–255. */
export function alphaAt(img: RgbaImage, x: number, y: number): number {
  return img.data[(y * img.width + x) * 4 + 3]!;
}

/** Deterministic noise image (a "photo" with no plain background). */
export function noise(width: number, height: number, seed = 1): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  let s = seed;
  for (let i = 0; i < data.length; i += 4) {
    s = (s * 1103515245 + 12345) >>> 0;
    data[i] = s & 255;
    data[i + 1] = (s >> 8) & 255;
    data[i + 2] = (s >> 16) & 255;
    data[i + 3] = 255;
  }
  return { width, height, data };
}

export const WHITE: Rgb = { r: 255, g: 255, b: 255 };
export const INK: Rgb = { r: 30, g: 30, b: 36 };
export const RED: Rgb = { r: 250, g: 53, b: 73 };
export const BLUE: Rgb = { r: 30, g: 80, b: 200 };
