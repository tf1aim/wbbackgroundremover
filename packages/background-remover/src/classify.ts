/**
 * Deciding which engine fits an image.
 *
 * A graphic has a plain border and is made of few flat colours. A product
 * photo on a white studio background also has a plain border, but its
 * subject is full of shading, so it has many colours: the flatness test is
 * what sends it to the photo engine, whose model handles near-white edges and
 * soft shadows better than a colour cut-off.
 */
import { BORDER_TOLERANCE, distanceAt, readBorder } from "./border.js";
import { thresholds } from "./graphic.js";
import type { Classification, RgbaImage } from "./types.js";

/** Share of border pixels that must match for a graphic. */
export const GRAPHIC_BORDER_MATCH = 0.9;
/** Share of subject pixels the 16 most common colours must cover for a graphic. */
export const GRAPHIC_FLATNESS = 0.6;
/** Pixels sampled for the flatness test, at most. */
const FLATNESS_SAMPLES = 200_000;

/** Classifies an image as a `graphic` or a `photo`; see {@link Classification}. */
export function classifyImage(img: RgbaImage): Classification {
  const { data, width, height } = img;
  const n = width * height;
  let transparent = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 250) transparent++;
  const alreadyTransparent = transparent > n * 0.005;

  const border = readBorder(img);
  const background = border.match >= 0.5 ? border.background : null;
  const { high } = thresholds(border.noise);

  // Flatness: quantise subject pixels to 4 bits per channel and see how much
  // of the subject the 16 biggest bins cover.
  const bins = new Uint32Array(4096);
  let counted = 0;
  const stride = Math.max(1, Math.floor(n / FLATNESS_SAMPLES));
  for (let p = 0; p < n; p += stride) {
    const i = p * 4;
    if (data[i + 3]! < 250) continue;
    if (background && distanceAt(data, i, background) < Math.max(high, BORDER_TOLERANCE)) continue;
    bins[((data[i]! >> 4) << 8) | ((data[i + 1]! >> 4) << 4) | (data[i + 2]! >> 4)]!++;
    counted++;
  }
  const top = Array.from(bins)
    .sort((a, b) => b - a)
    .slice(0, 16)
    .reduce((s, v) => s + v, 0);
  const flatness = counted > 0 ? top / counted : 1;

  const kind =
    background && border.match >= GRAPHIC_BORDER_MATCH && flatness >= GRAPHIC_FLATNESS
      ? "graphic"
      : "photo";
  return { kind, alreadyTransparent, background, borderMatch: border.match, flatness };
}
