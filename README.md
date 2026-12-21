# Background Remover

Remove the background from an image and get a transparent PNG. Logos and
graphics are cut out by their colour. In photos, an AI model finds the
subject. Everything runs in your browser or locally on your computer, so your
images are never uploaded to a server.

- **Two engines, chosen per image.** Logos and graphics on a plain background
  are removed **by colour, exactly**, with no AI: crisp edges, no halo, white
  parts of the logo kept. Photos go to a **segmentation model** (BiRefNet, MIT)
  that runs on the visitor's device.
- **No halos.** Edge pixels are unmixed from the old background, so a logo cut
  from white has no light fringe on a dark page, and hair cut from a wall does
  not keep the wall's colour.
- **Measured, not guessed.** Every engine change is judged by an
  [evaluation](eval/README.md) against exact answers.
- **Runs anywhere.** The core has no dependencies and no I/O: browser, Web
  Worker, Node. In the browser nothing is uploaded.

**No code needed?** Use it in your browser at
**[wingback.cloud/backgroundremover](https://wingback.cloud/backgroundremover/)**.

## Packages

| Package                                                            | What it is                                                                                                                                                    |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@wingbackcloud/background-remover`](packages/background-remover) | The library: both engines, plus a `/browser` entry point with decoding, PNG encoding, an ONNX Runtime Web model and a cached model download. No dependencies. |
| [`@wingbackcloud/background-remover-cli`](packages/cli)            | The `background-remover` command and a Node API for PNG and JPEG files. Photos need `onnxruntime-node` and a model file.                                      |

## Command line

```sh
npx @wingbackcloud/background-remover-cli logo.jpg
# ✓ logo.jpg: graphic engine
#   → logo_transparent.png

npm install -g @wingbackcloud/background-remover-cli onnxruntime-node
background-remover --model birefnet-lite.onnx photo.jpg
```

## In code

```ts
import { removeBackground } from "@wingbackcloud/background-remover";

const result = await removeBackground({ data, width, height }); // RGBA
if (result.status === "removed") result.image; // same size, transparent background
```

Photos need a model; the [library README](packages/background-remover/README.md)
shows how to run BiRefNet in the browser with ONNX Runtime Web, and lists
every export and option.

## How good is it?

Measured on 2026-12-21 with the [evaluation](eval/README.md):

**Graphics**, 18 cases with exact answers (the Wingback logo at three sizes,
on four backgrounds, as JPEG 90 and 60; shapes with holes; hairlines; light
grey on white; a gradient; a soft shadow; a screenshot; white on navy):
mean alpha error **0.01 %** on lossless files, **0.1 to 0.2 %** on JPEGs. The
halo on a contrasting background is 0.0 to 0.4 levels (of 255) on lossless
files and 0.9 to 5.6 on JPEGs.

**Photos**, 13 cut-out photos of people, pets and objects laid over real
scenes: mean alpha error **0.45 %**, 5.9 % in the band around edges
([all numbers](docs/EVALUATION.md)). The model takes about 1 second per photo
on a recent GPU in the browser (WebGPU).

What it does **not** do well: subjects that are the same colour as their
background, see-through objects (glass), and very fine hair against a busy
background. The graphic engine cannot tell a hole in a letter from white that
belongs to the design (a white star on a red badge); it clears such areas by
default and keeps them with `clearEnclosed: false`.

## Development

```sh
pnpm install
pnpm check            # format, build, typecheck, all unit tests
pnpm --filter @wingbackcloud/background-remover test:browser   # Chromium, Firefox, WebKit smoke test
pnpm eval             # quality evaluation, see eval/README.md
```

Docs: [how it works](docs/ALGORITHM.md) ·
[design decisions](docs/DECISIONS.md) ·
[evaluation results](docs/EVALUATION.md) ·
[how it was built](docs/DEVELOPMENT.md) · [changelog](CHANGELOG.md) ·
[contributing](CONTRIBUTING.md)

## Licence and credits

[MIT](LICENSE). The photo engine is designed for
[BiRefNet](https://github.com/ZhengPeng7/BiRefNet) by Peng Zheng et al.
(MIT), which is not part of this repository. The Wingback logo in
`eval/fixtures` is a trademark of Wingback and is not covered by the licence.
