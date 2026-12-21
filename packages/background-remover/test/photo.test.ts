import { describe, expect, it } from "vitest";
import { removeBackground, removePhotoBackground, type MaskModel } from "../src/index.js";
import { boxBlur, fitWithin, resizePlane } from "../src/ops.js";
import { alphaAt, alphaError, BLUE, disc, draw, noise, RED } from "./draw.js";

/** A stand-in model that "segments" a known disc, in input coordinates scaled to its size. */
function discModel(size: number, cx: number, cy: number, r: number, logits = false): MaskModel {
  return {
    inputSize: size,
    mean: [0.5, 0.5, 0.5],
    std: [0.5, 0.5, 0.5],
    logits,
    async run(input) {
      expect(input.length).toBe(3 * size * size);
      const out = new Float32Array(size * size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const inside = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r;
          out[y * size + x] = logits ? (inside ? 12 : -12) : inside ? 1 : 0;
        }
      }
      return out;
    },
  };
}

describe("removePhotoBackground", () => {
  const { input, truth } = draw(160, 160, BLUE, [{ shape: disc(80, 80, 50), color: RED }]);

  it("turns the model's mask into a full-size cut-out", async () => {
    const result = await removePhotoBackground(input, discModel(64, 32, 32, 20), {});
    if (result.status !== "removed") throw new Error(result.status);
    expect(result.kind).toBe("photo");
    expect(result.image.width).toBe(160);
    expect(alphaError(result.image, truth)).toBeLessThan(0.03);
    expect(alphaAt(result.image, 80, 80)).toBe(255);
    expect(alphaAt(result.image, 5, 5)).toBe(0);
  });

  it("applies a sigmoid to logits", async () => {
    const result = await removePhotoBackground(input, discModel(64, 32, 32, 20, true), {});
    if (result.status !== "removed") throw new Error(result.status);
    expect(alphaAt(result.image, 80, 80)).toBe(255);
  });

  it("keeps the input's colours when asked", async () => {
    const result = await removePhotoBackground(input, discModel(64, 32, 32, 20), {
      colors: "keep",
    });
    if (result.status !== "removed") throw new Error(result.status);
    for (let i = 0; i < 4 * 160 * 160; i += 4) {
      expect(result.image.data[i]).toBe(input.data[i]);
      expect(result.image.data[i + 2]).toBe(input.data[i + 2]);
    }
  });

  it("estimates the subject colour at soft edges instead of keeping the background's", async () => {
    const result = await removePhotoBackground(input, discModel(64, 32, 32, 20), {});
    if (result.status !== "removed") throw new Error(result.status);
    let blueish = 0;
    let visible = 0;
    for (let i = 0; i < result.image.data.length; i += 4) {
      if (result.image.data[i + 3]! > 25) {
        visible++;
        if (result.image.data[i + 2]! > result.image.data[i]!) blueish++;
      }
    }
    expect(blueish / visible).toBeLessThan(0.01);
  });

  it("reports when the model finds nothing", async () => {
    const empty: MaskModel = {
      ...discModel(32, 0, 0, 0),
      run: async () => new Float32Array(32 * 32),
    };
    expect(await removePhotoBackground(input, empty)).toEqual({
      status: "not_removed",
      reason: "NOTHING_LEFT",
    });
  });
});

describe("removeBackground", () => {
  it("sends a photo to the model", async () => {
    const result = await removeBackground(noise(64, 64), { model: discModel(32, 16, 16, 10) });
    if (result.status !== "removed") throw new Error(result.status);
    expect(result.kind).toBe("photo");
  });

  it("refuses a photo without a model", async () => {
    expect((await removeBackground(noise(64, 64))).status).toBe("not_removed");
  });
});

describe("ops", () => {
  it("resizing keeps the mean of a plane", () => {
    const data = new Float32Array(100 * 80).map((_, k) => (k % 7) / 7);
    const mean = (d: Float32Array) => d.reduce((s, v) => s + v, 0) / d.length;
    const small = resizePlane({ width: 100, height: 80, data }, 33, 27);
    expect(mean(small.data)).toBeCloseTo(mean(data), 2);
  });

  it("a box blur leaves a constant plane unchanged", () => {
    const blurred = boxBlur({ width: 20, height: 10, data: new Float32Array(200).fill(0.25) }, 4);
    for (const v of blurred.data) expect(v).toBeCloseTo(0.25, 6);
  });

  it("fits a size within a long edge without enlarging", () => {
    expect(fitWithin(4000, 3000, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(fitWithin(800, 600, 2048)).toEqual({ width: 800, height: 600 });
  });
});
