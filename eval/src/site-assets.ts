// One-off: example and demo images for wingback.cloud/backgroundremover, made with this engine.
//   node --experimental-strip-types src/site-assets.ts <husky.jpg> <out-dir>
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import jpeg from "jpeg-js";
import { Resvg } from "@resvg/resvg-js";
import { removePhotoBackground, type RgbaImage } from "@wingbackcloud/background-remover";
import { decodeFile, decodePng, encodePng, overColor, thumbnail } from "./codec.ts";
import { loadModel } from "./model.ts";
const [huskyPath, out] = process.argv.slice(2) as [string, string];
mkdirSync(out, { recursive: true });
const jpg = (img: RgbaImage, q: number) =>
  jpeg.encode({ width: img.width, height: img.height, data: Buffer.from(img.data) }, q).data;

// 1. The Wingback logo as a JPEG on white, the way logos often arrive.
const svg = readFileSync(new URL("../fixtures/wingback.svg", import.meta.url), "utf8");
const logo = decodePng(
  new Resvg(svg, { fitTo: { mode: "width", value: 1000 }, background: "rgba(0,0,0,0)" })
    .render()
    .asPng(),
);
const pad = 100;
const canvas = {
  width: logo.width + 2 * pad,
  height: logo.height + 2 * pad,
  data: new Uint8ClampedArray((logo.width + 2 * pad) * (logo.height + 2 * pad) * 4),
};
for (let y = 0; y < logo.height; y++)
  canvas.data.set(
    logo.data.subarray(y * logo.width * 4, (y + 1) * logo.width * 4),
    ((y + pad) * canvas.width + pad) * 4,
  );
writeFileSync(`${out}/wingback-logo.jpg`, jpg(overColor(canvas, { r: 255, g: 255, b: 255 }), 88));

// 2. The husky photo, and its cut-out for the home page demo.
const husky = decodeFile(huskyPath);
writeFileSync(`${out}/husky.jpg`, readFileSync(huskyPath));
const model = await loadModel(`${process.env.HOME}/.cache/wbbg/models/lite_fp32.onnx`);
const cut = await removePhotoBackground(husky, model);
if (cut.status !== "removed") throw new Error(cut.reason);
writeFileSync(`${out}/husky-before-480.jpg`, jpg(thumbnail(husky, 480), 82));
writeFileSync(`${out}/husky-after-480.png`, encodePng(thumbnail(cut.image, 480)));
console.log("done", husky.width, husky.height);
