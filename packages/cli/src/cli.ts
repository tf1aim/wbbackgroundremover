#!/usr/bin/env node
/**
 * `background-remover`: remove the background from image files.
 *
 * Exit codes: 0 when every file was done, 2 when at least one was refused
 * (the reason is printed), 1 on a usage or read error.
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadModel, REASON_TEXT, removePath, type PathResult } from "./node.js";

const HELP = `Usage: background-remover [options] <file...>

Remove the background from PNG and JPEG files. Writes <name>_transparent.png.

Logos, icons and screenshots on a plain background are removed by colour,
exactly, with nothing else installed. Photos need the segmentation model:
pass --model and install onnxruntime-node.

Options:
  -o, --out <dir>       Write the results here (default: next to each input)
  -m, --model <file>    BiRefNet ONNX model for photos (see the README)
      --engine <name>   Force "graphic" or "photo" instead of choosing per image
      --keep-enclosed   Keep background-coloured areas inside the subject
      --dry-run         Analyse only, write nothing
      --json            Print machine-readable results
  -h, --help            Show this help
  -v, --version         Show the version

No code? Use it in the browser: https://wingback.cloud/backgroundremover/
`;

function version(): string {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
    version: string;
  };
  return pkg.version;
}

async function main(argv: string[]): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        out: { type: "string", short: "o" },
        model: { type: "string", short: "m" },
        engine: { type: "string" },
        "keep-enclosed": { type: "boolean" },
        "dry-run": { type: "boolean" },
        json: { type: "boolean" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n\n${HELP}`);
    return 1;
  }
  const { values, positionals } = parsed;
  if (values.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (values.version) {
    process.stdout.write(`${version()}\n`);
    return 0;
  }
  if (positionals.length === 0) {
    process.stderr.write(HELP);
    return 1;
  }
  if (values.engine && values.engine !== "graphic" && values.engine !== "photo") {
    process.stderr.write(`--engine must be "graphic" or "photo"\n`);
    return 1;
  }
  let model;
  if (values.model) {
    try {
      model = await loadModel(values.model);
    } catch (error) {
      process.stderr.write(`${(error as Error).message}\n`);
      return 1;
    }
  }

  const results: PathResult[] = [];
  let failedToRead = false;
  for (const input of positionals) {
    try {
      results.push(
        await removePath(input, {
          ...(values.out ? { outDir: values.out } : {}),
          ...(values.engine ? { kind: values.engine as "graphic" | "photo" } : {}),
          ...(model ? { model } : {}),
          keepEnclosed: values["keep-enclosed"] ?? false,
          dryRun: values["dry-run"] ?? false,
        }),
      );
    } catch (error) {
      failedToRead = true;
      process.stderr.write(`${(error as Error).message}\n`);
    }
  }

  if (values.json) {
    const plain = results.map(({ input, classified, result, written }) => ({
      input,
      classified,
      status: result.status,
      ...(result.status === "removed"
        ? {
            engine: result.kind,
            background: result.background,
            enclosedAreas: result.enclosedAreas,
          }
        : { reason: result.reason }),
      ...(written ? { written } : {}),
    }));
    process.stdout.write(`${JSON.stringify(plain, null, 2)}\n`);
  } else {
    for (const { input, result, written } of results) {
      if (result.status === "removed") {
        const where = written ? `\n  → ${written}` : " (dry run)";
        process.stdout.write(`✓ ${input}: ${result.kind} engine${where}\n`);
      } else {
        process.stdout.write(
          `✗ ${input}: ${REASON_TEXT[result.reason] ?? result.reason} (${result.reason})\n`,
        );
      }
    }
  }

  if (failedToRead) return 1;
  return results.every((r) => r.result.status === "removed") ? 0 : 2;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exit(1);
  },
);
