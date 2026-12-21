# Changelog

## 0.1.2 (2026-12-21)

Documentation only; the code is unchanged.

- The npm description is shortened to fit npm's limit of 255 characters
  ("locally" instead of "locally on your computer"); 0.1.1's was cut off.
  GitHub and the README keep the full wording.

## 0.1.1 (2026-12-21)

Documentation only; the code is unchanged.

- New package description on npm: what the tool does in plain words, and
  that images are never uploaded. The library's description no longer
  mentions edge refinement, which was removed before 0.1.0 (D-09).
- Docs: `docs/ALGORITHM.md` (how both engines work) and
  `docs/DEVELOPMENT.md` (how 0.1.0 was built and measured).

## 0.1.0 (2026-12-21)

First release.

- `@wingbackcloud/background-remover`: two engines chosen per image. The
  graphic engine removes a plain background by colour with no model (connected
  background only, enclosed areas optional, edge unmixing without halos, soft
  shadows, JPEG noise handling). The photo engine runs any segmentation model
  through the `MaskModel` interface and takes the background colour out of
  soft edges. `/browser` adds decoding, PNG encoding, an ONNX Runtime Web model
  and a cached, split-file model download.
- `@wingbackcloud/background-remover-cli`: the `background-remover` command
  for PNG and JPEG files; photos with `--model` and `onnxruntime-node`.
- `eval/`: the quality evaluation the release was decided on.
