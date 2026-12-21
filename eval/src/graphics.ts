/**
 * Graphic test cases with exact ground truth.
 *
 * Each case draws a subject as an SVG, renders it with resvg to a transparent,
 * anti-aliased PNG (the truth), and lays it over a background, optionally
 * through a JPEG round trip, to make the input. The only real logo is
 * Wingback's (fixtures/wingback.svg); everything else is drawn here.
 */
import { readFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import type { Rgb, RgbaImage } from "@wingbackcloud/background-remover";
import { decodePng, jpegRoundTrip, overColor } from "./codec.ts";

export interface Case {
  id: string;
  title: string;
  group: "graphic" | "photo" | "real";
  input: RgbaImage;
  /** Exact answer, when known. */
  truth?: RgbaImage;
  /** Background colour of the input, for the contrast check. */
  background: Rgb;
  /** Engine the case should be sent to by the classifier. */
  expectKind?: "graphic" | "photo";
  /** Options for the graphic engine. */
  clearEnclosed?: boolean;
  note?: string;
}

const WHITE: Rgb = { r: 255, g: 255, b: 255 };
const BLACK: Rgb = { r: 0, g: 0, b: 0 };
const MINT: Rgb = { r: 0xed, g: 0xf4, b: 0xf3 };
const RED: Rgb = { r: 0xfa, g: 0x35, b: 0x49 };
const NAVY: Rgb = { r: 0x1b, g: 0x2a, b: 0x4a };

function render(svg: string, width: number): RgbaImage {
  const png = new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    background: "rgba(0,0,0,0)",
  })
    .render()
    .asPng();
  return decodePng(png);
}

/** Pads the subject with transparent margin so the border is background. */
function pad(img: RgbaImage, margin: number): RgbaImage {
  const width = img.width + 2 * margin;
  const height = img.height + 2 * margin;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < img.height; y++) {
    data.set(
      img.data.subarray(y * img.width * 4, (y + 1) * img.width * 4),
      ((y + margin) * width + margin) * 4,
    );
  }
  return { width, height, data };
}

