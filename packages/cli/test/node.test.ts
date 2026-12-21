import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import jpeg from "jpeg-js";
import { describe, expect, it } from "vitest";
import { decodePng, encodePng, removePath } from "../src/node.js";

/** A red disc on white, anti-aliased by 4 × 4 supersampling. */
function logo(width = 120, height = 90) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let cover = 0;
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 4; i++)
          if ((x + (i + 0.5) / 4 - 60) ** 2 + (y + (j + 0.5) / 4 - 45) ** 2 <= 900) cover++;
      const a = cover / 16;
      const k = (y * width + x) * 4;
      data[k] = 250 * a + 255 * (1 - a);
      data[k + 1] = 53 * a + 255 * (1 - a);
      data[k + 2] = 73 * a + 255 * (1 - a);
      data[k + 3] = 255;
    }
  }
  return { width, height, data };
}

const dir = mkdtempSync(join(tmpdir(), "background-remover-"));

describe("removePath", () => {
  it("writes a transparent PNG next to a PNG input", async () => {
    const input = join(dir, "logo.png");
    writeFileSync(input, encodePng(logo()));
    const done = await removePath(input);
    expect(done.result.status).toBe("removed");
    expect(done.written).toBe(join(dir, "logo_transparent.png"));
    const out = decodePng(readFileSync(done.written!));
    expect(out.data[3]).toBe(0); // corner: background
    expect(out.data[(45 * 120 + 60) * 4 + 3]).toBe(255); // centre: subject
  });

  it("reads JPEG and writes into --out", async () => {
    const input = join(dir, "logo.jpg");
    const img = logo();
    writeFileSync(
      input,
      jpeg.encode({ width: img.width, height: img.height, data: Buffer.from(img.data) }, 90).data,
    );
    const done = await removePath(input, { outDir: join(dir, "out") });
    expect(done.result.status).toBe("removed");
    expect(done.written).toBe(join(dir, "out", "logo_transparent.png"));
  });

  it("writes nothing on a dry run", async () => {
    const input = join(dir, "dry.png");
    writeFileSync(input, encodePng(logo()));
    const done = await removePath(input, { dryRun: true });
    expect(done.result.status).toBe("removed");
    expect(done.written).toBeUndefined();
  });

  it("reports an image that is already transparent", async () => {
    const img = logo();
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = i % 8 === 3 ? 0 : 255;
    const input = join(dir, "clear.png");
    writeFileSync(input, encodePng(img));
    const done = await removePath(input);
    expect(done.result).toEqual({ status: "not_removed", reason: "ALREADY_TRANSPARENT" });
  });

  it("names the file when it cannot be read", async () => {
    await expect(removePath(join(dir, "missing.png"))).rejects.toThrow("missing.png");
    const bad = join(dir, "bad.gif");
    writeFileSync(bad, "GIF89a");
    await expect(removePath(bad)).rejects.toThrow("bad.gif");
  });
});
