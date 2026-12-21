# @wingbackcloud/background-remover

Remove the background from an image: exact colour removal for logos and
graphics, a segmentation model for photos. Pure TypeScript, no dependencies,
runs in the browser, in a Web Worker and in Node.

```sh
npm install @wingbackcloud/background-remover
```

No code needed? Use it at
[wingback.cloud/backgroundremover](https://wingback.cloud/backgroundremover/).

## Graphics: no model needed

```ts
import { removeBackground } from "@wingbackcloud/background-remover";

const result = await removeBackground({ data, width, height }); // straight RGBA
if (result.status === "removed") {
  result.image; // RGBA, same size, background transparent
  result.kind; // "graphic"
  result.background; // { r, g, b }: the colour that was removed
  result.enclosedAreas; // background-coloured areas inside the subject (0 when none)
} else {
  result.reason; // "NO_PLAIN_BACKGROUND" | "NO_BACKGROUND" | "NOTHING_LEFT"
}
```

Options for the graphic engine:

| Option          | Default    | Meaning                                                                                                                                     |
| --------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `clearEnclosed` | `true`     | Also clear background-coloured areas the subject encloses (the inside of an "o"). Set `false` for a white star on a red badge, for example. |
| `background`    | the border | Remove this colour instead of the one read from the image's border.                                                                         |
| `kind`          | automatic  | `"graphic"` or `"photo"` to skip the classifier.                                                                                            |

## Photos: bring a model

The photo engine takes any object that implements `MaskModel`: a function from
a normalised `1 × 3 × N × N` tensor to one value per pixel. The package ships
no model and loads nothing by itself.

```ts
interface MaskModel {
  inputSize: number; // N, e.g. 1024
  mean: [number, number, number]; // normalisation of 0–1 RGB
  std: [number, number, number];
  logits: boolean; // true when the output still needs a sigmoid
  run(input: Float32Array): Promise<Float32Array>;
}
```

In the browser, `/browser` builds one from ONNX Runtime Web:

```ts
import * as ort from "onnxruntime-web/webgpu";
import {
  createOnnxModel,
  decodeImage,
  encodePng,
  fetchModel,
  removeBackground,
} from "@wingbackcloud/background-remover/browser";

const bytes = await fetchModel(["/models/part-0.bin", "/models/part-1.bin"], {
  onProgress: (received, total) => console.log(received / total),
}); // kept in Cache Storage after the first download
const model = await createOnnxModel(ort, bytes); // tries WebGPU, then WebAssembly
const result = await removeBackground(await decodeImage(file), { model });
if (result.status === "removed") download(await encodePng(result.image));
```

The model used by wingback.cloud is BiRefNet lite (MIT), in the WebGPU export
`jiabins0303/birefnet-lite-1024-webgpu` (`onnx/model_fp16.onnx`, SHA-256
`4059896039dfccb0f15b9080ff06d11d90e499449bb045e797055eb8901cf5f4`), with
the 512 × 512 export `studioludens/birefnet-lite-512` for devices without
WebGPU. See [docs/DECISIONS.md](../../docs/DECISIONS.md), D-03, D-04 and D-10.

## Exports

| Export                                                                                | What it does                                                                                                       |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `removeBackground(img, options)`                                                      | Picks the engine and runs it. Falls back to the photo engine when a model is given and the graphic engine refuses. |
| `classifyImage(img)`                                                                  | `{ kind, alreadyTransparent, background, borderMatch, flatness }`.                                                 |
| `removeGraphicBackground(img, options)`                                               | The graphic engine alone (synchronous).                                                                            |
| `removePhotoBackground(img, model, options)`                                          | The photo engine alone. `colors: "keep"` skips the colour estimation at soft edges.                                |
| `predictMask(img, model)`                                                             | The model's raw mask at its input size.                                                                            |
| `readBorder(img)`                                                                     | Background colour, border match and noise.                                                                         |
| `/browser`: `decodeImage`, `encodePng`, `createOnnxModel`, `fetchModel`, `MAX_PIXELS` | Browser I/O and the ONNX Runtime Web model.                                                                        |

## Gotchas

- **Straight alpha in, straight alpha out.** Canvas `getImageData` gives
  straight RGBA; so does `sharp().raw()` with `ensureAlpha()`.
- **An image that is already transparent** is processed as if it were laid
  over white. `classifyImage(img).alreadyTransparent` tells you first.
- **The enclosed-area choice cannot be made from pixels.** The default
  (clear) is right for lettering; offer the switch when
  `enclosedAreas > 0`.
- **Use a Web Worker in the browser.** The photo engine takes around a second
  on a recent GPU and several on WebAssembly; the graphic engine is
  milliseconds to a few hundred for large images.
