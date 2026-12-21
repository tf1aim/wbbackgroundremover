// Writes a 4× crop of one case's result over dark, alpha alone, and colour alone.
import { mkdirSync, writeFileSync } from "node:fs";
import { removeGraphicBackground, type RgbaImage } from "@wingbackcloud/background-remover";
import { encodePng } from "./codec.ts";
import { graphicCases } from "./graphics.ts";
const [id, x0s, y0s] = process.argv.slice(2);
const c = graphicCases(new URL("../fixtures", import.meta.url).pathname).find((k) => k.id === id)!;
const r = removeGraphicBackground(c.input);
if (r.status !== "removed") throw new Error(r.reason);
const W = 120,
  H = 80,
  Z = 4,
  x0 = Number(x0s),
  y0 = Number(y0s);
const panel = (f: (k: number) => [number, number, number]): RgbaImage => {
  const data = new Uint8ClampedArray(W * Z * H * Z * 4);
  for (let y = 0; y < H * Z; y++)
    for (let x = 0; x < W * Z; x++) {
      const k = ((y0 + Math.floor(y / Z)) * c.input.width + x0 + Math.floor(x / Z)) * 4;
      const [a, b, d] = f(k);
      const o = (y * W * Z + x) * 4;
      data[o] = a;
      data[o + 1] = b;
      data[o + 2] = d;
      data[o + 3] = 255;
    }
  return { width: W * Z, height: H * Z, data };
};
const im = r.image.data;
const outDir = new URL("../.out", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const dark = panel((k) => {
  const a = im[k + 3]! / 255;
  return [im[k]! * a + 20 * (1 - a), im[k + 1]! * a + 20 * (1 - a), im[k + 2]! * a + 24 * (1 - a)];
});
const alpha = panel((k) => [im[k + 3]!, im[k + 3]!, im[k + 3]!]);
const color = panel((k) => (im[k + 3]! > 0 ? [im[k]!, im[k + 1]!, im[k + 2]!] : [0, 255, 0]));
const input = panel((k) => [c.input.data[k]!, c.input.data[k + 1]!, c.input.data[k + 2]!]);
for (const [n, img] of Object.entries({ dark, alpha, color, input }))
  writeFileSync(`${outDir}/zoom-${n}.png`, encodePng(img));
