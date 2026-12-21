import { describe, expect, it } from "vitest";
import {
  classifyImage,
  readBorder,
  removeBackground,
  removeGraphicBackground,
} from "../src/index.js";
import {
  alphaAt,
  alphaError,
  disc,
  draw,
  INK,
  noise,
  rect,
  RED,
  ring,
  WHITE,
  BLUE,
} from "./draw.js";

describe("readBorder", () => {
  it("reads a plain background with no noise", () => {
    const { input } = draw(80, 60, { r: 237, g: 244, b: 243 }, [
      { shape: disc(40, 30, 15), color: INK },
    ]);
    const border = readBorder(input);
    expect(border.background).toEqual({ r: 237, g: 244, b: 243 });
    expect(border.match).toBe(1);
    expect(border.noise).toBe(0);
  });
});

describe("removeGraphicBackground", () => {
  it("cuts an anti-aliased disc out of white almost exactly", () => {
    const { input, truth } = draw(120, 100, WHITE, [{ shape: disc(60, 50, 32.3), color: RED }]);
    const result = removeGraphicBackground(input);
    expect(result.status).toBe("removed");
    if (result.status !== "removed") return;
    expect(alphaError(result.image, truth)).toBeLessThan(0.002);
    expect(result.background).toEqual(WHITE);
  });

  it("takes the background out of edge colours (no light fringe)", () => {
    const { input } = draw(120, 100, WHITE, [{ shape: disc(60, 50, 32.3), color: RED }]);
    const result = removeGraphicBackground(input);
    if (result.status !== "removed") throw new Error(result.status);
    for (let i = 0; i < result.image.data.length; i += 4) {
      const a = result.image.data[i + 3]!;
      if (a > 20) {
        // Every visible pixel keeps the subject's colour, not a mix with white.
        expect(Math.abs(result.image.data[i + 1]! - RED.g)).toBeLessThan(12);
      }
    }
  });

  it("gives back the input when the result is laid over the old background", () => {
    const { input } = draw(90, 70, WHITE, [
      { shape: disc(30, 35, 20), color: INK },
      { shape: rect(55, 15, 85, 55), color: BLUE },
    ]);
    const result = removeGraphicBackground(input);
    if (result.status !== "removed") throw new Error(result.status);
    let worst = 0;
    for (let i = 0; i < input.data.length; i += 4) {
      const a = result.image.data[i + 3]! / 255;
      for (let c = 0; c < 3; c++) {
        const back = result.image.data[i + c]! * a + 255 * (1 - a);
        worst = Math.max(worst, Math.abs(back - input.data[i + c]!));
      }
    }
    expect(worst).toBeLessThanOrEqual(3);
  });

  it("clears the inside of a ring by default and keeps it on request", () => {
    const { input } = draw(100, 100, WHITE, [{ shape: ring(50, 50, 40, 20), color: INK }]);
    const cleared = removeGraphicBackground(input);
    const kept = removeGraphicBackground(input, { clearEnclosed: false });
    if (cleared.status !== "removed" || kept.status !== "removed") throw new Error("not removed");
    expect(cleared.enclosedAreas).toBe(1);
    expect(alphaAt(cleared.image, 50, 50)).toBe(0);
    expect(alphaAt(kept.image, 50, 50)).toBe(255);
    expect(alphaAt(kept.image, 2, 2)).toBe(0);
  });

  it("keeps white that is part of the design when enclosed areas are kept", () => {
    const { input } = draw(100, 100, WHITE, [
      { shape: disc(50, 50, 40), color: RED },
      { shape: rect(35, 35, 65, 65), color: WHITE },
    ]);
    const result = removeGraphicBackground(input, { clearEnclosed: false });
    if (result.status !== "removed") throw new Error(result.status);
    expect(alphaAt(result.image, 50, 50)).toBe(255);
  });

  it("refuses an image without a plain background", () => {
    expect(removeGraphicBackground(noise(60, 60))).toEqual({
      status: "not_removed",
      reason: "NO_PLAIN_BACKGROUND",
    });
  });

  it("refuses an empty image", () => {
    const { input } = draw(60, 60, WHITE, []);
    expect(removeGraphicBackground(input)).toEqual({
      status: "not_removed",
      reason: "NOTHING_LEFT",
    });
  });

  it("refuses when there is almost no background", () => {
    // A plain border already covers more than 2 % of a small image, so this
    // only happens with a given background colour.
    const { input } = draw(60, 60, WHITE, [{ shape: rect(0, 0, 60, 59), color: INK }]);
    expect(removeGraphicBackground(input, { background: WHITE })).toEqual({
      status: "not_removed",
      reason: "NO_BACKGROUND",
    });
  });

  it("uses a given background colour", () => {
    const { input } = draw(60, 60, BLUE, [{ shape: disc(30, 30, 15), color: WHITE }]);
    const result = removeGraphicBackground(input, { background: BLUE });
    if (result.status !== "removed") throw new Error(result.status);
    expect(alphaAt(result.image, 30, 30)).toBe(255);
    expect(alphaAt(result.image, 3, 3)).toBe(0);
  });
});

describe("classifyImage", () => {
  it("sends a flat logo to the graphic engine", () => {
    const { input } = draw(100, 80, WHITE, [{ shape: disc(50, 40, 25), color: RED }]);
    const c = classifyImage(input);
    expect(c.kind).toBe("graphic");
    expect(c.alreadyTransparent).toBe(false);
    expect(c.background).toEqual(WHITE);
  });

  it("sends noise to the photo engine", () => {
    expect(classifyImage(noise(80, 80)).kind).toBe("photo");
  });

  it("notices an image that is already transparent", () => {
    const { truth } = draw(60, 60, WHITE, [{ shape: disc(30, 30, 15), color: RED }]);
    expect(classifyImage(truth).alreadyTransparent).toBe(true);
  });
});

describe("removeBackground", () => {
  it("uses the graphic engine for a logo and needs no model", async () => {
    const { input } = draw(100, 80, WHITE, [{ shape: disc(50, 40, 25), color: RED }]);
    const result = await removeBackground(input);
    expect(result.status).toBe("removed");
    if (result.status === "removed") expect(result.kind).toBe("graphic");
  });
});
