/**
 * Local check, not run in CI (the model is not in the repository): loads the
 * WebGPU model in Chromium with ONNX Runtime Web, cuts out one photo, and
 * compares the mask with the one ONNX Runtime for Node computes from the
 * same model. Usage:
 *
 *   node test-browser/model-check.mjs <model.onnx> <photo.jpg> [reference-mask.json]
 */
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";

const [modelPath, photoPath] = process.argv.slice(2);
const pkg = resolve(import.meta.dirname, "..");
const routes = {
  "/model.onnx": modelPath,
  "/photo.jpg": photoPath,
};
const types = {
  ".mjs": "text/javascript",
  ".js": "text/javascript",
  ".wasm": "application/wasm",
  ".html": "text/html",
};
const server = createServer((req, res) => {
  const url = req.url.split("?")[0];
  let file = routes[url];
  if (!file && url.startsWith("/ort/"))
    file = join(pkg, "node_modules/onnxruntime-web/dist", url.slice(5));
  if (!file && url.startsWith("/pkg/")) file = join(pkg, "dist", url.slice(5));
  if (url === "/") {
    res.writeHead(200, { "content-type": "text/html" });
    return res.end("<!doctype html><title>model check</title>");
  }
  if (!file || !existsSync(file)) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;

const browser = await chromium.launch({
  ...(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}),
  headless: process.env.HEADED ? false : true,
  args: [
    "--enable-unsafe-webgpu",
    "--enable-features=WebGPU",
    "--ignore-gpu-blocklist",
    "--use-angle=metal",
  ],
});
const page = await browser.newPage();
const logs = [];
page.on("console", (m) => logs.push(m.text()));
page.on(
  "request",
  (r) => r.url().includes("/ort/") && logs.push(`fetch ${r.url().split("/ort/")[1]}`),
);
await page.goto(base);
if (process.env.EP) await page.evaluate((ep) => (self.EP = ep), process.env.EP);
if (process.env.SIZE) await page.evaluate((v) => (self.SIZE = Number(v)), process.env.SIZE);
if (process.env.ORT) await page.evaluate((v) => (self.ORT = v), process.env.ORT);
const result = await page.evaluate(async () => {
  const ortFile = self.ORT ?? "ort.webgpu.min.mjs";
  const out = { webgpu: !!navigator.gpu, adapter: null };
  if (navigator.gpu) {
    const a = await navigator.gpu.requestAdapter();
    out.adapter = a ? (a.info?.vendor ?? "yes") : null;
    out.maxStorageBuffers = a?.limits?.maxStorageBuffersPerShaderStage;
  }
  const ort = await import("/ort/" + ortFile);
  ort.env.wasm.wasmPaths = "/ort/";
  const lib = await import("/pkg/browser.js");
  const bytes = await lib.fetchModel("/model.onnx", { cacheName: null });
  const t0 = performance.now();
  const model = await lib
    .createOnnxModel(ort, bytes, {
      executionProviders: [self.EP ?? "webgpu"],
      inputSize: self.SIZE ?? 1024,
    })
    .catch((e) => ({ error: String(e) }));
  if (model.error) return { ...out, error: model.error, mask: [] };
  out.provider = model.executionProvider;
  out.loadMs = Math.round(performance.now() - t0);
  const img = await lib.decodeImage(await (await fetch("/photo.jpg")).blob());
  const runs = [];
  let mask;
  try {
    for (let i = 0; i < 3; i++) {
      const t = performance.now();
      mask = await lib.predictMask(img, model);
      runs.push(Math.round(performance.now() - t));
    }
  } catch (e) {
    out.error = String(e);
    out.mask = [];
    return out;
  }
  out.runsMs = runs;
  let sum = 0;
  for (const v of mask.data) sum += v;
  out.maskMean = sum / mask.data.length;
  out.mask = Array.from(mask.data.filter((_, k) => k % 97 === 0));
  return out;
});
await browser.close();
server.close();
console.log(JSON.stringify({ ...result, mask: `${result.mask.length} samples` }, null, 1));
console.log(
  logs
    .filter((l) => !l.startsWith("fetch"))
    .slice(0, 10)
    .join("\n"),
);
console.log(logs.filter((l) => l.startsWith("fetch")).join(", "));
if (process.argv[4]) {
  const ref = JSON.parse(readFileSync(process.argv[4], "utf8"));
  let diff = 0,
    max = 0;
  result.mask.forEach((v, k) => {
    const d = Math.abs(v - ref[k]);
    diff += d;
    max = Math.max(max, d);
  });
  console.log(
    `mask vs reference: mean |diff| ${(diff / result.mask.length).toFixed(4)}, max ${max.toFixed(3)}`,
  );
}
