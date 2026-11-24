# 01d · Harness: first-use scenarios

## Problem
Making a module lazy (items 06, 09, 14) moves its cost to its first use, and no scenario
measures first use. A noisy scenario would also block the items it gates. Round-3 review
noted that only 2 of the 9 planned scenarios had a null test.

## Change
Add these to `scripts/dev/perf/firstuse.mjs` (≤300 lines). Each runs at `--after 0`
(immediately at reveal) and `--after 3000`, and declares one or two primaries:
- `firstuse-pos` and `firstuse-synonym`: open the Workbench tile on a sentence, until the
  result renders.
- `firstuse-citation`: a seeded doc with one citation and a one-entry library, until
  formatted.
- `firstuse-first-reference`: an empty library, open the references panel, add one
  reference, until formatted.
- `firstuse-mapexport`: a seeded map, run export, until the SVG string exists (JS side
  only; the native save is null on the mock).
- `firstuse-canvas` and `firstuse-timeline`: create one and open it.
- `project --restore-tab canvas|timeline`: time to reveal.
- `typing-after-reveal`: 20 keys starting 500 ms after reveal.

Every sample runs in a fresh browser context, since first use must be cold. A warm-up
sample runs first in its **own** context, which is then discarded. It warms the server
and disk cache only.

Scenarios are grouped into families of at most 8 primaries. Each family is one `ab` call,
with its own Holm correction and a time budget of 25 minutes or less:
- **text**: pos, synonym, typing-after-reveal
- **references**: citation, first-reference
- **panes**: canvas, timeline, restore-canvas, restore-timeline
- **map**: mapexport

Items 06, 09, 12 and 14 name their family.

## Contract
- **Null:** each family, at both `--after` values, with
  `perf.mjs ab <family> --after 0,3000 --base HEAD --prod --throttle 4`, exits 0 under
  01b's rerun protocol and never exits 3 (underpowered). Each call finishes within the
  25-minute budget.
- **Validity:** each scenario actually waits for the feature it measures.
  - Run it with that feature's lazy chunk delayed on the head side:
    `perf.mjs ab <scenario> --base HEAD --prod --slow-chunk <its chunk pattern>:<2× its MDS>`.
  - The patterns are compromise, citeproc, react-dom/server, canvas and timeline. On
    main, where a chunk is still eager, delay the module that holds it, found with
    `perf.mjs bundle --find`.
  - The call must exit 1. A scenario that stays green is measuring the wrong signal and
    must be fixed.
- If a scenario is underpowered, fix its noise first: more warm-up, a fixed seed, waiting
  on the right DOM signal. Never widen the threshold.
- On main, record each primary's median and its minimum detectable slowdown in
  baseline.md under "First-use baseline".
- No-regression: `npm run check` and `npm run build`. No `src/` change.

## Risks
None from the list. Mock only.

## Depends on
01c
