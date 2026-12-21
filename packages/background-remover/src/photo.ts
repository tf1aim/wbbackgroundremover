/**
 * The photo engine: a segmentation model finds the subject; this module
 * turns its mask into a full-size cut-out.
 *
 * 1. **The mask.** The model sees the image at its input size (1024 × 1024
 *    for BiRefNet) and its mask is resized to the full image. Fitting the
 *    mask to the full-resolution edges with a guided filter was measured and
 *    made every setting worse (DECISIONS.md, D-09): BiRefNet's own edges at
 *    1024 are better than what a filter derives from the image.
 * 2. **Background colour out of the edges.** Hair and soft edges are mixes of
 *    subject and background. The subject colour is estimated with blur
 *    fusion (Forte and Pitié, "Approximate Fast Foreground Colour
 *    Estimation", 2021), so a strand of hair does not keep the colour of the
 *    wall behind it.
 */
import { boxBlur, fitWithin, resizePlane, type Plane } from "./ops.js";
import type { MaskModel, RemovalResult, RgbaImage } from "./types.js";

/** Options for {@link removePhotoBackground}. */
export interface PhotoOptions {
  /**
   * `estimate` (default) replaces edge colours with an estimate of the
   * subject's own colour, so hair does not keep the colour of the wall behind
   * it; `keep` leaves the input's colours as they are.
   */
  colors?: "estimate" | "keep";
  /** Long edge of the working size for colour estimation. Default 2048. */
  workingSize?: number;
}

/** Below this the mask is treated as 0, above `1 − this` as 1: model noise, not transparency. */
const MASK_FLOOR = 0.02;

function channelPlanes(img: RgbaImage): { r: Plane; g: Plane; b: Plane; a: Float32Array } {
  const { width, height, data } = img;
  const n = width * height;
  const r = new Float32Array(n);
  const g = new Float32Array(n);
  const b = new Float32Array(n);
  const a = new Float32Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const alpha = data[i + 3]! / 255;
    // Transparent input pixels are seen over white.
    r[p] = (data[i]! * alpha + 255 * (1 - alpha)) / 255;
    g[p] = (data[i + 1]! * alpha + 255 * (1 - alpha)) / 255;
    b[p] = (data[i + 2]! * alpha + 255 * (1 - alpha)) / 255;
    a[p] = alpha;
  }
  return {
    r: { width, height, data: r },
    g: { width, height, data: g },
    b: { width, height, data: b },
    a,
  };
}

/** Runs the model and returns its mask as a plane of 0–1 values at the model's size. */
export async function predictMask(img: RgbaImage, model: MaskModel): Promise<Plane> {
  const s = model.inputSize;
  const { r, g, b } = channelPlanes(img);
  const input = new Float32Array(3 * s * s);
  [r, g, b].forEach((plane, c) => {
    const small = resizePlane(plane, s, s).data;
    const mean = model.mean[c]!;
    const std = model.std[c]!;
    for (let k = 0; k < s * s; k++) input[c * s * s + k] = (small[k]! - mean) / std;
  });
  const raw = await model.run(input);
  const out = new Float32Array(s * s);
  for (let k = 0; k < s * s; k++) {
    const v = model.logits ? 1 / (1 + Math.exp(-raw[k]!)) : raw[k]!;
    out[k] = v;
  }
  return { width: s, height: s, data: out };
}

/**
 * One blur-fusion step: smooth estimates of foreground and background colour
 * for one channel, from the image, the previous estimates and the alpha.
 */
function blurFusion(
  image: Plane,
  f: Plane,
  b: Plane,
  alpha: Plane,
  r: number,
): { f: Plane; b: Plane } {
  const n = image.data.length;
  const { width, height } = image;
  const fa = new Float32Array(n);
  const b1a = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    fa[k] = f.data[k]! * alpha.data[k]!;
    b1a[k] = b.data[k]! * (1 - alpha.data[k]!);
  }
  const blurredAlpha = boxBlur(alpha, r).data;
  const blurredFA = boxBlur({ width, height, data: fa }, r).data;
  const blurredB1A = boxBlur({ width, height, data: b1a }, r).data;
  const outF = new Float32Array(n);
  const outB = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const bf = blurredFA[k]! / (blurredAlpha[k]! + 1e-5);
    const bb = blurredB1A[k]! / (1 - blurredAlpha[k]! + 1e-5);
    const a = alpha.data[k]!;
    outF[k] = Math.min(1, Math.max(0, bf + a * (image.data[k]! - a * bf - (1 - a) * bb)));
    outB[k] = bb;
  }
  return { f: { width, height, data: outF }, b: { width, height, data: outB } };
}

