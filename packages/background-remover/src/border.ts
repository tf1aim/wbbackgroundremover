/**
 * Reading the background colour from an image's border.
 *
 * A logo or screenshot on a plain background has (almost) the same colour all
 * the way round its edge. The median of the edge pixels is that colour, and
 * how far the matching edge pixels stray from it measures the noise (JPEG
 * artefacts, a faint gradient), which sets the thresholds the graphic engine
 * works with.
 */
import type { Rgb, RgbaImage } from "./types.js";

/** How far, in RGB units, an edge pixel may be from the median and still count as background. */
export const BORDER_TOLERANCE = 28;
/** Width of the edge ring that is sampled, in pixels. */
const RING = 2;

/** What {@link readBorder} found. */
export interface BorderReading {
  /** Median colour of the edge ring. */
  background: Rgb;
  /** Share of edge pixels within {@link BORDER_TOLERANCE} of the median, 0 to 1. */
  match: number;
  /** 98th percentile of the matching edge pixels' distance to the median: the noise level. */
  noise: number;
}

/** Euclidean RGB distance between pixel `i` (byte offset) of `data` and `c`. */
export function distanceAt(data: Uint8ClampedArray, i: number, c: Rgb): number {
  const dr = data[i]! - c.r;
  const dg = data[i + 1]! - c.g;
  const db = data[i + 2]! - c.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function median(values: number[]): number {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[sorted.length >> 1] ?? 0;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
}

/**
 * Byte offsets of the pixels in the outer ring of the image, each pixel once.
 */
export function borderOffsets(width: number, height: number, ring = RING): number[] {
  const out: number[] = [];
  const r = Math.min(ring, Math.floor(width / 2), Math.floor(height / 2)) || 1;
  for (let y = 0; y < height; y++) {
    const edgeRow = y < r || y >= height - r;
    for (let x = 0; x < width; x++) {
      if (edgeRow || x < r || x >= width - r) out.push((y * width + x) * 4);
    }
  }
  return out;
}

/**
 * Reads the background colour, how much of the border has it, and the noise.
 * Transparent edge pixels are ignored; an image whose whole edge is
 * transparent reads as white with no match.
 */
export function readBorder(img: RgbaImage): BorderReading {
  const { data, width, height } = img;
  const offsets = borderOffsets(width, height).filter((i) => data[i + 3]! >= 250);
  if (offsets.length === 0) return { background: { r: 255, g: 255, b: 255 }, match: 0, noise: 0 };
  const background: Rgb = {
    r: median(offsets.map((i) => data[i]!)),
    g: median(offsets.map((i) => data[i + 1]!)),
    b: median(offsets.map((i) => data[i + 2]!)),
  };
  const distances = offsets.map((i) => distanceAt(data, i, background));
  const matching = distances.filter((d) => d <= BORDER_TOLERANCE);
  return {
    background,
    match: matching.length / offsets.length,
    noise: percentile(matching, 0.98),
  };
}
