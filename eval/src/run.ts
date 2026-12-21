/**
 * Runs the evaluation and writes `eval/.out/index.html`.
 *
 *   pnpm eval                      # graphics, plus photos if downloaded
 *   MODEL=path/to/model.onnx pnpm eval
 *   ONLY=wingback pnpm eval        # cases whose id contains "wingback"
 *
 * Without a model file the photo engine is skipped and only the graphic
 * engine is measured.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  classifyImage,
  removeGraphicBackground,
  removePhotoBackground,
  type MaskModel,
  type RemovalResult,
  type RgbaImage,
} from "@wingbackcloud/background-remover";
import { encodePng, thumbnail } from "./codec.ts";
import { graphicCases, type Case } from "./graphics.ts";
import { measure, type Metrics } from "./metrics.ts";
import { loadModel } from "./model.ts";
import { photoCases } from "./photos.ts";

const here = dirname(fileURLToPath(import.meta.url));
const evalDir = join(here, "..");
const out = join(evalDir, process.env.OUT ?? ".out");
const modelPath = process.env.MODEL ?? join(homedir(), ".cache/wbbg/models/lite_fp32.onnx");
const only = process.env.ONLY;

interface Variant {
  name: string;
  result: RemovalResult;
  ms: number;
  metrics?: Metrics;
}

/** Wraps a model so each case's mask is computed once and shared by the variants. */
function memo(model: MaskModel): MaskModel & { reset(): void } {
  let cached: Float32Array | null = null;
  return {
    ...model,
    reset() {
      cached = null;
    },
    async run(input) {
      cached ??= await model.run(input);
      return cached;
    },
  };
}

