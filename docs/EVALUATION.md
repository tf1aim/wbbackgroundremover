# Evaluation results

Measured on 2026-12-21 with `pnpm eval` (see [eval/README.md](../eval/README.md) for the
test set and what each number means). Model: BiRefNet lite, fp32, 1024 × 1024,
ONNX Runtime for Node on the CPU of an Apple M2 Max (about 3.5 s per photo there;
about 1 s on the same machine's GPU in Chrome).

Columns: **alpha** = mean alpha error over the image, **edge** = mean alpha error in the
3 px band around edges, **halo** = colour difference against the answer on a contrasting
background in that band (0–255), **lost / kept** = subject pixels lost and background
pixels kept, in percent.

## Graphics (graphic engine)

| Case                 | Classified | Alpha                              | Edge  | Halo | Lost / kept     |
| -------------------- | ---------- | ---------------------------------- | ----- | ---- | --------------- |
| wingback-white       | graphic    | 0.01 %                             | 0.1 % | 0.1  | 0.68 % / 0.00 % |
| wingback-mint        | graphic    | 0.01 %                             | 0.1 % | 0.1  | 0.68 % / 0.00 % |
| wingback-black       | graphic    | 0.01 %                             | 0.1 % | 0.1  | 0.68 % / 0.00 % |
| wingback-jpeg90      | graphic    | 0.09 %                             | 0.9 % | 2.5  | 0.68 % / 0.01 % |
| wingback-jpeg60      | graphic    | 0.22 %                             | 2.2 % | 5.6  | 0.74 % / 0.07 % |
| wingback-small       | graphic    | 0.05 %                             | 0.1 % | 0.2  | 2.48 % / 0.01 % |
| wingback-large       | graphic    | 0.00 %                             | 0.1 % | 0.1  | 0.21 % / 0.00 % |
| wingback-cropped     | graphic    | 0.01 %                             | 0.1 % | 0.1  | 0.70 % / 0.00 % |
| counters-white       | graphic    | 0.00 %                             | 0.0 % | 0.0  | 0.09 % / 0.00 % |
| counters-jpeg70      | graphic    | 0.08 %                             | 1.0 % | 2.8  | 0.09 % / 0.02 % |
| badge-keep           | graphic    | 0.00 %                             | 0.1 % | 0.1  | 0.04 % / 0.00 % |
| hairlines            | graphic    | 0.01 %                             | 0.1 % | 0.1  | 2.18 % / 0.00 % |
| light-grey           | graphic    | 0.01 %                             | 0.2 % | 0.3  | 0.04 % / 0.00 % |
| gradient             | graphic    | 0.01 %                             | 0.2 % | 0.4  | 0.04 % / 0.00 % |
| shadow               | graphic    | 0.33 %                             | 2.0 % | 0.4  | 0.00 % / 0.00 % |
| screenshot           | graphic    | 0.01 %                             | 0.2 % | 0.4  | 0.01 % / 0.00 % |
| white-on-navy        | graphic    | 0.00 %                             | 0.0 % | 0.0  | 0.02 % / 0.00 % |
| white-on-navy-jpeg80 | graphic    | 0.01 %                             | 0.3 % | 0.9  | 0.02 % / 0.00 % |
| red-on-red           | graphic    | refused: `NOTHING_LEFT` (expected) |       |      |                 |

Every graphic case is classified `graphic`. `red-on-red` (the logo on its own red) is
refused on purpose.

## Photos (photo engine)

Cut-out photos from Wikimedia Commons laid over scenes from Unsplash (via picsum.photos).

| Case                                        | Classified | Alpha      | Edge      | Halo    | Lost / kept     |
| ------------------------------------------- | ---------- | ---------- | --------- | ------- | --------------- |
| 2012-tallinn-3                              | photo      | 0.25 %     | 2.4 %     | 2.6     | 0.18 % / 0.05 % |
| 3year-old-girl-ball-pit-01473               | photo      | 0.08 %     | 5.6 %     | 10.0    | 0.09 % / 0.03 % |
| amanita-muscaria                            | photo      | 0.15 %     | 6.8 %     | 9.9     | 0.38 % / 0.05 % |
| antique-cash-register                       | photo      | 0.35 %     | 4.2 %     | 3.9     | 0.10 % / 0.05 % |
| basshunter-20-april-2008-in-halmstad-trsp   | photo      | 1.92 %     | 8.9 %     | 17.1    | 2.63 % / 0.13 % |
| basshunter-gibson-guitar-studio-2009-trsp   | photo      | 0.31 %     | 8.7 %     | 8.2     | 0.41 % / 0.10 % |
| canon-powershot-sx500-is-front-cropped      | photo      | 0.13 %     | 8.3 %     | 11.6    | 0.23 % / 0.03 % |
| german-shepherd-transparent                 | photo      | 0.46 %     | 9.5 %     | 7.4     | 0.38 % / 0.26 % |
| green-pickup-truck                          | photo      | 0.34 %     | 6.0 %     | 10.0    | 0.14 % / 0.42 % |
| labradoodle-brown-transparent               | photo      | 0.34 %     | 5.7 %     | 10.4    | 0.90 % / 0.04 % |
| mainecoonsansfond                           | photo      | 0.79 %     | 5.4 %     | 7.9     | 2.29 % / 0.08 % |
| orange-and-white-tabby-kitten-no-background | photo      | 0.43 %     | 4.1 %     | 4.0     | 0.73 % / 0.15 % |
| turkish-van-cat-transparent                 | photo      | 0.35 %     | 1.4 %     | 2.4     | 1.05 % / 0.02 % |
| **Mean**                                    |            | **0.45 %** | **5.9 %** | **8.1** |                 |

Colour estimation at soft edges lowers the mean halo from 8.3 (colours kept) to 8.1.

The 13 real photos (people, pets, a street, a guitarist in a record shop) have no
answer and were judged by eye on the comparison page: the subject was found in every
one, hair and fur edges are clean, and nothing in the background was kept.

## Decisions made from these numbers

- No edge refinement on the model's mask: a guided filter was worse at every setting
  (DECISIONS.md, D-09).
- Two model tiers: the 512 × 512 model is clearly worse (edge error about twice as high)
  and is only used where the 1024 model cannot run (D-10).
- The graphic engine's JPEG handling (D-02): JPEG 60 halo from 8.8 to 5.6.
