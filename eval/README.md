# Evaluation

Measures both engines against known answers and writes a comparison page.
It is how changes to the engines are judged: run it before and after, and
compare the numbers and the page.

```sh
pnpm eval                       # from the repository root
ONLY=wingback pnpm eval         # only cases whose id contains "wingback"
MODEL=path/to/model.onnx pnpm eval
```

The page is `eval/.out/index.html`; the numbers are in `eval/.out/results.json`.

## The test set

**Graphics** (`src/graphics.ts`, always available). Each case draws a subject
as SVG, renders it to a transparent PNG with resvg (that is the exact answer)
and lays it over a background, sometimes through a JPEG round trip. Cases:
the Wingback logo on white, mint, black and its own red, at 240, 1,200 and
3,200 px, running off the edge, and as JPEG 90 and 60; shapes with holes
(plain and JPEG 70); a badge whose white star belongs to the design; hairlines;
light grey on white; a gradient that fades towards the background; a card
with a soft shadow; a screenshot on light grey; a white mark on navy (plain
and JPEG 80).

The Wingback logo (`fixtures/wingback.svg`) is a trademark of Wingback and is
not covered by this repository's MIT licence. Everything else is drawn in code.

**Photos** (`src/photos.ts`, downloaded, not committed). Put files in
`eval/.cache/photos/`:

- `cutouts/*.png`: photos already cut out with real transparency. Each is laid
  over one of the backgrounds, so the answer is known exactly.
- `backgrounds/*.jpg`: scenes for those composites.
- `real/*.jpg`: ordinary photos with no answer, judged by eye on the page.

The set used for the 0.1 decision was 14 cut-outs from Wikimedia Commons (cats,
dogs, people, a camera, a cash register, a truck, a mushroom), 10 scenes and 13
real photos from Unsplash via picsum.photos. Its source list with licences is
written to `eval/.cache/photos/SOURCES.md` by the download step; the images
stay out of the repository because their licences (CC BY-SA and others) are not
MIT.

**Model.** By default `~/.cache/wbbg/models/lite_fp32.onnx` (BiRefNet lite,
`onnx-community/BiRefNet_lite-ONNX`, `onnx/model.onnx`). Without it only the
graphic engine runs.

## The numbers

See `src/metrics.ts`:

- **alpha error**: mean |α − α_true| over the image, percent.
- **edge alpha error**: the same over the band within 3 px of an edge.
- **halo**: result and answer both laid on a contrasting colour, mean absolute
  difference in the edge band (0–255). This is the fringe you see on a dark page.
- **lost / kept**: share of subject pixels lost, and of background pixels kept.

## Helper scripts

- `src/diag.ts <case>`: where a graphic case's alpha differs from the answer.
- `src/zoom.ts <case> <x> <y>`: a 4× crop of the result over dark, its alpha
  and its colours, written to `eval/.out/zoom-*.png`.
- `src/refmask.ts <model> <photo> <out.json>`: the fp32 model's mask for one
  photo, as the reference for
  `packages/background-remover/test-browser/model-check.mjs`, which runs the
  browser model in Chrome and compares.
- `src/site-assets.ts`: the example and demo images of
  wingback.cloud/backgroundremover, made with this engine.