/**
 * Removes the background from a photo with a segmentation model.
 * Returns a new image at the input's full size.
 */
export async function removePhotoBackground(
  img: RgbaImage,
  model: MaskModel,
  options: PhotoOptions = {},
): Promise<RemovalResult> {
  const { width, height } = img;
  const n = width * height;
  const mask = await predictMask(img, model);
  const { r, g, b, a: inputAlpha } = channelPlanes(img);
  // The model's mask, resized to full size. A guided filter that fits the
  // mask to the full-resolution edges was measured and made every photo
  // worse (DECISIONS.md, D-09), so the mask is only resized.
  const alpha = resizePlane(mask, width, height).data;
  let covered = 0;
  for (let k = 0; k < n; k++) {
    const v = Math.min(1, Math.max(0, (alpha[k]! - MASK_FLOOR) / (1 - 2 * MASK_FLOOR)));
    alpha[k] = v * inputAlpha[k]!;
    covered += alpha[k]!;
  }
  if (covered < n * 0.0005) return { status: "not_removed", reason: "NOTHING_LEFT" };

  const out = new Uint8ClampedArray(n * 4);
  if (options.colors === "keep") {
    for (let k = 0; k < n; k++) {
      out[k * 4] = Math.round(r.data[k]! * 255);
      out[k * 4 + 1] = Math.round(g.data[k]! * 255);
      out[k * 4 + 2] = Math.round(b.data[k]! * 255);
    }
  } else {
    estimateColors(r, g, b, alpha, out, fitWithin(width, height, options.workingSize ?? 2048));
  }
  for (let k = 0; k < n; k++) out[k * 4 + 3] = Math.round(alpha[k]! * 255);
  return {
    status: "removed",
    image: { width, height, data: out },
    kind: "photo",
    background: null,
    enclosedAreas: 0,
  };
}

/**
 * Writes the estimated subject colour of every pixel into `out` (RGB only).
 * Blur fusion runs at the working size; its last step, which needs the sharp
 * image and alpha, runs at full size.
 */
function estimateColors(
  r: Plane,
  g: Plane,
  b: Plane,
  alpha: Float32Array,
  out: Uint8ClampedArray,
  work: { width: number; height: number },
): void {
  const { width, height } = r;
  const n = width * height;
  const alphaSmall = resizePlane({ width, height, data: alpha }, work.width, work.height);
  [r, g, b].forEach((full, c) => {
    const small = resizePlane(full, work.width, work.height);
    const coarse = blurFusion(small, small, small, alphaSmall, 90);
    const n2 = small.data.length;
    const fa = new Float32Array(n2);
    const b1a = new Float32Array(n2);
    for (let k = 0; k < n2; k++) {
      fa[k] = coarse.f.data[k]! * alphaSmall.data[k]!;
      b1a[k] = coarse.b.data[k]! * (1 - alphaSmall.data[k]!);
    }
    const ba = boxBlur(alphaSmall, 6).data;
    const bfa = boxBlur({ ...alphaSmall, data: fa }, 6).data;
    const bb1a = boxBlur({ ...alphaSmall, data: b1a }, 6).data;
    const bfPlane = new Float32Array(n2);
    const bbPlane = new Float32Array(n2);
    for (let k = 0; k < n2; k++) {
      bfPlane[k] = bfa[k]! / (ba[k]! + 1e-5);
      bbPlane[k] = bb1a[k]! / (1 - ba[k]! + 1e-5);
    }
    const bf = resizePlane({ ...alphaSmall, data: bfPlane }, width, height).data;
    const bb = resizePlane({ ...alphaSmall, data: bbPlane }, width, height).data;
    const image = full.data;
    for (let k = 0; k < n; k++) {
      const a = alpha[k]!;
      const f = bf[k]! + a * (image[k]! - a * bf[k]! - (1 - a) * bb[k]!);
      out[k * 4 + c] = Math.round(Math.min(1, Math.max(0, f)) * 255);
    }
  });
}
