/**
 * The graphic engine: removes a plain background by colour, without a model.
 *
 * The steps, and why each one is there:
 *
 * 1. **Background colour and noise** from the border ({@link readBorder}).
 *    The noise level sets `low`: a pixel this close to the background colour
 *    is background. `high` is where a pixel is certainly the subject.
 * 2. **Only connected background is removed.** A flood fill from the border
 *    over everything that is not certainly subject finds the outer
 *    background. Background-coloured areas the subject encloses (the inside
 *    of an "o") are found separately and cleared only when
 *    {@link GraphicOptions.clearEnclosed} is on. One global colour cut-off,
 *    the usual approach, also removes the white parts of a logo.
 * 3. **Edge pixels get partial transparency.** An anti-aliased edge pixel is
 *    a mix of the subject colour F and the background B: `C = αF + (1−α)B`.
 *    F is taken from the nearest certain subject pixel, and α is the share of
 *    the way from B to F that C has travelled. Far from any subject pixel
 *    (a soft shadow), α is the smallest value that keeps the colour valid.
 * 4. **The background is taken out of edge colours** (`F = B + (C−B)/α`), so
 *    a logo cut from white shows no light fringe on a dark page.
 *
 * Steps 3 and 4 together guarantee that the result, laid back over the old
 * background colour, gives the original image.
 */
import { readBorder, distanceAt } from "./border.js";
import type { GraphicOptions, RemovalResult, Rgb, RgbaImage } from "./types.js";

/** How far, in pixels, an edge pixel looks for a certain subject colour. */
const SEARCH_RADIUS = 4;
/** Width, in pixels, of the band of subject pixels next to the background that is unmixed. */
const EDGE_BAND = 2;
/** Border noise from which an image counts as noisy (a JPEG) and its edges are smoothed. */
const NOISY = 2.5;
/** Smallest share of the image the background must cover. */
const MIN_BACKGROUND_SHARE = 0.02;
/** Smallest share of the image that must be left. */
const MIN_SUBJECT_SHARE = 0.0005;
/** Smallest enclosed area, in background pixels, that counts. */
const MIN_ENCLOSED_PIXELS = 4;

/** Thresholds derived from the border noise. */
export function thresholds(noise: number): { low: number; high: number } {
  // A clean PNG has no noise, so even a header bar 10 levels lighter than the
  // page counts as subject; a JPEG's noise widens both thresholds.
  const low = Math.min(45, Math.max(3, noise * 1.5 + 3));
  const high = Math.max(low * 2, low + 6);
  return { low, high };
}

/**
 * Labels 4-connected components of `mask` (1 = in the set). Returns the
 * label per pixel (0 = not in the set) and the number of labels.
 */
function label(
  mask: Uint8Array,
  width: number,
  height: number,
): { labels: Int32Array; count: number } {
  const labels = new Int32Array(width * height);
  const stack = new Int32Array(width * height);
  let count = 0;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || labels[start]) continue;
    count++;
    let top = 0;
    stack[top++] = start;
    labels[start] = count;
    while (top > 0) {
      const p = stack[--top]!;
      const x = p % width;
      const y = (p - x) / width;
      if (x > 0 && mask[p - 1] && !labels[p - 1]) ((labels[p - 1] = count), (stack[top++] = p - 1));
      if (x < width - 1 && mask[p + 1] && !labels[p + 1])
        ((labels[p + 1] = count), (stack[top++] = p + 1));
      if (y > 0 && mask[p - width] && !labels[p - width])
        ((labels[p - width] = count), (stack[top++] = p - width));
      if (y < height - 1 && mask[p + width] && !labels[p + width])
        ((labels[p + width] = count), (stack[top++] = p + width));
    }
  }
  return { labels, count };
}

/**
 * Multi-source breadth-first search with the chessboard metric: for every
 * pixel within `radius` steps of a seed, the index of the nearest seed
 * (-1 elsewhere) and the number of steps (255 elsewhere).
 */
