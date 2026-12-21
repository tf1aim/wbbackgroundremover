// Dumps every 97th value of the fp32 model's mask for one photo, to compare with the browser.
import { writeFileSync } from "node:fs";
import { predictMask } from "@wingbackcloud/background-remover";
import { decodeFile } from "./codec.ts";
import { loadModel } from "./model.ts";
const [model, photo, out] = process.argv.slice(2);
const m = await predictMask(decodeFile(photo!), await loadModel(model!));
writeFileSync(out!, JSON.stringify(Array.from(m.data.filter((_, k) => k % 97 === 0))));
