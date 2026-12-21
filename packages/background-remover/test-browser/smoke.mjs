/**
 * Browser smoke test for `@wingbackcloud/background-remover/browser`.
 *
 * The unit tests run in Node, which has no canvas and no createImageBitmap, so
 * the browser entry point would otherwise be untested. This script serves the
 * built package, opens it in Chromium, Firefox and WebKit, draws a logo on a
 * white background, encodes it as PNG and as JPEG, removes the background from
 * both with the graphic engine, and checks the result. Remove it and a
 * browser-only regression (a decode option Safari does not support, a canvas
 * that premultiplies) ships unnoticed.
 *
 * The photo engine needs the model file, which is not in the repository; it is
 * checked locally with `test-browser/model-check.mjs`.
 *
 * Usage: pnpm build && node test-browser/smoke.mjs [chromium|firefox|webkit…]
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const types = { ".js": "text/javascript", ".html": "text/html", ".map": "application/json" };

const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (path === "/") {
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<!doctype html><title>smoke</title>");
    return;
  }
  if (!path.startsWith("/dist/")) {
    res.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

/** Runs inside the page: draws, encodes, removes, reports. */
async function inPage() {
  const lib = await import("/dist/browser.js");
  const canvas = document.createElement("canvas");
  canvas.width = 400;
  canvas.height = 240;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 400, 240);
  ctx.fillStyle = "#fa3549";
  ctx.beginPath();
  ctx.arc(120, 120, 70, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(220, 80, 140, 80);
  const encode = (type) => new Promise((resolve) => canvas.toBlob(resolve, type, 0.9));

  const report = {};
  for (const [name, type] of [
    ["png", "image/png"],
    ["jpeg", "image/jpeg"],
  ]) {
    const img = await lib.decodeImage(await encode(type));
    const kind = lib.classifyImage(img).kind;
    const result = await lib.removeBackground(img);
    if (result.status !== "removed") {
      report[name] = { kind, status: result.status, reason: result.reason };
      continue;
    }
    const out = await lib.encodePng(result.image);
    const back = await lib.decodeImage(out);
    const alpha = (x, y) => back.data[(y * back.width + x) * 4 + 3];
    report[name] = {
      kind,
      status: result.status,
      engine: result.kind,
      type: out.type,
      size: [back.width, back.height],
      corner: alpha(4, 4),
      circle: alpha(120, 120),
      box: alpha(290, 120),
      red: back.data[(120 * back.width + 120) * 4],
    };
  }
  return report;
}

const wanted = process.argv.slice(2);
const engines = { chromium, firefox, webkit };
const names = wanted.length ? wanted : Object.keys(engines);
let failed = false;
for (const name of names) {
  const browser = await engines[name].launch();
  try {
    const page = await browser.newPage();
    await page.goto(`${origin}/`);
    const report = await page.evaluate(inPage);
    const problems = [];
    for (const [format, r] of Object.entries(report)) {
      if (r.status !== "removed") problems.push(`${format}: ${r.status} ${r.reason ?? ""}`);
      else {
        if (r.kind !== "graphic" || r.engine !== "graphic")
          problems.push(`${format}: engine ${r.kind}/${r.engine}`);
        if (r.type !== "image/png") problems.push(`${format}: output type ${r.type}`);
        if (r.size[0] !== 400 || r.size[1] !== 240) problems.push(`${format}: size ${r.size}`);
        if (r.corner !== 0) problems.push(`${format}: background alpha ${r.corner}`);
        if (r.circle !== 255 || r.box !== 255)
          problems.push(`${format}: subject alpha ${r.circle}/${r.box}`);
        if (Math.abs(r.red - 250) > 8) problems.push(`${format}: subject colour ${r.red}`);
      }
    }
    if (problems.length) {
      failed = true;
      console.log(`✗ ${name}: ${problems.join("; ")}`);
    } else {
      console.log(`✓ ${name}: PNG and JPEG cut out with the graphic engine`);
    }
  } finally {
    await browser.close();
  }
}
server.close();
process.exit(failed ? 1 : 0);