function spread(
  seeds: Uint8Array,
  width: number,
  height: number,
  radius: number,
): { nearest: Int32Array; steps: Uint8Array } {
  const nearest = new Int32Array(width * height).fill(-1);
  const steps = new Uint8Array(width * height).fill(255);
  let frontier: number[] = [];
  for (let p = 0; p < seeds.length; p++) {
    if (seeds[p]) {
      nearest[p] = p;
      steps[p] = 0;
      frontier.push(p);
    }
  }
  for (let step = 1; step <= radius && frontier.length > 0; step++) {
    const next: number[] = [];
    for (const p of frontier) {
      const x = p % width;
      const y = (p - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const q = ny * width + nx;
          if (nearest[q] === -1) {
            nearest[q] = nearest[p]!;
            steps[q] = step;
            next.push(q);
          }
        }
      }
    }
    frontier = next;
  }
  return { nearest, steps };
}

/**
 * Whether pixel `i` is the background colour darkened (a shadow): every
 * channel at or below the background's, by the same factor.
 */
function isDarkening(data: Uint8ClampedArray, i: number, bg: Rgb, noise: number): boolean {
  const tol = 6 + noise;
  const dr = bg.r - data[i]!;
  const dg = bg.g - data[i + 1]!;
  const db = bg.b - data[i + 2]!;
  if (dr < -tol || dg < -tol || db < -tol) return false;
  // Same factor on every channel: (B − C) / B equal within tolerance.
  const fr = dr / Math.max(bg.r, 1);
  const fg = dg / Math.max(bg.g, 1);
  const fb = db / Math.max(bg.b, 1);
  const spreadF = Math.max(fr, fg, fb) - Math.min(fr, fg, fb);
  return spreadF <= 0.05 + tol / 255;
}

/**
 * Grows the cleared background into soft shadows: through pixels that are
 * darkenings of the background and change only gradually from pixel to
 * pixel. A drawn edge, even a thin light-grey border, changes by more than
 * a few levels per pixel and stops the growth, so it is not mistaken for a
 * shadow. A blurred shadow changes by one or two.
 */
function growShadows(
  data: Uint8ClampedArray,
  cleared: Uint8Array,
  width: number,
  height: number,
  bg: Rgb,
  noise: number,
  step: number,
): Uint8Array {
  const soft = new Uint8Array(width * height);
  // A dark background cannot be darkened visibly; nothing to grow.
  if (bg.r + bg.g + bg.b < 180) return soft;
  const queue: number[] = [];
  for (let p = 0; p < cleared.length; p++) if (cleared[p]) queue.push(p);
  const smooth = (p: number, q: number) =>
    Math.abs(data[p * 4]! - data[q * 4]!) <= step &&
    Math.abs(data[p * 4 + 1]! - data[q * 4 + 1]!) <= step &&
    Math.abs(data[p * 4 + 2]! - data[q * 4 + 2]!) <= step;
  for (let head = 0; head < queue.length; head++) {
    const p = queue[head]!;
    const x = p % width;
    const y = (p - x) / width;
    const visit = (q: number) => {
      if (cleared[q] || soft[q]) return;
      if (!smooth(p, q) || !isDarkening(data, q * 4, bg, noise)) return;
      soft[q] = 1;
      queue.push(q);
    };
    if (x > 0) visit(p - 1);
    if (x < width - 1) visit(p + 1);
    if (y > 0) visit(p - width);
    if (y < height - 1) visit(p + width);
  }
  return soft;
}

/**
 * Replaces the alpha of every partly transparent pixel with the median of
 * its 3 × 3 neighbourhood. Untouched subject pixels count with their own
 * alpha.
 */
function medianEdges(
  alphaMap: Float32Array,
  data: Uint8ClampedArray,
  width: number,
  height: number,
): void {
  const copy = alphaMap.slice();
  const window = new Float32Array(9);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const a = copy[p]!;
      if (a <= 0 || a >= 1) continue;
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = Math.min(height - 1, Math.max(0, y + dy));
        for (let dx = -1; dx <= 1; dx++) {
          const q = yy * width + Math.min(width - 1, Math.max(0, x + dx));
          const v = copy[q]!;
          window[k++] = v < 0 ? data[q * 4 + 3]! / 255 : v;
        }
      }
      window.sort();
      alphaMap[p] = window[4]!;
    }
  }
}

