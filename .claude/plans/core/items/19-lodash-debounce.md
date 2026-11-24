# 19 · Replace lodash with a tested in-repo debounce

## Problem
Measured: all of lodash ships eagerly (about 20 KB gz, 72 KB raw in platform.js) for one
function. Every import is `import { debounce } from 'lodash'`:
- `src/hooks/useEditorAutosave.js:20`
- `src/hooks/useEditorWordCount.js:15`
- `src/canvas/useCanvasDocument.js:14`
- `src/canvas/CanvasSurface.jsx:13`
- `src/map/useMapDocument.js:15`

No call passes an options object (checked with `rg "debounce\([^)]*\{"`). Callers use
`.flush()` and `.cancel()`: useEditorAutosave.js:70 and :152-155,
useCanvasDocument.js:79-82 and :103, useEditorWordCount.js:119 and :151.

## Change
- Add `src/lib/debounce.js` (header comment, under 80 lines). It is trailing-edge only, with
  `wait`, and matches lodash semantics for what's used:
  - The last call's arguments and `this` are used.
  - `flush()` invokes immediately if pending and returns the result (lodash returns the
    last result; autosave handlers are async, so return the promise).
  - `cancel()` drops the pending call.
  - The timer restarts on each call.
  - `flush()` with nothing pending returns the last result and doesn't invoke.
- Swap the five imports. Remove `lodash` from package.json dependencies only if
  `rg -n "lodash" src scripts tests` finds nothing else; otherwise keep it as a dev
  dependency where used.

## Contract
- A semantic-equivalence test (in a suite for src/lib) runs the same scripted call
  sequences through lodash's debounce, still installed as a devDependency for the test, and
  the new one, on fake timers. Sequences cover: calls inside and outside the wait, flush
  with and without pending, cancel then flush, the return value of flush, and `this`
  binding. The traces of invocations, arguments and return values are identical.
- `node scripts/dev/perf.mjs bundle`: eager gz falls by at least 15 KB, and lodash is in no
  chunk.
- No-regression:
  - `npm test -- <suites from npm run affected>` (editor, canvas, maps, stats).
  - Autosave timing is unchanged: the existing autosave tests flush on document switch
    (see "Suite timing").
  - `perf.mjs ab all --prod --base main` exits 0, `npm run check`, `npm run build`.

## Risks
"Suite timing": suites rely on flush at switch, not on wall-clock debounce. Keep flush
exact.

## Depends on
01c
