# @wingbackcloud/background-remover-cli

Remove the background from PNG and JPEG files on the command line.

```sh
npx @wingbackcloud/background-remover-cli logo.png
# ✓ logo.png: graphic engine
#   → logo_transparent.png

npx @wingbackcloud/background-remover-cli --out clean/ brand/*.jpg
npx @wingbackcloud/background-remover-cli --keep-enclosed badge.png
npx @wingbackcloud/background-remover-cli --json --dry-run *.png
```

Logos, icons and screenshots on a plain background need nothing else.
**Photos** need the segmentation model and ONNX Runtime for Node:

```sh
npm install -g @wingbackcloud/background-remover-cli onnxruntime-node
background-remover --model birefnet-lite.onnx photo.jpg
```

Any BiRefNet ONNX export with a 1024 × 1024 input works, for example
`onnx/model.onnx` from
[onnx-community/BiRefNet_lite-ONNX](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX)
(MIT).

Exit code 0 when every file was done, 2 when at least one was refused (the
reason is printed), 1 on a read or usage error.

## Node API

```ts
import { removePath, loadModel } from "@wingbackcloud/background-remover-cli";

const { result, written } = await removePath("photo.jpg", {
  outDir: "out",
  model: await loadModel("birefnet-lite.onnx"),
});
```

`decodeImage`, `decodePng`, `decodeJpeg` and `encodePng` are exported too.