/**
 * The smallest α for which `B + (C−B)/α` stays inside 0–255 on every channel:
 * the share of C that cannot be background.
 */
function minimalAlpha(cr: number, cg: number, cb: number, bg: Rgb): number {
  const ch = (c: number, b: number) =>
    c > b ? (c - b) / (255 - b || 1) : c < b ? (b - c) / (b || 1) : 0;
  return Math.min(1, Math.max(ch(cr, bg.r), ch(cg, bg.g), ch(cb, bg.b)));
}

/**
 * Removes a plain background from a logo, icon, illustration or screenshot.
 * Works on the full-resolution image; returns a new image and leaves the
 * input untouched.
 */
export function removeGraphicBackground(
  img: RgbaImage,
  options: GraphicOptions = {},
): RemovalResult {
  const border = readBorder(img);
  if (!options.background && border.match < 0.75)
    return { status: "not_removed", reason: "NO_PLAIN_BACKGROUND" };
  const first = removeWithNoise(img, options, options.background ? 0 : border.noise);
  // JPEG ringing sits next to edges, where the border sample cannot see it.
  // When the background near the subject is noisier than the border, run
  // again with that noise level.
  if (first.edgeNoise > first.noise + 1.5)
    return removeWithNoise(img, options, first.edgeNoise).result;
  return first.result;
}

/** 95th percentile of `values`. */
function p95(values: number[]): number {
  if (values.length === 0) return 0;
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length * 0.95)]!;
}

