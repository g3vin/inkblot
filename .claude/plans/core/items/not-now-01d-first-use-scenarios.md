# 01d · Harness: first-use scenarios

## Problem
Making a module lazy (items 06, 09, 12, 14) moves its cost to the first time it is used,
and no scenario measures first use. Without one, a lazy-load item could make the first
open of a tile, a citation or a canvas slower and still pass.

## Change
Add these to `scripts/dev/perf/firstuse.mjs` (≤300 lines). Each is measured at
`--after 0` (immediately at reveal) and `--after 3000`:
- `firstuse-pos` and `firstuse-synonym`: open the Workbench tile on a sentence, until the
  result renders.
- `firstuse-citation`: open a seeded doc with one citation and a one-entry library, until
  the citation is formatted.
- `firstuse-first-reference`: in a project with an empty library, open the references
  panel and add one reference, until it is formatted.
- `firstuse-mapexport`: open a seeded map, run export, until the SVG string is produced
  (JS side; the native save returns null on the mock).
- `firstuse-canvas` and `firstuse-timeline`: create one and open it.
- `project --restore-tab canvas|timeline`: time to reveal when the restored tab is a
  canvas or a timeline.
- `typing-after-reveal`: 20 keys starting 500 ms after reveal.

Each has one or two primary metrics for item 01b's gate.

## Contract
- On main, every new scenario completes under both `--after` values, at 1x and 4x, and
  with `--prod`. Record the numbers in baseline.md under "First-use baseline".
- `perf.mjs ab firstuse-citation --base HEAD --prod` exits 0 (null test), and the same for
  `typing-after-reveal`.
- No-regression: `npm run check` and `npm run build`. No `src/` change.

## Risks
None from the list. Mock only.

## Depends on
01c
