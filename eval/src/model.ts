/** BiRefNet through ONNX Runtime for Node, as a {@link MaskModel}. */
import * as ort from "onnxruntime-node";
import type { MaskModel } from "@wingbackcloud/background-remover";

export async function loadModel(path: string, size = 1024): Promise<MaskModel & { ms: number[] }> {
  const session = await ort.InferenceSession.create(path, { logSeverityLevel: 3 });
  const input = session.inputNames[0]!;
  const output = session.outputNames[0]!;
  const ms: number[] = [];
  return {
    inputSize: size,
    mean: [0.485, 0.456, 0.406],
    std: [0.229, 0.224, 0.225],
    logits: true,
    ms,
    async run(data) {
      const t = performance.now();
      const result = await session.run({
        [input]: new ort.Tensor("float32", data, [1, 3, size, size]),
      });
      ms.push(performance.now() - t);
      return result[output]!.data as Float32Array;
    },
  };
}
