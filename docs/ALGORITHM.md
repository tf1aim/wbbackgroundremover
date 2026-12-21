# How the background remover works

This document describes what the code does, step by step, with the numbers it
uses and the reason for each. The decisions behind it are in
[DECISIONS.md](DECISIONS.md), the measurements in [EVALUATION.md](EVALUATION.md),
and how it was built in [DEVELOPMENT.md](DEVELOPMENT.md).

All images are straight (not premultiplied) RGBA, 8 bits per channel
(`RgbaImage` in `src/types.ts`). Colour distances are Euclidean in RGB, 0 to
about 441.

## 1. Choosing the engine (`classify.ts`, `border.ts`)

`classifyImage(img)` answers two questions: is this a graphic on a plain
background, and is it already transparent?

1. **Already transparent:** more than 0.5 % of the pixels have alpha below 250. The browser tool and the CLI stop here and say so; the library still
   processes such an image as if it were laid over white.
2. **The border** (`readBorder`): every pixel in a ring 2 px wide around the
   edge, ignoring transparent ones. The background colour is the per-channel
   **median** of the ring (the median, not the mean, so a logo that touches
   the edge does not shift it). `match` is the share of ring pixels within
   **28** of that colour. `noise` is the 98th percentile of the matching
   pixels' distances: how far a background pixel strays from the background
   colour.
3. **Flatness:** subject pixels (those clearly away from the background colour)
   are quantised to 4 bits per channel (4,096 bins), sampled to at most
   200,000 pixels. Flatness is the share of them that falls into the 16
   largest bins. A logo or screenshot is a handful of flat colours (93 % for
   the JPEG Wingback logo); a photo's shading spreads over hundreds of bins
   (37–78 % for the test photos).
4. **Decision:** `graphic` when the border matches at least **90 %** and
   flatness is at least **60 %**; otherwise `photo`.

A product photo on a white studio background passes the border test but
fails the flatness test, which is deliberate: the model handles near-white
product edges and soft shadows better than a colour cut-off.

`removeBackground` follows the classification, and also falls back: if the
graphic engine was chosen automatically, refuses, and a model is available,
the photo engine runs.

## 2. The graphic engine (`graphic.ts`)

The graphic engine removes **one plain background colour B** and treats each
remaining pixel C as a mix of a subject colour F and the background:

```
C = α·F + (1 − α)·B
```

The task is to find α and F for every pixel near the background, so that the
result laid back over B gives the original image, and laid over anything else
shows no trace of B.

### 2.1 Thresholds from the noise

```
low  = clamp(noise × 1.5 + 3, 3, 45)     a pixel this close to B is background
high = max(2 × low, low + 6)             a pixel this far from B is certainly subject
```

A clean PNG has noise 0, so low = 3 and high = 9: a header bar only 13 levels
lighter than its page still counts as subject. A JPEG's noise widens both.

**Noise next to the subject.** A JPEG's flat border is often perfectly clean
(noise 0) while the background a few pixels from an edge rings. So after a
first pass the engine measures `edgeNoise`: the 95th percentile of the
background pixels 3 to 6 px (chessboard distance) from the subject. If it is
more than 1.5 above the border noise, the whole removal runs again with
`edgeNoise`. An image whose noise (either one) is at least **2.5** counts as
**noisy** for the steps marked below.

### 2.2 Which background is removed

1. Every pixel with distance below `high` is "not certainly subject". These
   pixels are grouped into **4-connected components**. 4-connectivity is
   deliberate: with 8-connectivity the background could leak into the inside
   of a letter through a single diagonal gap in an anti-aliased stroke.
2. Components that touch the image border are the **outer background** and
   are always removed.
3. Other components that contain at least **4** pixels within `low` of B are
   **enclosed areas** (the inside of an "o", or a white star on a red badge).
   They are counted (`enclosedAreas`) and removed only when
   `clearEnclosed` is true, the default. Components without such pixels are
   colour transitions inside the subject and are kept.
4. **Specks:** components of certain-subject pixels of at most
   max(16, min(400, 0.02 % of the image)) pixels whose largest distance from B
   is at most max(2 × high, 24) are JPEG blocks in a flat background; they are
   removed too.
5. **Soft shadows** (`growShadows`): from the removed area, the removal grows
   into neighbouring pixels that are a **darkening of B** (every channel at or
   below B, by the same factor within 0.05 + tolerance) **and** differ from the
   pixel they are reached from by at most max(4, noise + 2) per channel. A
   blurred shadow changes by one or two levels per pixel and is grown into; a
   drawn edge, even a thin light-grey border, changes faster and stops the
   growth. Nothing is grown on a dark background (sum of RGB below 180).

### 2.3 Alpha for every edge pixel

The pixels processed are the removed area plus the **edge band**: subject
pixels within **2 px** of it. The band matters because an anti-aliased edge
pixel can be far from B (a 70 % red pixel) and still contain background.

- Removed pixels within `low` of B (and specks) get α = 0.
- **Shadow pixels** get α from the colour alone: the smallest α for which
  `F = B + (C − B)/α` stays inside 0–255 on every channel
  (`minimalAlpha`). For a shadow on white this is exactly its darkness, and F
  becomes black.
