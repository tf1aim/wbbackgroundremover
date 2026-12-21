# How this was built

A record of how version 0.1.0 came about on 2026-12-21: the order of work, what
was measured at each step, what was tried and dropped, and how to repeat the
checks. The method is described in [ALGORITHM.md](ALGORITHM.md), the choices in
[DECISIONS.md](DECISIONS.md), the final numbers in [EVALUATION.md](EVALUATION.md).

## The brief

The maintainer asked for a tool that removes the background from "any PNG and
so on", on wingback.cloud, with the engine open source like the Logo
Splitter's. An earlier attempt with an AI tool had worked poorly. The agreed
plan was:

0. **Quality test first**, as a go/no-go: build a test set with known answers,
   measure, and only build the page if the photo results are good.
1. The open-source repository (this one): MIT, Wingback Portal Co., a library
   and a CLI.
2. The page at `wingback.cloud/backgroundremover/`.
3. Launch: deploy, live check, npm, GitHub releases, documentation.

The usual reasons such tools work poorly were named up front, and each became
a requirement: one global colour cut-off (white parts of a logo vanish),
halos (edge pixels keep the old background colour), low-resolution masks
stretched to full size (soft, wobbly edges), and one method for every kind of
image.

## Phase 0: the quality test

### The test set (`eval/`)

- **Graphics with exact answers.** Each case is an SVG rendered by resvg to a
  transparent, anti-aliased PNG (the answer), laid over a background colour,
  sometimes through a JPEG round trip (`eval/src/graphics.ts`). 19 cases: the
  Wingback logo (the only real logo allowed in the repository) on white, mint,
  black and its own red, at 240, 1,200 and 3,200 px, running off the edge, as
  JPEG 90 and 60; drawn shapes with holes (plain and JPEG 70); a badge whose
  white star belongs to the design; hairlines down to 0.6 px; light grey on
  white; a gradient fading towards the background; a card with a soft shadow;
  a screenshot on light grey; a white mark on navy (plain and JPEG 80).
- **Photos with exact answers.** Photos that are already cut out, from
  Wikimedia Commons' "Cut out photography", "Cats/Dogs on transparent
  background" and similar categories (cats, dogs, people, a camera, a cash
  register, a truck, a mushroom), each laid over a real scene from
  picsum.photos (Unsplash). 14 at first; one, an Alaskan Malamute, was
  dropped after inspection because its "cut-out" included a drawn green
  ground piece the model rightly left out, so its answer was wrong.
- **Real photos without answers.** 13 from picsum.photos chosen from a contact
  sheet of 28 for variety: portraits with curly and backlit hair, pets, a bear,
  a guitarist in a record shop, a street scene. Judged by eye.
- The downloaded photos are not committed (their licences are not MIT); the
  download step writes their sources and licences to
  `eval/.cache/photos/SOURCES.md`.

### The metrics (`eval/src/metrics.ts`)

Alpha error over the whole image; alpha error in the band within 3 px of an
edge (where quality differences are); **halo**, the colour difference against
the answer with both laid on a contrasting colour, in that band (what a
viewer sees on a dark page); and the share of subject lost and background
kept. The comparison page (`eval/.out/index.html`) shows each case's input,
answer and every variant on a checkerboard and on a dark page.

### The model

BiRefNet lite was chosen for its MIT-licensed weights (D-03). The exports on
Hugging Face were inspected: the full model is 490 MB at fp16 (too big), the
lite model 115 MB at fp16 and 224 MB at fp32. The evaluation runs the fp32
lite model with ONNX Runtime for Node on the CPU (about 3.5 s per photo on an
Apple M2 Max).

## The graphic engine, iteration by iteration

Each row was one change, measured on all graphic cases before the next.

| Step | Change                                                                                          | Effect                                                                                                                    |
| ---- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1    | Flood fill from the border, projection onto the nearest subject colour, noise floor             | Wingback logo: alpha error 0.45 %, halo 10. Shadow card and screenshot badly wrong.                                       |
| 2    | Edge band: subject pixels within 2 px of the background are unmixed too, F from the interior    | Logo halo 10 → 0.2; only 5 of 555,000 pixels off. Shadows grown as darkenings.                                            |
| 3    | Shadow growth limited to changes of a few levels per pixel                                      | A 1.5 px grey card border had been taken for a shadow and turned 89 % transparent.                                        |
| 4    | Thresholds from the noise with a floor of 3 (was 6)                                             | Screenshot: a header bar 13 levels from the page had been removed (17 % of the subject lost → 1 %). JPEG cases got worse. |
| 5    | Noise measured 3–6 px from the subject, second pass                                             | JPEG 90 back to normal. JPEG's flat border has noise 0, the ringing is only near edges.                                   |
| 6    | Best-fit subject colour in the 5 × 5 neighbourhood, residual test; JPEG specks cleared          | Screenshot halo 44 → 0.4, hairlines 10.6 → 0.1, JPEG 60 halo 16.6 → 8.7.                                                  |
| 7    | Noisy images: 3 × 3 median of edge alpha                                                        | Metrics unchanged, but by eye the edges of a JPEG 60 logo on a dark page were still nibbled.                              |
| 8    | Faint pixels take their matched colour instead of the unmixed one                               | Random cyan and white pixels at the edge gone.                                                                            |
| 9    | Noisy images: only clearly saturated pixels as subject colours, unexplained edge pixels cleared | The last white specks gone; JPEG 60 halo 8.2 → 5.6.                                                                       |
| 10   | Tried: a wider edge band (3, then 4 px) for noisy images                                        | Worse on JPEG 90 and 70 (halo 2.5 → 3.5, 2.8 → 4.3); measured band widths 2, 3, 4; 2 kept.                                |

