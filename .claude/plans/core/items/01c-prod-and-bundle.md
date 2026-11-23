# 01c · Harness: production build and bundle report

## Problem
- The dev build skews every React number: jsxDEV owner stacks are 2,577 ms of self time
  while typing, and StrictMode renders twice (baseline.md → Runtime GAPs).
- Bundle items need a repeatable size report, but Read of `dist/` is denied.
- Scrolling and memory have no items because the **dev** numbers were healthy, which
  still needs confirming on production.

## Change
**`--prod` for every scenario and for `ab`**
- `vite build --outDir <tmp>`, then `vite preview`, with `scripts/dev/tauri-mock.js`
  injected through `addInitScript`, the way `scripts/dev/surfaces.mjs:68` does.
- In `scripts/dev/perf/prod.mjs`, ≤150 lines.

**`perf.mjs bundle [--find <string>]`**
- Builds into a temp directory.
- Prints the eager set (entry, `modulepreload` and CSS from index.html) raw/gz total, the
  eager file names, the top 15 chunks raw/gz, and total asset bytes.
- `--find` lists the chunks containing a string, marked eager or lazy.
- `ab bundle` fails on any growth: sizes are deterministic.
- In `scripts/dev/perf/bundle.mjs`, ≤150 lines.

## Contract
- `node scripts/dev/perf.mjs all --prod --throttle 4 --json .claude/plans/core/baseline-prod.json`
  completes. Add "Production baseline" to baseline.md at 1x and 4x, scroll and heap
  included.
- Scrolling and memory:
  - If prod scroll p95 is ≤16.7 ms and heap growth over 20 cycles is ≤3 MB and
    levelling, PLAN.md's "no item" lines stand.
  - Otherwise, add an item to PLAN.md's "Not now", to be ranked in the next planning
    pass.
- `perf.mjs bundle`: eager gz is within ±1% of 1.35 MB, and `--find compromise` lists an
  eager chunk (it is eager today).
- `perf.mjs ab bundle --base HEAD` exits 0.
- No-regression: `npm run check` and `npm run build`. No `src/` change.

## Risks
None from the list. Native commands return null on the mock (run-app skill).

## Depends on
01b