const svg = (viewBox: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`;

/** Rings, a figure eight and a bar: shapes with holes, like letters. */
const COUNTERS = svg(
  "0 0 400 120",
  `<g fill="#1d1d1f" fill-rule="evenodd">
     <path d="M60 10a50 50 0 1 0 0.1 0zM60 35a25 25 0 1 1-0.1 0z"/>
     <path d="M170 10a28 28 0 1 0 0.1 0zM170 26a12 12 0 1 1-0.1 0zM170 62a28 28 0 1 0 0.1 0zM170 78a12 12 0 1 1-0.1 0z"/>
     <rect x="230" y="10" width="30" height="100"/>
     <path d="M280 10h100v100h-100zM300 30v60h60v-60z"/>
   </g>`,
);

/** A red badge with a white star: the enclosed white is part of the design. */
const BADGE = svg(
  "0 0 200 200",
  `<circle cx="100" cy="100" r="90" fill="#d81f33"/>
   <polygon fill="#ffffff" points="100,30 120,80 175,80 130,112 147,165 100,133 53,165 70,112 25,80 80,80"/>`,
);

const HAIRLINES = svg(
  "0 0 300 150",
  `<g stroke="#222" fill="none">
     <path stroke-width="1" d="M10 140L290 10"/>
     <path stroke-width="0.6" d="M10 10L290 140"/>
     <circle stroke-width="1.5" cx="150" cy="75" r="50"/>
     <path stroke-width="2" d="M20 75h260"/>
   </g>`,
);

const LIGHT_GREY = svg(
  "0 0 300 120",
  `<g fill="#d9d9d9"><rect x="10" y="10" width="120" height="100" rx="18"/><circle cx="220" cy="60" r="50"/></g>
   <circle cx="220" cy="60" r="20" fill="#bdbdbd"/>`,
);

const GRADIENT = svg(
  "0 0 200 200",
  `<defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#1e5bd8"/><stop offset="1" stop-color="#9fd0ff"/></linearGradient></defs>
   <circle cx="100" cy="100" r="85" fill="url(#g)"/>`,
);

const SHADOW = svg(
  "0 0 300 200",
  `<defs><filter id="s" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="8"/></filter></defs>
   <rect x="60" y="56" width="180" height="110" rx="12" fill="#000" opacity="0.35" filter="url(#s)"/>
   <rect x="50" y="40" width="200" height="110" rx="12" fill="#2b6cb0"/>
   <rect x="70" y="60" width="90" height="14" rx="4" fill="#fff"/>`,
);

const SCREENSHOT = svg(
  "0 0 480 300",
  `<rect x="20" y="20" width="440" height="260" rx="10" fill="#ffffff" stroke="#d0d7de"/>
   <rect x="20" y="20" width="440" height="44" rx="10" fill="#f6f8fa"/>
   <circle cx="44" cy="42" r="6" fill="#ff5f57"/><circle cx="64" cy="42" r="6" fill="#febc2e"/><circle cx="84" cy="42" r="6" fill="#28c840"/>
   <g fill="#57606a"><rect x="44" y="90" width="220" height="12" rx="3"/><rect x="44" y="114" width="300" height="10" rx="3"/><rect x="44" y="134" width="260" height="10" rx="3"/></g>
   <rect x="44" y="170" width="120" height="36" rx="6" fill="#1f883d"/>
   <rect x="300" y="160" width="130" height="90" rx="6" fill="#ddf4ff"/>`,
);

const WHITE_MARK = svg(
  "0 0 300 120",
  `<g fill="#ffffff"><path d="M20 100L60 20L100 100z"/><rect x="120" y="20" width="160" height="22" rx="11"/><rect x="120" y="60" width="110" height="22" rx="11"/></g>`,
);

export function graphicCases(fixtures: string): Case[] {
  const wingback = readFileSync(`${fixtures}/wingback.svg`, "utf8");
  const logo = (width: number, margin: number) => pad(render(wingback, width), margin);
  const make = (
    id: string,
    title: string,
    truth: RgbaImage,
    background: Rgb,
    extra: Partial<Case> & { jpeg?: number } = {},
  ): Case => {
    let input = overColor(truth, background);
    if (extra.jpeg) input = jpegRoundTrip(input, extra.jpeg);
    return {
      id,
      title,
      group: "graphic",
      input,
      truth,
      background,
      expectKind: "graphic",
      ...extra,
    };
  };

  const cropped = (() => {
    // The logo running off the right edge: only three sides are background.
    const full = logo(1200, 60);
    const width = 1000;
    const data = new Uint8ClampedArray(width * full.height * 4);
    for (let y = 0; y < full.height; y++)
      data.set(
        full.data.subarray(y * full.width * 4, y * full.width * 4 + width * 4),
        y * width * 4,
      );
    return { width, height: full.height, data };
  })();

  return [
    make("wingback-white", "Wingback logo on white", logo(1200, 60), WHITE),
    make("wingback-mint", "Wingback logo on mint", logo(1200, 60), MINT),
    make("wingback-black", "Wingback logo on black", logo(1200, 60), BLACK),
    make("wingback-jpeg90", "Wingback logo on white, JPEG 90", logo(1200, 60), WHITE, { jpeg: 90 }),
    make("wingback-jpeg60", "Wingback logo on white, JPEG 60", logo(1200, 60), WHITE, { jpeg: 60 }),
    make("wingback-small", "Wingback logo on white, 240 px", logo(240, 12), WHITE),
    make("wingback-large", "Wingback logo on white, 3200 px", logo(3200, 160), WHITE),
    make("wingback-cropped", "Wingback logo running off the edge", cropped, WHITE),
    make("counters-white", "Shapes with holes on white", pad(render(COUNTERS, 1200), 50), WHITE),
    make(
      "counters-jpeg70",
      "Shapes with holes on white, JPEG 70",
      pad(render(COUNTERS, 1200), 50),
      WHITE,
      { jpeg: 70 },
    ),
    make("badge-keep", "Badge with white star, enclosed kept", pad(render(BADGE, 600), 40), WHITE, {
      clearEnclosed: false,
      note: "Run with clearEnclosed off: the white star belongs to the badge.",
    }),
    make("hairlines", "Hairlines on white", pad(render(HAIRLINES, 900), 30), WHITE),
    make(
      "light-grey",
      "Light grey on white (low contrast)",
      pad(render(LIGHT_GREY, 900), 40),
      WHITE,
    ),
    make("gradient", "Gradient that fades towards white", pad(render(GRADIENT, 600), 40), WHITE),
    make("shadow", "Card with a soft shadow on white", pad(render(SHADOW, 900), 20), WHITE, {
      clearEnclosed: false,
      note: "Run with clearEnclosed off: the white bar is part of the card.",
    }),
    make("screenshot", "Screenshot on light grey", pad(render(SCREENSHOT, 960), 30), {
      r: 0xee,
      g: 0xf0,
      b: 0xf3,
    }),
    make("white-on-navy", "White mark on navy", pad(render(WHITE_MARK, 900), 40), NAVY),
    make(
      "white-on-navy-jpeg80",
      "White mark on navy, JPEG 80",
      pad(render(WHITE_MARK, 900), 40),
      NAVY,
      { jpeg: 80 },
    ),
    make("red-on-red", "Wingback logo on its own red", logo(1200, 60), RED, {
      expectKind: undefined,
      note: "Unremovable on purpose: subject and background are the same colour.",
    }),
  ];
}
