/**
 * Photo test cases. Downloaded images are not part of the repository; they
 * live in `eval/.cache/photos/` (see eval/README.md):
 *
 * - `cutouts/*.png`: photos that are already cut out, with real alpha. Each
 *   is laid over every n-th background to make a composite whose answer is
 *   known exactly.
 * - `backgrounds/*.jpg`: scenes for those composites.
 * - `real/*.jpg`: ordinary photos with no answer, judged by eye on the page.
 */
import { existsSync, readdirSync } from "node:fs";
import type { RgbaImage } from "@wingbackcloud/background-remover";
import { coverResize, decodeFile, overImage, thumbnail } from "./codec.ts";
import type { Case } from "./graphics.ts";

const LONG_EDGE = 1600;

function list(dir: string, ext: RegExp): string[] {
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => ext.test(f))
        .sort()
    : [];
}

function padTransparent(img: RgbaImage, margin: number): RgbaImage {
  const width = img.width + 2 * margin;
  const height = img.height + 2 * margin;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < img.height; y++) {
    data.set(
      img.data.subarray(y * img.width * 4, (y + 1) * img.width * 4),
      ((y + margin) * width + margin) * 4,
    );
  }
  return { width, height, data };
}

export function photoCases(root: string): Case[] {
  const cases: Case[] = [];
  const cutouts = list(`${root}/cutouts`, /\.png$/i);
  const backgrounds = list(`${root}/backgrounds`, /\.jpe?g$/i).map((f) =>
    decodeFile(`${root}/backgrounds/${f}`),
  );
  cutouts.forEach((file, k) => {
    const raw = thumbnail(decodeFile(`${root}/cutouts/${file}`), LONG_EDGE);
    const truth = padTransparent(raw, Math.round(Math.max(raw.width, raw.height) * 0.08));
    const bg = backgrounds.length
      ? coverResize(backgrounds[k % backgrounds.length]!, truth.width, truth.height)
      : null;
    if (!bg) return;
    const input = overImage(truth, bg);
    // Contrast check against the average background colour.
    let r = 0,
      g = 0,
      b = 0;
    for (let i = 0; i < bg.data.length; i += 4)
      ((r += bg.data[i]!), (g += bg.data[i + 1]!), (b += bg.data[i + 2]!));
    const n = bg.data.length / 4;
    cases.push({
      id: `composite-${file.replace(/\.png$/i, "")}`,
      title: `${file.replace(/\.png$/i, "").replace(/[-_]/g, " ")} over a scene`,
      group: "photo",
      input,
      truth,
      background: { r: r / n, g: g / n, b: b / n },
      expectKind: "photo",
    });
  });
  for (const file of list(`${root}/real`, /\.(jpe?g|png)$/i)) {
    const input = thumbnail(decodeFile(`${root}/real/${file}`), LONG_EDGE);
    cases.push({
      id: `real-${file.replace(/\.\w+$/, "")}`,
      title: file.replace(/\.\w+$/, "").replace(/[-_]/g, " "),
      group: "real",
      input,
      background: { r: 128, g: 128, b: 128 },
    });
  }
  return cases;
}
