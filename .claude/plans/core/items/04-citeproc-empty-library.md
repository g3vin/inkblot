# 04 · Don't build a citation engine for an empty library

## Problem
Measured, P1. Opening a project builds a citeproc `CSL.Engine` even when the library has no
references:
- 856 ms inclusive at 4x CPU; `XmlJSON.getNodesByName` alone is 459 ms.
- LoAF is 324 ms at 1x and 1.6–1.8 s at 4x, attributed to "import.then @ styles.js".

The cause:
- `formatLibrary` (`src/lib/references/format.js:193-195`) calls `engineFor` and fills
  `sys.items` **before** its `if (!references.length) return out`.
- The caller is `src/hooks/useReferences.js:213`, after `await loadStyle(style)`.

## Change
- In `formatLibrary`, move `if (!references.length) return new Map()` above `engineFor`.
- In `useReferences.js:213`, when `library.references` is empty, skip `loadStyle(...)` and
  set the empty result directly. Keep the same state shape and `alive` guard.
- Test with a **counting wrapper**, not a replacement:
  - `tests/unit/stub-citeproc.mjs` re-exports the genuine citeproc, with `Engine` wrapped
    in a subclass that increments a counter. stub-lodash.mjs re-exports genuine lodash the
    same way.
  - Register it in the loader MAP (`tests/unit/loader.mjs:31`). Every suite then runs real
    citeproc behaviour, because the wrapper only counts.
  - Assert that `formatLibrary({ styleId, references: [] })` returns an empty Map with 0
    constructions, and that one reference gives the same output as before with 1
    construction.

## Contract
- Primary: `node scripts/dev/perf.mjs ab project --prod --base main --throttle 4` shows
  project open's long-task total **better** at p < 0.05, and the head side's LoAF
  attributions for project open contain no `citeproc` or `styles.js` entry.
- The non-empty library is unchanged:
  - The counting test above.
  - The references and citations suites pass, with the same assertion count or more.
  - `ab firstuse-citation --prod --base main` and `ab firstuse-first-reference` show no
    significant regression at either `--after`.
- No-regression: `perf.mjs ab all --prod --base main` exits 0, plus `npm run check` and
  `npm run build`.

## Risks
None from the list. `rg -n engineFor src` confirms nothing relies on the cache warming as a
side effect.

## Depends on
01d