Two lessons from this: the metrics missed the nibbled JPEG edges that a 4×
zoom showed at once (`eval/src/zoom.ts` was written for that), and a JPEG's
noise is not where you would measure it.

## The photo engine, measured

| Variant                                     | Alpha  | Edge   | Halo |
| ------------------------------------------- | ------ | ------ | ---- |
| Mask resized only                           | 1.12 % | 6.7 %  | 8.9  |
| + guided filter ε = 1e-4 (the plan)         | 1.25 % | 9.0 %  | 12.6 |
| + guided filter ε = 1e-3                    | 1.26 % | 9.3 %  | 13.0 |
| + guided filter ε = 1e-2                    | 1.32 % | 10.7 % | 14.9 |
| + guided filter ε = 1e-1                    | 1.46 % | 13.5 % | 18.1 |
| Mask resized, colours kept (no blur fusion) | 1.12 % | 6.7 %  | 9.4  |

(The 14-case set, before the faulty case was dropped.) The guided filter, which
the plan had as the way to get full-resolution edges, made everything worse
and was removed from the code (D-09). Blur fusion stayed. On the final 13-case
set the photo engine has mean alpha error 0.45 %, edge 5.9 %, halo 8.1.

By eye on the real photos: the subject was found in every one, hair and fur
are clean, and nothing in a background was kept. Verdict for Phase 0: go,
with both engines.

## Running in the browser

### Is the model what it claims to be?

The fp16 model that runs on WebGPU is a third-party rewrite of the
onnx-community export (`jiabins0303/birefnet-lite-1024-webgpu`). Its two patch
scripts were read (graph manipulation with `onnx` only, no network or
process calls), run on `onnx-community/BiRefNet_lite-ONNX`'s
`onnx/model_fp16.onnx`, and the result was **byte-identical** to the
published file (SHA-256 `40598960…cf5f4`). So the served file is the upstream
export plus a reproducible rewrite (D-04).

### Does it run, and does it give the same answer?

`packages/background-remover/test-browser/model-check.mjs` serves the built
package, ONNX Runtime Web and a model file, runs the model in a browser
through Playwright, times three runs and compares the mask with a reference
from Node (`eval/src/refmask.ts`):

```sh
node --experimental-strip-types eval/src/refmask.ts <fp32 model> <photo> ref.json
CHANNEL=chrome node packages/background-remover/test-browser/model-check.mjs <model> <photo> ref.json
# EP=wasm SIZE=512 … to test the WebAssembly path or the 512 model
```

Findings (Chrome, Apple M2 Max, ONNX Runtime Web 1.31.1):

- Headless Chromium's own build only has a software GPU (SwiftShader)
  without 16-bit float shaders: the fp16 model cannot even create a session.
  Google Chrome on the real GPU can.
- 1024 model on WebGPU: 3.0 s first run, then 1.0–1.1 s. Mask versus the fp32
  CPU reference: mean difference 0.0035.
- 1024 model on WebAssembly: `std::bad_alloc`. No fallback with this model.
- 512 model (`studioludens/birefnet-lite-512`, MIT): 5.5 s on WebAssembly
  (one thread), 0.65 s on WebGPU. Measured with the same evaluation: edge
  error 13.0 % and halo 18.4, against 6.7 % and 8.9 for the 1024 model.

Hence two tiers (D-10): 1024 on WebGPU with 16-bit shaders, 512 on
WebAssembly everywhere else, with the page saying which one ran.

The plain browser smoke test (`test-browser/smoke.mjs`, in CI) checks the
graphic engine in Chromium, Firefox and WebKit: decode a drawn PNG and JPEG,
remove, encode, decode again, check alpha and colour.

## Release

- `pnpm check` (format, types, 24 library and 5 CLI unit tests) and the smoke
  test pass; GitHub Actions runs both on every push (Node 20 and 22, three
  browsers).
- npm: `pnpm -r --filter "./packages/*" publish --access public` with a
  granular token for the `wingbackcloud` organisation, kept in the
  maintainer's Keychain and passed through a temporary npm config. The
  packages took about 15 minutes to appear in the public registry.
- Git tag `v0.1.0` and a GitHub release with the changelog.

## Repeating it

```sh
pnpm install
pnpm check
pnpm --filter @wingbackcloud/background-remover test:browser
pnpm eval                       # graphics always; photos if eval/.cache/photos exists
node --experimental-strip-types eval/src/zoom.ts wingback-jpeg60 60 60   # 4× crop into eval/.out
```

The model for the evaluation is expected at
`~/.cache/wbbg/models/lite_fp32.onnx` (or `MODEL=…`), from
`onnx-community/BiRefNet_lite-ONNX`, `onnx/model.onnx`.
