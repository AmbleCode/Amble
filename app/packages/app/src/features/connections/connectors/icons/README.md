# Connected-app logos

Logos that identify apps on the Connections page (ADR-0161, amendment 2026-11-28). The page
draws its own mark for a few services (`components/icons/service-brand-marks.tsx`), then a
logo from this folder, then the app's initial.

## Rules

- **Sources.** MIT or Apache-2.0 sets, with the licence of the exact files checked. Simple
  Icons (CC0-1.0) only where none of those carries the app. `manifest.json` records every
  source, pin and licence file; the sets that were refused are in
  [the research record](../../../../../../../../docs/research/connector-icons-20261128.md).
  Read the set's README and disclaimer too: a repository licence does not settle a file whose
  origin the set attributes elsewhere.
- **Trademarks.** A file licence grants no trademark right. A logo only identifies the app
  named beside it. Shapes and colours stay as upstream drew them; single-colour artwork takes
  the text colour, or the brand colour its set records.
- **Right brand.** A name match is not proof. Compare a new logo with the vendor's own site
  before adding it. An app with no confirmed logo shows its initial and is listed under
  `withoutIcon` when a candidate was refused.
- **Static vector only.** No script, external reference, raster, stylesheet or filter.

## Files

| File                | Role                                                                        |
| ------------------- | --------------------------------------------------------------------------- |
| `art/<source>/`     | Upstream files, byte for byte. Sim's are converted from JSX and marked so.  |
| `manifest.json`     | Source, upstream path, SHA-256, paint and tile colour per file; app to file |
| `build-art.mjs`     | Checks the files and writes `art.gen.ts`; `--check` fails on any drift      |
| `app-mark.tsx`      | The tile: page mark, bundled logo or initial                                |
| `art-image.tsx`     | Phones: `react-native-svg`                                                  |
| `art-image.web.tsx` | Web and desktop: the file as an image, so ids cannot collide                |

## Adding or replacing a logo

1. Put the upstream file in `art/<source>/` and add its row and app to `manifest.json`. A file
   you convert or change says so in a comment at its top and in the row's `modified` field.
   Set `paint` to `inherit` when it uses `currentColor` or has no fill at all, and `plate`
   to `light` or `dark` when it disappears on one colour scheme.
2. Add a new source's licence text under `legal/licenses/` and name the source with its licence
   in `legal/third-party-notices.txt`. `icons.test.ts` reads both: every source must record its
   licence, pin and licence file, and the published notices must name it.
3. Run `node packages/app/src/features/connections/connectors/icons/build-art.mjs` from `app/`
   and `icons.test.ts`.
