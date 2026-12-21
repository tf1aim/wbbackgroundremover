# Changelog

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
