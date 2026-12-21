import { removeGraphicBackground } from "@wingbackcloud/background-remover";
import { graphicCases } from "./graphics.ts";
const id = process.argv[2] ?? "wingback-white";
const c = graphicCases(new URL("../fixtures", import.meta.url).pathname).find((x) => x.id === id)!;
const r = removeGraphicBackground(
  c.input,
  c.clearEnclosed === undefined ? {} : { clearEnclosed: c.clearEnclosed },
);
if (r.status !== "removed") throw new Error(r.reason);
const { width } = c.input;
const hist: Record<string, number> = {};
const samples: string[] = [];
for (let p = 0; p < width * c.input.height; p++) {
  const at = c.truth!.data[p * 4 + 3]!,
    ar = r.image.data[p * 4 + 3]!;
  const e = ar - at;
  const k =
    Math.abs(e) < 8
      ? "ok"
      : `${e > 0 ? "+" : "-"}${Math.min(5, Math.floor(Math.abs(e) / 51))} truth${at === 0 ? "0" : at === 255 ? "255" : "mid"}`;
  hist[k] = (hist[k] ?? 0) + 1;
  if (Math.abs(e) > 100 && samples.length < 12)
    samples.push(
      `(${p % width},${Math.floor(p / width)}) truth=${at} got=${ar} in=${[...c.input.data.subarray(p * 4, p * 4 + 3)]} truthRGB=${[...c.truth!.data.subarray(p * 4, p * 4 + 3)]}`,
    );
}
console.log(hist, samples.join("\n"));
