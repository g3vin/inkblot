# 02 · Make `npm run check` pass on main again

## Problem
On clean `main`, `npm run check` exits 1 at `lint:unused` after 19.6 s. lint:dupes,
typecheck and **all tests never run under it** (baseline.md → Build and checks). Every agent
sees a failure it didn't cause, and a regression anywhere downstream of lint goes unseen.
knip reports 7 unused exports:
- `src/lib/diagnostics/index.ts:20` addCrumb, `:46` saveCrashReport
- `src/lib/diagnostics/snapshot.ts:21` SCHEMA
- `src/lib/entityLinks.js:19` TAG_SELECTOR
- `src/lib/markVisibility.ts:16` MARK_VISIBILITY_KEY, `:59` useMarkVisibility
- `src/lib/nameContext.ts:51` startsSentence

## Change
For each export, `rg -n "<name>" src tests scripts`:
- Used inside its own module only: drop the `export` keyword.
- Unused anywhere: delete the code. This is likely for `useMarkVisibility`; confirm no dynamic
  `import()` or string lookup uses it.
- Used by a test suite only: keep it, and add the export to knip's ignore list in the knip
  config with a `--` reason comment.
Do not change behaviour. Commit as `refactor:` or `chore:`.

## Contract
- `npm run lint:unused` exits 0.
- `npm run check` exits 0 end to end. Record the full-chain wall time in `progress.json`;
  the projection is about 77.5 s.
- No-regression: `npm test` reports the same assertion count as the baseline (3013) or more.
  `npm run build` passes. `node scripts/dev/perf.mjs bundle` (item 01c, if done) shows eager
  gz not larger.

## Risks
"Mount it or it's untested". If `useMarkVisibility` is deleted, confirm no component
needed it (`rg`). Diagnostics exports may be meant for future crash reporting; the same
`rg` covers that.

## Depends on
—
