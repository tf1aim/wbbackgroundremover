/**
 * Small image operations on single-channel float planes: resampling and box
 * blurs. Written out here so the package has no dependencies.
 */

/** A single-channel float image. */
export interface Plane {
  width: number;
  height: number;
  data: Float32Array;
}

/**
 * Resamples along one axis with a triangle filter whose support widens with
 * the reduction, so shrinking averages every source pixel (no aliasing) and
 * enlarging is plain linear interpolation.
 */
function resampleAxis(
  src: Float32Array,
  srcLen: number,
  dstLen: number,
  lines: number,
  srcStride: number,
  srcStep: number,
  dst: Float32Array,
  dstStride: number,
  dstStep: number,
): void {
  const scale = srcLen / dstLen;
  const support = Math.max(1, scale);
  // Precompute the taps of every output position once.
  const starts = new Int32Array(dstLen);
  const counts = new Int32Array(dstLen);
  const weightsList: Float32Array[] = [];
  for (let o = 0; o < dstLen; o++) {
    const center = (o + 0.5) * scale - 0.5;
    const lo = Math.max(0, Math.floor(center - support + 1));
    const hi = Math.min(srcLen - 1, Math.ceil(center + support - 1));
    const w = new Float32Array(hi - lo + 1);
    let sum = 0;
    for (let s = lo; s <= hi; s++) {
      const v = Math.max(0, 1 - Math.abs(s - center) / support);
      w[s - lo] = v;
      sum += v;
    }
    if (sum === 0) {
      // Rounding put the centre outside every tap; take the nearest pixel.
      w.fill(0);
      w[Math.min(hi - lo, Math.max(0, Math.round(center) - lo))] = 1;
      sum = 1;
    }
    for (let k = 0; k < w.length; k++) w[k]! /= sum;
    starts[o] = lo;
    counts[o] = hi - lo + 1;
    weightsList.push(w);
  }
  for (let line = 0; line < lines; line++) {
    const sBase = line * srcStride;
    const dBase = line * dstStride;
    for (let o = 0; o < dstLen; o++) {
      const w = weightsList[o]!;
      const lo = starts[o]!;
      let acc = 0;
      for (let k = 0; k < counts[o]!; k++) acc += src[sBase + (lo + k) * srcStep]! * w[k]!;
      dst[dBase + o * dstStep] = acc;
    }
  }
}

/** Resizes a plane to `width × height`. */
export function resizePlane(src: Plane, width: number, height: number): Plane {
  if (src.width === width && src.height === height)
    return { width, height, data: src.data.slice() };
  const mid = new Float32Array(width * src.height);
  resampleAxis(src.data, src.width, width, src.height, src.width, 1, mid, width, 1);
  const out = new Float32Array(width * height);
  resampleAxis(mid, src.height, height, width, 1, width, out, 1, width);
  return { width, height, data: out };
}

/** One pass of a box blur along one axis, with the window shrunk at the edges. */
function boxAxis(
  src: Float32Array,
  dst: Float32Array,
  len: number,
  lines: number,
  stride: number,
  step: number,
  r: number,
): void {
  for (let line = 0; line < lines; line++) {
    const base = line * stride;
    let acc = 0;
    let lo = 0;
    let hi = -1;
    for (let o = 0; o < len; o++) {
      const want = Math.min(len - 1, o + r);
      while (hi < want) acc += src[base + ++hi * step]!;
      const from = Math.max(0, o - r);
      while (lo < from) acc -= src[base + lo++ * step]!;
      dst[base + o * step] = acc / (hi - lo + 1);
    }
  }
}

/** Box blur with radius `r` (window `2r + 1`), normalised at the edges. */
export function boxBlur(src: Plane, r: number): Plane {
  const { width, height } = src;
  if (r <= 0) return { width, height, data: src.data.slice() };
  const mid = new Float32Array(width * height);
  boxAxis(src.data, mid, width, height, width, 1, r);
  const out = new Float32Array(width * height);
  boxAxis(mid, out, height, width, 1, width, r);
  return { width, height, data: out };
}

/** Size that fits `width × height` into `longEdge` on its long side, never enlarging. */
export function fitWithin(
  width: number,
  height: number,
  longEdge: number,
): { width: number; height: number } {
  const scale = Math.min(1, longEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
