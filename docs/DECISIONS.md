# Decisions

Each entry: the decision, why, and what was considered instead. Numbered,
never renumbered; a later entry that replaces an earlier one says so.

## D-01: Two engines, chosen per image

**Decision.** Graphics (logos, icons, illustrations, screenshots on a plain
background) are removed by colour, with no model. Everything else goes to a
segmentation model. `classifyImage` picks: a graphic has a border that is at
least 90 % one colour and a subject whose 16 most common colours (at 4 bits per
channel) cover at least 60 % of it. The visitor can override the choice.

**Why.** A model is the only way to cut out a photo, but on a logo it is
worse than colour removal: it works at 1024 × 1024, cannot know the exact
background colour, and leaves a soft or wobbly edge on what should be a crisp
one. Colour removal is exact on graphics and useless on photos. A product
photo on a white studio background has a plain border too; its shading fails
the flatness test, so it goes to the model, which handles near-white edges
and soft shadows better.

**Considered.** One model for everything (simpler, measurably worse on
logos). Colour removal only (no photos).

## D-02: The graphic engine removes connected background and unmixes edges

**Decision.** See the header of `packages/background-remover/src/graphic.ts`.
In short: background colour and noise from the border; a flood fill from the
border over everything that is not certainly subject; enclosed background
areas cleared by default and kept on request; every pixel within 2 px of the
removed area unmixed as `C = αF + (1 − α)B`, with F the most saturated
subject colour nearby that explains C; soft shadows grown from the background
and turned into semi-transparent black; JPEG noise measured next to the
subject and small faint specks cleared.

**Why.** Each part fixes a failure the evaluation showed:

| Part                                                                                                                                                             | Failure without it                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Flood fill instead of a global colour cut-off                                                                                                                    | White parts of a logo removed with the background                           |
| Edge band of 2 px, F from the interior                                                                                                                           | A faint white fringe on every edge (halo 10 → 0.2)                          |
| Best-fit F in a 5 × 5 neighbourhood                                                                                                                              | A grey border next to a white card turned 90 % transparent                  |
| Thresholds from the noise (3 for a clean PNG)                                                                                                                    | A header bar 13 levels lighter than the page removed                        |
| Noise measured 3–6 px from the subject, second pass                                                                                                              | JPEG ringing left as a smudge around edges                                  |
| Speck clearing                                                                                                                                                   | JPEG blocks left as opaque patches in the background                        |
| Shadow growth only through changes of a few levels per pixel                                                                                                     | A thin grey border taken for a shadow                                       |
| In a noisy image: 3 × 3 median of edge alpha, matched colours for edge pixels, only clearly saturated pixels as subject colours, unexplained edge pixels cleared | A JPEG 60 logo with nibbled, speckled edges on a dark page (halo 8.8 → 5.6) |

**Enclosed areas.** Whether the white inside a shape is a hole (the inside
of an "o") or part of the design (a white star on a red badge) cannot be told
from the pixels. Holes are far more common in logos, so they are cleared by
default; the tool shows a switch whenever enclosed areas were found.

## D-03: BiRefNet lite as the photo model

**Decision.** BiRefNet lite (Peng Zheng et al.), MIT-licensed weights, at
1024 × 1024.

**Considered.**

