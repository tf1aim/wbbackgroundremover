/**
 * Measuring a result against the ground truth.
 *
 * - `alphaError`: mean |α − α_true| over the whole image, in percent.
 * - `edgeAlphaError`: the same over the edge band only (pixels within 3 px of
 *   a change in the true alpha), where the quality differences are.
 * - `haloError`: both results laid over a contrasting colour (dark for a light
 *   background, white for a dark one) and compared in the edge band, mean
 *   absolute difference in 0–255 units. This is the "light fringe on a dark
 *   page" a viewer actually sees.
 * - `missing` / `extra`: share of true subject pixels lost, and of true
 *   background pixels kept, counting α ≥ 0.5 as subject.
 */
import type { Rgb, RgbaImage } from "@wingbackcloud/background-remover";
import { overColor } from "./codec.ts";

export interface Metrics {
  alphaError: number;
  edgeAlphaError: number;
  haloError: number;
  missing: number;
  extra: number;
}

function edgeBand(truth: RgbaImage, radius: number): Uint8Array {
  const { width, height, data } = truth;
  const n = width * height;
  const changes = new Uint8Array(n);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3]!;
      const right = x + 1 < width ? data[(y * width + x + 1) * 4 + 3]! : a;
      const down = y + 1 < height ? data[((y + 1) * width + x) * 4 + 3]! : a;
      if ((a > 0 && a < 255) || Math.abs(a - right) > 8 || Math.abs(a - down) > 8)
        changes[y * width + x] = 1;
    }
  }
  // Dilate by `radius` with a separable max.
  const tmp = new Uint8Array(n);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = 0;
      for (let d = -radius; d <= radius && !v; d++) {
        const xx = x + d;
        if (xx >= 0 && xx < width && changes[y * width + xx]) v = 1;
      }
      tmp[y * width + x] = v;
    }
  }
  const band = new Uint8Array(n);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = 0;
      for (let d = -radius; d <= radius && !v; d++) {
        const yy = y + d;
        if (yy >= 0 && yy < height && tmp[yy * width + x]) v = 1;
      }
      band[y * width + x] = v;
    }
  }
  return band;
}

/** Compares `result` with `truth`; `background` decides the contrasting colour. */
export function measure(result: RgbaImage, truth: RgbaImage, background: Rgb): Metrics {
  const n = truth.width * truth.height;
  const band = edgeBand(truth, 3);
  const light = background.r + background.g + background.b > 382;
  const contrast: Rgb = light ? { r: 20, g: 20, b: 24 } : { r: 255, g: 255, b: 255 };
  const a = overColor(result, contrast).data;
  const b = overColor(truth, contrast).data;
  let alphaSum = 0,
    edgeSum = 0,
    edgeCount = 0,
    haloSum = 0;
  let subject = 0,
    lost = 0,
    bgCount = 0,
    kept = 0;
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    const ar = result.data[i + 3]! / 255;
    const at = truth.data[i + 3]! / 255;
    const e = Math.abs(ar - at);
    alphaSum += e;
    if (band[p]) {
      edgeSum += e;
      edgeCount++;
      haloSum +=
        (Math.abs(a[i]! - b[i]!) +
          Math.abs(a[i + 1]! - b[i + 1]!) +
          Math.abs(a[i + 2]! - b[i + 2]!)) /
        3;
    }
    if (at >= 0.5) {
      subject++;
      if (ar < 0.5) lost++;
    } else {
      bgCount++;
      if (ar >= 0.5) kept++;
    }
  }
  return {
    alphaError: (100 * alphaSum) / n,
    edgeAlphaError: edgeCount ? (100 * edgeSum) / edgeCount : 0,
    haloError: edgeCount ? haloSum / edgeCount : 0,
    missing: subject ? (100 * lost) / subject : 0,
    extra: bgCount ? (100 * kept) / bgCount : 0,
  };
}
