# Contributing

Issues and pull requests are welcome.

## Setup

```sh
pnpm install
pnpm check                                                      # format, build, typecheck, unit tests
pnpm --filter @wingbackcloud/background-remover test:browser    # needs: pnpm --filter @wingbackcloud/background-remover exec playwright install
pnpm eval                                                       # quality evaluation, see eval/README.md
```

## Rules

- **Quality is measured, not argued.** A change to either engine comes with
  the evaluation before and after (`pnpm eval`, see
  [eval/README.md](eval/README.md)). A change that improves one case and
  makes the set worse will not be merged.
- **No real logos or photos in the repository** apart from the Wingback logo
  in `eval/fixtures`. Trademarks and most photo licences cannot be relicensed
  under MIT. Unit tests draw their own shapes (`test/draw.ts`); photos for the
  evaluation are downloaded into `eval/.cache/`, which is not committed.
- **The core stays pure**: no DOM, no Node APIs and no dependencies in
  `packages/background-remover/src` outside `browser.ts`, and `browser.ts`
  takes ONNX Runtime as an argument instead of importing it.
- **No model files in git.** `*.onnx` is ignored; the README names the exact
  source and checksum.
- A decision a reasonable person could have made differently gets an entry in
  [docs/DECISIONS.md](docs/DECISIONS.md).

## Releasing

1. Update both `package.json` versions (they move together) and `CHANGELOG.md`.
2. `pnpm check` and the browser smoke test pass.
3. `pnpm -r --filter ./packages/* publish --access public` from a clean `main`.