- **Every other pixel** looks for the subject colour F it is a mix of.
  Candidates are the nearest **interior** pixel (a certain-subject pixel more
  than 2 px from the removed area, found by a breadth-first search up to
  6 px) and every certain-subject pixel in the **5 × 5 neighbourhood**. For
  each candidate F the pixel's α is the projection of C − B on F − B,
  clamped to 0–1, and the **residual** is how far C is from
  B + α(F − B). Among the candidates whose residual is at most
  max(8, 2 × low), the one **furthest from B** wins. α is then at least
  `minimalAlpha`.

  Why the furthest: an anti-aliased red edge pixel fits both a slightly
  lighter red neighbour and the full red interior; only the full red gives
  the right α. Why the residual test: a grey border next to a white card
  would otherwise be projected onto the white card's colour and become 90 %
  transparent; with the test, the border's own grey neighbours win and it
  stays opaque.

- **Noise floor:** α is reduced by `low / |F − B|` (at most 0.5) and
  rescaled, so a pixel `low` away from B becomes fully transparent. This
  removes the faint smudge JPEG ringing would otherwise leave.
- **Noisy images only:**
  - only pixels at least `strong` from B count as candidate subject colours,
    where `strong` = max(2 × high, half the 90th percentile of the subject's
    distances). This is relative to the image's own contrast, so a light-grey
    logo keeps working, while JPEG ringing never becomes a "subject colour";
  - a pixel no candidate explains, in the removed area or closer to B than
    `strong`, is background (α = 0);
  - after all α values are known, partly transparent pixels get the **median
    of their 3 × 3 neighbourhood** (untouched subject pixels count with their
    own alpha). This keeps the edge where it is and removes the nibbled look
    each pixel's own noise gives it.
- The input's own alpha is respected (α is multiplied by it).

### 2.4 Colour of every edge pixel

A pixel with α = 1 keeps its colour. For 0 < α < 1:

- the **unmixed** colour is `U = B + (C − B)/α`, clamped to 0–255;
- if the pixel was matched to a subject pixel F, its colour is a blend
  `F·(1 − w) + U·w` with `w = α²`, because dividing by a small α amplifies the
  pixel's noise into a random colour. In a noisy image w = 0: the alpha was
  smoothed and no longer belongs to the pixel's own colour, so the matched
  colour is used outright;
- otherwise (shadows, thin lines with no match) it is U.

Pixels with α below 1/255 become fully transparent with colour B.

### 2.5 Refusals

- `NO_PLAIN_BACKGROUND`: less than 75 % of the border matches (and no
  background colour was given).
- `NO_BACKGROUND`: less than 2 % of the image was removed.
- `NOTHING_LEFT`: less than 0.05 % of the image is left. The Wingback logo on
  its own red is refused this way, on purpose.

## 3. The photo engine (`photo.ts`)

The photo engine runs any model that implements `MaskModel` (an input size, a
normalisation, and `run(tensor) → values`). The package ships no model.

1. **Input.** Transparent input pixels are laid over white. The image is
   resized to the model's square input (1024 × 1024 for BiRefNet) with a
   triangle filter whose support widens when shrinking, so every source pixel
   counts and there is no aliasing (`ops.ts`). The aspect ratio is squashed,
   as in the model's own preprocessing. Values are normalised with ImageNet's
   mean (0.485, 0.456, 0.406) and standard deviation (0.229, 0.224, 0.225).
2. **The mask.** The model returns logits; a sigmoid turns them into 0–1. The
   mask is resized to the full image with the same filter. Values below 0.02
   become 0 and above 0.98 become 1 (model noise, not transparency); the
   input's own alpha is multiplied in. If almost nothing is left (total
   coverage below 0.05 % of the image) the result is `NOTHING_LEFT`.
3. **No further edge refinement.** A fast guided filter was built and measured;
   it made every setting worse and was removed (D-09).
4. **Colours at soft edges** (`estimateColors`): blur fusion (Forte and
   Pitié, 2021). At a working size of at most 2048 px on the long side, a
   first pass with a box blur of radius 90 estimates the foreground and
   background colours around each pixel; a second pass with radius 6 refines
   them; the second pass's final step, which needs the sharp image and alpha,
   runs at full size:

   ```
   F = F̄ + α·(C − α·F̄ − (1 − α)·B̄)
   ```

   where F̄ and B̄ are the blurred foreground and background estimates. A
   strand of hair against a green wall thus gets the hair's colour, not a
   green-tinted one. `colors: "keep"` skips this.

All operations are linear in the number of pixels; box blurs are sliding
sums, so their cost does not depend on the radius.

## 4. In the browser (`browser.ts`)

- `decodeImage` uses `createImageBitmap` with `premultiplyAlpha: "none"` and
  `colorSpaceConversion: "none"`, then a canvas (an `OffscreenCanvas` where
  available, so it works in a Web Worker). Images above **50 megapixels** are
  refused.
- `encodePng` puts the pixels on a canvas and exports a PNG.
- `createOnnxModel(ort, bytes, options)` takes ONNX Runtime Web as an argument
  (the core imports nothing) and tries each execution provider on its own,
  WebGPU first, so a failing GPU falls back instead of failing the tool.
- `fetchModel(urls, { onProgress })` downloads one file or several parts in
  parallel, reports progress over all of them, joins them in order, and keeps
  the joined file in Cache Storage under the first URL. A full disk or a
  missing Cache API never breaks the tool; the model is then just downloaded
  again next time.

## 5. Known limits

- A subject the same colour as its background is refused (graphic) or cut
  poorly (photo).
- See-through objects (glass) and very fine hair against a busy background
  are the model's weak cases.
- The graphic engine cannot tell a hole from white that belongs to the
  design; the switch is `clearEnclosed`.
- A JPEG of quality 60 or lower still shows slight unevenness on edges at 4×
  zoom; at 1× it is clean.
- The 512 × 512 model used on browsers without WebGPU has about twice the edge
  error of the 1024 model.