function removeWithNoise(
  img: RgbaImage,
  options: GraphicOptions,
  noise: number,
): { result: RemovalResult; noise: number; edgeNoise: number } {
  const { width, height, data } = img;
  const n = width * height;
  const border = readBorder(img);
  const bg = options.background ?? border.background;
  const { low, high } = thresholds(noise);
  const clearEnclosed = options.clearEnclosed ?? true;

  // Distance of every pixel to the background colour. Transparent pixels
  // count as background whatever their colour.
  const dist = new Float32Array(n);
  const notSolid = new Uint8Array(n);
  const solid = new Uint8Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const d = data[i + 3]! < 8 ? 0 : distanceAt(data, i, bg);
    dist[p] = d;
    if (d < high) notSolid[p] = 1;
    else solid[p] = 1;
  }

  const speck = new Uint8Array(n);
  // Components of everything that is not certainly subject. The ones that
  // touch the border are the outer background; the rest are enclosed areas
  // if they contain real background pixels, and colour transitions inside the
  // subject (kept as they are) if not.
  const { labels, count } = label(notSolid, width, height);
  const outer = new Uint8Array(count + 1);
  for (let x = 0; x < width; x++) {
    outer[labels[x]!] = 1;
    outer[labels[(height - 1) * width + x]!] = 1;
  }
  for (let y = 0; y < height; y++) {
    outer[labels[y * width]!] = 1;
    outer[labels[y * width + width - 1]!] = 1;
  }
  const pureCount = new Int32Array(count + 1);
  for (let p = 0; p < n; p++) if (dist[p]! <= low) pureCount[labels[p]!]!++;
  const clear = new Uint8Array(count + 1);
  let enclosedAreas = 0;
  for (let l = 1; l <= count; l++) {
    if (outer[l]) {
      clear[l] = 1;
    } else if (pureCount[l]! >= MIN_ENCLOSED_PIXELS) {
      enclosedAreas++;
      if (clearEnclosed) clear[l] = 1;
    }
  }

  // The cleared background, then soft shadows grown out of it.
  const removed = new Uint8Array(n);
  for (let p = 0; p < n; p++) if (clear[labels[p]!]) removed[p] = 1;

  // Specks: small subject components barely different from the background
  // (JPEG blocks in a flat area). They are background with noise.
  const specks = label(solid, width, height);
  const speckSize = new Int32Array(specks.count + 1);
  const speckMax = new Float32Array(specks.count + 1);
  for (let p = 0; p < n; p++) {
    const l = specks.labels[p]!;
    if (!l) continue;
    speckSize[l]!++;
    if (dist[p]! > speckMax[l]!) speckMax[l] = dist[p]!;
  }
  const speckLimit = Math.max(16, Math.min(400, n * 0.0002));
  for (let p = 0; p < n; p++) {
    const l = specks.labels[p]!;
    if (l && speckSize[l]! <= speckLimit && speckMax[l]! <= Math.max(2 * high, 24)) {
      solid[p] = 0;
      removed[p] = 1;
      speck[p] = 1;
    }
  }

  // Noise of the background 3 to 6 pixels from the subject (see above).
  const nearSolid = spread(solid, width, height, 6).steps;
  const ring: number[] = [];
  for (let p = 0; p < n; p += 1 + (n >> 20)) {
    if (removed[p] && nearSolid[p]! >= 3 && nearSolid[p]! <= 6) ring.push(dist[p]!);
  }
  const edgeNoise = p95(ring);
  const soft = growShadows(data, removed, width, height, bg, noise, Math.max(4, noise + 2));
  for (let p = 0; p < n; p++) if (soft[p]) removed[p] = 1;

  // A noisy image (a JPEG) rings: pixels a few steps from an edge are off
  // the background colour by more than `high` without being subject. There
  // only clearly saturated pixels, judged against this image's own contrast,
  // serve as subject colours, and edge pixels that none of them explains are
  // background. (A wider band for noisy images was measured and was worse.)
  const noisy = Math.max(noise, edgeNoise) >= NOISY;
  const bandWidth = EDGE_BAND;
  let strong = high;
  if (noisy) {
    const solidDist: number[] = [];
    for (let p = 0; p < n; p += 1 + (n >> 18)) if (solid[p]) solidDist.push(dist[p]!);
    solidDist.sort((a, b) => a - b);
    const p90 = solidDist[Math.floor(solidDist.length * 0.9)] ?? high;
    strong = Math.max(2 * high, 0.5 * p90);
  }

  // The edge band: subject pixels within `bandWidth` of the removed area.
  // Their colour can still contain background even when they are far from
  // it, so they are unmixed too. The true subject colour comes from the
  // interior, the subject pixels beyond the band; thin lines with no
  // interior fall back to subject pixels nearby, then to the colour itself.
  const toRemoved = spread(removed, width, height, bandWidth).steps;
  const interior = new Uint8Array(n);
  for (let p = 0; p < n; p++)
    if (solid[p] && toRemoved[p]! > bandWidth && dist[p]! >= strong) interior[p] = 1;
  const fromInterior = spread(interior, width, height, SEARCH_RADIUS + bandWidth).nearest;
  const tolerance = Math.max(8, low * 2);

  // Pass 1: the alpha of every pixel that is background or edge
  // (-1: untouched subject).
  const alphaMap = new Float32Array(n).fill(-1);
  // The subject pixel each edge pixel was matched to (-1: none), for its colour.
  const matched = new Int32Array(n).fill(-1);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const l = labels[p]!;
    const inBand = toRemoved[p]! <= bandWidth && (!l || clear[l]);
    if (!removed[p] && !inBand) continue;
    const d = dist[p]!;
    if (removed[p] && !soft[p] && (d <= low || speck[p])) {
      alphaMap[p] = 0;
      continue;
    }
    const cr = data[i]!;
    const cg = data[i + 1]!;
    const cb = data[i + 2]!;
    let alpha = minimalAlpha(cr, cg, cb, bg);
    if (!soft[p]) {
      // Which subject colour F is this pixel a mix of? Candidates: the
      // nearest interior pixel and every subject pixel in the 5×5
      // neighbourhood. Among those that explain C as B + α(F − B) within the
      // tolerance, the one furthest from B wins: an anti-aliased red edge
      // picks the full red, a grey border next to a white card picks the
      // border's own grey (α = 1) instead of the card.
      let bestSpan = -1;
      let bestAlpha = alpha;
      let bestIndex = -1;
      const x = p % width;
      const y = (p - x) / width;
      const tryF = (s: number) => {
        if (noisy && dist[s]! < strong) return;
        const fr = data[s * 4]! - bg.r;
        const fg = data[s * 4 + 1]! - bg.g;
        const fb = data[s * 4 + 2]! - bg.b;
        const ff = fr * fr + fg * fg + fb * fb;
        if (ff <= bestSpan * bestSpan || ff === 0) return;
        const a = Math.min(
          1,
          Math.max(0, ((cr - bg.r) * fr + (cg - bg.g) * fg + (cb - bg.b) * fb) / ff),
        );
        const er = cr - bg.r - a * fr;
        const eg = cg - bg.g - a * fg;
        const eb = cb - bg.b - a * fb;
        if (er * er + eg * eg + eb * eb > tolerance * tolerance) return;
        bestSpan = Math.sqrt(ff);
        bestAlpha = a;
        bestIndex = s;
      };
      if (fromInterior[p]! >= 0) tryF(fromInterior[p]!);
      for (let dy = -2; dy <= 2; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx;
          if (xx >= 0 && xx < width && solid[yy * width + xx]) tryF(yy * width + xx);
        }
      }
      if (bestSpan >= 0) {
        alpha = Math.max(alpha, bestAlpha);
        matched[p] = bestIndex;
      }
    }
    alpha = Math.min(1, Math.max(0, alpha));
    // Subtract the noise floor, so JPEG ringing around an edge does not leave
    // a faint smudge: a pixel `low` away from the background is background.
    const span = alpha > 0 ? d / alpha : 0; // distance from B to the implied subject colour
    const floor = span > 0 ? Math.min(0.5, low / span) : 0;
    alpha = Math.min(1, Math.max(0, (alpha - floor) / (1 - floor)));
    // In a noisy image, a background pixel that no subject colour explains
    // is noise, not a faint edge.
    if (noisy && matched[p]! < 0 && !soft[p] && (removed[p] || dist[p]! < strong)) alpha = 0;
    // Respect transparency the input already had.
    alphaMap[p] = alpha * (data[i + 3]! / 255);
  }

  // Pass 2: in a noisy image (a JPEG), each edge pixel's alpha inherits its
  // colour noise and the edge looks nibbled on a dark page. A 3 × 3 median
  // over the edge keeps its position and removes the nibbling.
  if (noisy) medianEdges(alphaMap, data, width, height);

  // Pass 3: write the result, taking the background out of edge colours.
  const out = new Uint8ClampedArray(data);
  let cleared = 0;
  let left = 0;
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const alpha = alphaMap[p]!;
    if (alpha < 0) {
      if (data[i + 3]! > 0) left++;
      continue;
    }
    if (alpha < 1 / 255) {
      out[i] = bg.r;
      out[i + 1] = bg.g;
      out[i + 2] = bg.b;
      out[i + 3] = 0;
      cleared++;
      continue;
    }
    if (alpha < 1) {
      // Unmixing divides the pixel's noise by alpha, so a faint pixel would
      // get a random colour. It takes the colour of the subject pixel it was
      // matched to instead, blending to the unmixed colour as alpha grows.
      // In a noisy image the alpha was smoothed and no longer fits the
      // pixel's own colour, so the matched colour is used outright.
      const ur = bg.r + (data[i]! - bg.r) / alpha;
      const ug = bg.g + (data[i + 1]! - bg.g) / alpha;
      const ub = bg.b + (data[i + 2]! - bg.b) / alpha;
      const m = matched[p]!;
      if (m >= 0) {
        const w = noisy ? 0 : alpha * alpha;
        out[i] = data[m * 4]! * (1 - w) + Math.min(255, Math.max(0, ur)) * w;
        out[i + 1] = data[m * 4 + 1]! * (1 - w) + Math.min(255, Math.max(0, ug)) * w;
        out[i + 2] = data[m * 4 + 2]! * (1 - w) + Math.min(255, Math.max(0, ub)) * w;
      } else {
        out[i] = ur;
        out[i + 1] = ug;
        out[i + 2] = ub;
      }
    }
    out[i + 3] = Math.round(alpha * 255);
    left++;
  }

  const result: RemovalResult =
    cleared < n * MIN_BACKGROUND_SHARE
      ? { status: "not_removed", reason: "NO_BACKGROUND" }
      : left < n * MIN_SUBJECT_SHARE
        ? { status: "not_removed", reason: "NOTHING_LEFT" }
        : {
            status: "removed",
            image: { width, height, data: out },
            kind: "graphic",
            background: bg,
            enclosedAreas,
          };
  return { result, noise, edgeNoise };
}