- BRIA RMBG 1.4 and 2.0: strong, but the weights are for non-commercial use
  only (RMBG 2.0: CC BY-NC 4.0; RMBG 1.4: BRIA's own licence), which an MIT
  project on a commercial company's site cannot use.
- `@imgly/background-removal`: AGPL, incompatible with an MIT package.
- Full BiRefNet: about 490 MB at fp16, too large for a browser download.

**Caveat, recorded so it is not forgotten.** BiRefNet lite lists DIS5K among
its training sets, and DIS5K's own terms restrict commercial use of the
dataset. The weights carry an explicit MIT grant from the model's authors;
whether training-data terms reach a model's users is an open question for
every model trained on DIS5K. This project ships the weights under their MIT
grant and credits the authors.

## D-04: The WebGPU export, reproduced locally

**Decision.** The browser loads the fp16 graph published as
`jiabins0303/birefnet-lite-1024-webgpu` (`onnx/model_fp16.onnx`, SHA-256
`4059896039dfccb0f15b9080ff06d11d90e499449bb045e797055eb8901cf5f4`).

**Why.** The standard export (`onnx-community/BiRefNet_lite-ONNX`) does not
run on ONNX Runtime Web's WebGPU backend: it has Split nodes with 32 outputs
(WebGPU allows 8 storage buffers) and GatherND nodes that fall back to the
CPU and run out of WebAssembly memory. The patched graph rewrites only the
topology; the weights are unchanged.

**Verified.** On 2026-12-21 the patch scripts from that repository were run
on `onnx-community/BiRefNet_lite-ONNX` `onnx/model_fp16.onnx`
(`patch_split.py`, then `patch_deform.py`). The result is byte-identical to
the published file (same SHA-256 as above). So the served file is the
upstream export plus a documented, reproducible rewrite, not a third party's
opaque binary.

## D-05: No dependencies in the core package

**Decision.** `@wingbackcloud/background-remover` is pure TypeScript. A
model is any object implementing `MaskModel`; the browser entry point takes
ONNX Runtime Web as an argument (`createOnnxModel(ort, bytes)`), and the CLI
loads `onnxruntime-node`, an optional peer dependency, only when a model is
used.

**Why.** Graphics need no model, and a site should choose its own ONNX
Runtime build and host it itself. The same rule as the logo splitter.

## D-06: The model is not in git

**Decision.** The ONNX file (115 MB) is never committed (`*.onnx` in
`.gitignore`). The README names the exact source and checksum; wingback.cloud
serves its own copy.

## D-07: The evaluation decides

**Decision.** `eval/` measures both engines against exact answers (see
`eval/README.md`). A change to either engine is judged by running it before
and after. The unit tests guard the behaviour; the evaluation guards the
quality.

## D-08: Names

**Decision.** Repository `wbbackgroundremover`; npm packages
`@wingbackcloud/background-remover` and `@wingbackcloud/background-remover-cli`
(the scope of the logo splitter, the npm organisation `wingbackcloud`); the
command `background-remover`; output files `<name>_transparent.png`; the tool
at `https://wingback.cloud/backgroundremover/`, like `/logosplitter/`.

## D-09: No edge refinement on the model's mask

**Decision.** The photo engine resizes the model's 1024 × 1024 mask to the
full image and does nothing else to its edges.

**Why.** The plan was to fit the mask to the full-resolution edges with a
fast guided filter. Measured on the photo composites (2026-12-21; 14 then,
one later dropped for a faulty reference, so these means differ from
docs/EVALUATION.md), it made every setting worse:

| Mask                    | Alpha error | Edge alpha error | Halo |
| ----------------------- | ----------- | ---------------- | ---- |
| Resized only            | 1.12 %      | 6.7 %            | 8.9  |
| Guided filter, ε = 1e-3 | 1.26 %      | 9.3 %            | 13.0 |
| Guided filter, ε = 1e-2 | 1.32 %      | 10.7 %           | 14.9 |
| Guided filter, ε = 1e-1 | 1.46 %      | 13.5 %           | 18.1 |

BiRefNet's own edges at 1024 are better than what a local linear model
derives from the image's brightness. The filter was removed from the code
rather than kept as a worse option.

**Kept.** Colour estimation at soft edges (blur fusion): halo 9.4 without,
8.9 with on that set; 8.3 and 8.1 on the final one.

## D-10: Two model tiers by device

**Decision.** Devices whose browser offers WebGPU with 16-bit float shaders
get the 1024 × 1024 model (115 MB). Everything else gets the 512 × 512 export
of the same model (`studioludens/birefnet-lite-512`, `onnx/model_fp16.onnx`,
98 MB, MIT) on WebAssembly, and the page says the result is lower quality on
that device.

**Why.** Measured 2026-12-21:

- The 1024 model on WebGPU (Chrome, Apple M2 Max): 1.0–1.1 s per photo after
  a first run of 3 s; its mask matches the fp32 CPU reference to a mean
  difference of 0.0035.
- The 1024 model on WebAssembly fails with `std::bad_alloc`: its working set
  does not fit the 32-bit WebAssembly heap.
- A WebGPU adapter without `shader-f16` (the software adapter of headless
  Chromium) cannot create the session at all.
- The 512 model runs on WebAssembly in about 5.5 s single-threaded (0.65 s on
  WebGPU).
- Quality on the composites: 1024 gives edge error 6.7 % and halo 8.9; 512
  gives 13.0 % and 18.4. Clearly worse, still far better than nothing.

**Caveat.** The 512 export was made by Studio Ludens with a patched
PyTorch 2.0.1 exporter that is not practical to reproduce here, so unlike
D-04 its provenance rests on their published file.
