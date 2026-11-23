# 09 · Load the citation engine only when citations exist

## Problem
citeproc is eager: about 106 KB gz inside `platform.js` (372 KB raw), per baseline.md →
Bundle candidate 3.
- It is imported at `src/lib/references/format.js:14`.
- format.js is reached eagerly from `src/extensions/Citation.js:23`, `Bibliography.js:14`
  and `src/hooks/useReferences.js:23`.
- The CSL styles are already lazy (`styles.js:35`).

## Change
- Split format.js. Engine-free helpers (`styleSpec`, `toCsl`, labels) stay importable.
  Engine work runs after `loadCiteproc()`, a cached `import()` next to `loadStyle`.
- Every path that awaits `loadStyle(style)` before formatting (`useReferences.js:213`,
  `Citation.js:135`, the Bibliography view) awaits `Promise.all([loadStyle(style),
  loadCiteproc()])`. The engine fetch then runs **alongside** the style fetch that already
  happens on every formatting path, never after it.
- Start `loadCiteproc()` at project open when the library is non-empty, or when the
  references panel, citation picker or add-reference UI is opened. That way the first
  reference is never formatted later than today.
- While formatting is pending, a node view shows exactly what it shows today while a style
  loads.

## Contract
- Bundle: `perf.mjs bundle --find citeproc` shows no eager chunk, and eager gz falls by at
  least 95 KB.
- First use: these show **no significant regression at `--after 0` or `--after 3000`**.
  If one can't be met, set the item `blocked` with the numbers.
  - `perf.mjs ab firstuse-citation --prod --base main --throttle 4`
  - `ab firstuse-first-reference`
  - `ab typing-after-reveal`
- Startup: `perf.mjs ab load --prod` and `ab project`: no significant regression.
- Equality:
  - The citations and references suites pass.
  - New: a freshly mounted cited document renders citation and bibliography text identical
    to a fixture captured on main.
- No-regression: `perf.mjs ab all --prod --base main` exits 0, plus `npm run check` and
  `npm run build`. Run `npm run test:layout` if the print bibliography path changes.

## Risks
"Mount it or it's untested": the node views.

## Depends on
01d, 04