async function main() {
  const cases = [
    ...graphicCases(join(evalDir, "fixtures")),
    ...photoCases(join(evalDir, ".cache/photos")),
  ].filter((c) => !only || c.id.includes(only));
  const raw = existsSync(modelPath)
    ? await loadModel(modelPath, Number(process.env.SIZE ?? 1024))
    : null;
  const model = raw ? memo(raw) : null;
  if (!model) console.log(`No model at ${modelPath}: photo engine skipped.`);

  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, "img"), { recursive: true });
  const save = (name: string, img: RgbaImage) => {
    writeFileSync(join(out, "img", name), encodePng(thumbnail(img, 900)));
    return `img/${name}`;
  };

  const rows: string[] = [];
  const summary: Record<string, unknown>[] = [];
  for (const c of cases) {
    model?.reset();
    const t0 = performance.now();
    const cls = classifyImage(c.input);
    const classifyMs = performance.now() - t0;
    const variants: Variant[] = [];
    const run = async (name: string, fn: () => RemovalResult | Promise<RemovalResult>) => {
      const t = performance.now();
      const result = await fn();
      const ms = performance.now() - t;
      const metrics =
        c.truth && result.status === "removed"
          ? measure(result.image, c.truth, c.background)
          : undefined;
      variants.push({ name, result, ms, metrics });
    };
    await run("graphic engine", () =>
      removeGraphicBackground(
        c.input,
        c.clearEnclosed === undefined ? {} : { clearEnclosed: c.clearEnclosed },
      ),
    );
    if (model) {
      await run("model, colours kept", () =>
        removePhotoBackground(c.input, model, { colors: "keep" }),
      );
      await run("model", () => removePhotoBackground(c.input, model));
    }
    const auto =
      cls.kind === "graphic"
        ? variants[0]!
        : (variants.find((v) => v.name === "model") ?? variants[0]!);

    const fmt = (m?: Metrics) =>
      m
        ? `<dl><dt>alpha error</dt><dd>${m.alphaError.toFixed(2)} %</dd><dt>edge alpha error</dt><dd>${m.edgeAlphaError.toFixed(1)} %</dd><dt>halo</dt><dd>${m.haloError.toFixed(1)}</dd><dt>lost / kept</dt><dd>${m.missing.toFixed(2)} % / ${m.extra.toFixed(2)} %</dd></dl>`
        : "";
    const cells = variants
      .map((v) => {
        const picked = v === auto ? " picked" : "";
        if (v.result.status !== "removed")
          return `<figure class="v${picked}"><figcaption>${v.name}</figcaption><div class="refused">Refused: ${v.result.reason}</div></figure>`;
        const src = save(`${c.id}--${v.name.replace(/\W+/g, "-")}.png`, v.result.image);
        return `<figure class="v${picked}"><figcaption>${v.name} · ${Math.round(v.ms)} ms</figcaption><div class="pair"><img class="checker" src="${src}"><img class="dark" src="${src}"></div>${fmt(v.metrics)}</figure>`;
      })
      .join("");
    const inputSrc = save(`${c.id}--input.png`, c.input);
    const truthCell = c.truth
      ? `<figure><figcaption>answer</figcaption><div class="pair"><img class="checker" src="${save(`${c.id}--truth.png`, c.truth)}"></div></figure>`
      : "";
    const expectNote =
      c.expectKind && c.expectKind !== cls.kind
        ? `<span class="warn">expected ${c.expectKind}</span>`
        : "";
    rows.push(`<section id="${c.id}"><h2>${c.title} <small>${c.input.width}×${c.input.height} · classified <b>${cls.kind}</b> (border ${(cls.borderMatch * 100).toFixed(0)} %, flatness ${(cls.flatness * 100).toFixed(0)} %, ${classifyMs.toFixed(0)} ms) ${expectNote}</small></h2>${c.note ? `<p>${c.note}</p>` : ""}
      <div class="row"><figure><figcaption>input</figcaption><img src="${inputSrc}"></figure>${truthCell}${cells}</div></section>`);
    summary.push({
      id: c.id,
      group: c.group,
      classified: cls.kind,
      expected: c.expectKind ?? null,
      variants: variants.map((v) => ({
        name: v.name,
        status: v.result.status,
        reason: v.result.status === "not_removed" ? v.result.reason : undefined,
        ms: Math.round(v.ms),
        ...v.metrics,
      })),
    });
    const best = auto.metrics;
    console.log(
      `${c.id.padEnd(40)} ${cls.kind.padEnd(8)} ${auto.name.padEnd(22)} ${auto.result.status === "removed" ? "" : auto.result.reason} ${best ? `alpha ${best.alphaError.toFixed(2)}% edge ${best.edgeAlphaError.toFixed(1)}% halo ${best.haloError.toFixed(1)} lost ${best.missing.toFixed(2)}% kept ${best.extra.toFixed(2)}%` : ""}`,
    );
  }
  if (raw) console.log(`model runs: ${raw.ms.map((m) => Math.round(m)).join(", ")} ms`);

  writeFileSync(join(out, "results.json"), JSON.stringify(summary, null, 2));
  writeFileSync(
    join(out, "index.html"),
    `<!doctype html><meta charset="utf-8"><title>Background remover evaluation</title>
<style>
body{font:14px/1.4 system-ui,sans-serif;margin:24px;background:#fafafa;color:#222}
h2{font-size:16px;margin:32px 0 8px}h2 small{font-weight:400;color:#666}
.row{display:flex;gap:12px;flex-wrap:wrap;align-items:flex-start}
figure{margin:0;background:#fff;border:1px solid #ddd;padding:8px;border-radius:6px;max-width:420px}
figure.picked{border:2px solid #1f883d}
figcaption{font-weight:600;margin-bottom:6px}
img{max-width:400px;max-height:300px;display:block}
.pair{display:flex;flex-direction:column;gap:6px}
.checker{background:repeating-conic-gradient(#ccc 0 25%,#fff 0 50%) 0 0/16px 16px}
.dark{background:#141418}
dl{display:grid;grid-template-columns:auto auto;gap:0 12px;margin:6px 0 0;font-size:12px}dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}
.refused{padding:24px;color:#b42318}.warn{color:#b42318;font-weight:600}
</style>
<h1>Background remover evaluation</h1>
<p>Green border: the engine the classifier picked. Each result is shown on a checkerboard and on a dark page (where halos show). Metrics need an answer, so the real photos have none.</p>
${rows.join("\n")}`,
  );
  console.log(`\nWrote ${join(out, "index.html")}`);
}

await main();
