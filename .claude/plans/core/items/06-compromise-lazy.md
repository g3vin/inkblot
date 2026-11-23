# 06 · Load compromise after reveal, as ARCHITECTURE.md says it does

## Problem
compromise is **eager**: a 147 KB gz chunk that the bundle misnames `three-*.js`, and about
170 ms of self time evaluating at startup at 4x (baseline.md → Bundle; Runtime hot spot 3).
- ARCHITECTURE.md says it is "loaded on first need", and `src/lib/nameContext.ts:29`
  imports it lazily.
- That is defeated by static imports in `src/components/tiles/POSTile.jsx:8` and
  `SynonymTile.jsx:15`, reached through `Workbench.jsx:9-10` → `RightSidebar.jsx:27` →
  `EditorLayout.jsx:31` → `Editor.jsx:14`.

## Change
- `src/lib/loadCompromise.js` holds a cached `import('compromise')` promise. POSTile,
  SynonymTile and nameContext.ts use it, so there is one chunk and one instance.
- **Start the import as soon as the reveal gate reports revealed.** Not at idle: the
  `--after 0` case can't wait for idle. The fetch is local (`inkblot://`), so only the
  evaluation costs anything.
- If the Workbench tiles are mounted at reveal, start the import when the project opens,
  so it runs in parallel with project load.
- Before the promise resolves, a tile renders what it renders today for "no result yet".
  Reuse that branch; there is no new visual state.

## Contract
- Bundle: `perf.mjs bundle --find compromise` shows no eager chunk, and eager gz falls by at
  least 140 KB.
- Startup: `perf.mjs ab load --prod --base main --throttle 4` shows the primaries better or
  not significantly worse, and `ab project` likewise.
- First use: `perf.mjs ab firstuse-pos --prod --base main --throttle 4` and
  `firstuse-synonym` show **no significant regression at `--after 0` or at
  `--after 3000`**. No first-use slowdown is tolerated. If `--after 0` can't be met, set
  the item `blocked` with the numbers.
- Early typing: `perf.mjs ab typing-after-reveal --prod --base main --throttle 4` shows no
  significant regression.
- Behaviour:
  - The suites covering the tiles and nameContext pass.
  - New: a mounted POS tile, once the loader resolves, renders tags identical to a fixture
    captured on main.
- No-regression: `perf.mjs ab all --prod --base main` exits 0, plus `npm run check` and
  `npm run build`.

## Risks
- "Mount it or it's untested".
- "Hook argument read before its const": pass accessors.
- The reveal gate: hook into its ready signal, and never delay it.

## Depends on
01d
