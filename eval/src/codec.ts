/** Decoding, encoding and compositing helpers for the evaluation. */
import { readFileSync } from "node:fs";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import type { Rgb, RgbaImage } from "@wingbackcloud/background-remover";

export function decodePng(buf: Buffer): RgbaImage {
  const png = PNG.sync.read(buf);
  return { width: png.width, height: png.height, data: new Uint8ClampedArray(png.data) };
}

export function encodePng(img: RgbaImage): Buffer {
  const png = new PNG({ width: img.width, height: img.height });
  png.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength);
  return PNG.sync.write(png);
}

export function decodeJpeg(buf: Buffer): RgbaImage {
  const raw = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 2048 });
  return { width: raw.width, height: raw.height, data: new Uint8ClampedArray(raw.data) };
}

export function decodeFile(path: string): RgbaImage {
  const buf = readFileSync(path);
  return buf[0] === 0x89 ? decodePng(buf) : decodeJpeg(buf);
}

/** JPEG round trip at `quality`, the way a logo pasted into an email arrives. */
export function jpegRoundTrip(img: RgbaImage, quality: number): RgbaImage {
  const enc = jpeg.encode(
    { width: img.width, height: img.height, data: Buffer.from(img.data) },
    quality,
  );
  return decodeJpeg(enc.data);
}

/** Lays `fg` (straight alpha) over a solid colour, in sRGB like a browser. */
export function overColor(fg: RgbaImage, c: Rgb): RgbaImage {
  const out = new Uint8ClampedArray(fg.data.length);
  for (let i = 0; i < out.length; i += 4) {
    const a = fg.data[i + 3]! / 255;
    out[i] = fg.data[i]! * a + c.r * (1 - a);
    out[i + 1] = fg.data[i + 1]! * a + c.g * (1 - a);
    out[i + 2] = fg.data[i + 2]! * a + c.b * (1 - a);
    out[i + 3] = 255;
  }
  return { width: fg.width, height: fg.height, data: out };
}

/** Lays `fg` over `bg` (same size, opaque). */
export function overImage(fg: RgbaImage, bg: RgbaImage): RgbaImage {
  const out = new Uint8ClampedArray(fg.data.length);
  for (let i = 0; i < out.length; i += 4) {
    const a = fg.data[i + 3]! / 255;
    for (let c = 0; c < 3; c++) out[i + c] = fg.data[i + c]! * a + bg.data[i + c]! * (1 - a);
    out[i + 3] = 255;
  }
  return { width: fg.width, height: fg.height, data: out };
}

/** Nearest-neighbour-free box downscale/cover-crop of `src` to exactly `w × h`. */
export function coverResize(src: RgbaImage, w: number, h: number): RgbaImage {
  const scale = Math.max(w / src.width, h / src.height);
  const sw = w / scale;
  const sh = h / scale;
  const ox = (src.width - sw) / 2;
  const oy = (src.height - sh) / 2;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Average the source pixels this output pixel covers (at most 4×4 samples).
      const x0 = ox + x / scale;
      const y0 = oy + y / scale;
      const step = 1 / scale;
      const n = Math.max(1, Math.min(4, Math.ceil(step)));
      const acc = [0, 0, 0];
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const sx = Math.min(src.width - 1, Math.floor(x0 + ((i + 0.5) * step) / n));
          const sy = Math.min(src.height - 1, Math.floor(y0 + ((j + 0.5) * step) / n));
          const k = (sy * src.width + sx) * 4;
          acc[0]! += src.data[k]!;
          acc[1]! += src.data[k + 1]!;
          acc[2]! += src.data[k + 2]!;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = acc[0]! / (n * n);
      out[o + 1] = acc[1]! / (n * n);
      out[o + 2] = acc[2]! / (n * n);
      out[o + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

/** Scales an image down so its long edge is at most `max` (for the comparison page). */
export function thumbnail(img: RgbaImage, max: number): RgbaImage {
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  if (scale === 1) return img;
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x / scale);
      const y0 = Math.floor(y / scale);
      const x1 = Math.min(img.width, Math.floor((x + 1) / scale));
      const y1 = Math.min(img.height, Math.floor((y + 1) / scale));
      let r = 0,
        g = 0,
        b = 0,
        a = 0,
        n = 0;
      for (let yy = y0; yy < Math.max(y1, y0 + 1); yy++) {
        for (let xx = x0; xx < Math.max(x1, x0 + 1); xx++) {
          const k = (yy * img.width + xx) * 4;
          const al = img.data[k + 3]!;
          r += img.data[k]! * al;
          g += img.data[k + 1]! * al;
          b += img.data[k + 2]! * al;
          a += al;
          n++;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = a ? r / a : 0;
      out[o + 1] = a ? g / a : 0;
      out[o + 2] = a ? b / a : 0;
      out[o + 3] = a / n;
    }
  }
  return { width: w, height: h, data: out };
}
