# 03 · Suites that pass alone and in any order

## Problem
Measured (baseline.md → Build and checks):
- `npm test -- print` and `npm test -- typeset` fail when run alone with
  `ReferenceError: requestAnimationFrame is not defined` at
  `src/extensions/SelectionHighlight.js:273`, reached from `tests/unit/print.mjs:227` and
  `tests/unit/typeset.mjs:344`.
- They pass in the full run only because an earlier suite leaves globals behind.
- print.mjs:12 and typeset.mjs:60 create a plain JSDOM. tables.mjs:13 passes
  `pretendToBeVisual: true`, which is what gives jsdom a `requestAnimationFrame` to copy,
  and then lists it in its globals (tables.mjs:15).
- `spaceswipe` fails in the full run ("a flick a third of the way still turns to the next
  tab") and passes alone, three times out of three.

A subset run (`npm run affected`) gives an agent a false red, and a flaky suite teaches
agents to ignore failures.

## Change
- print.mjs and typeset.mjs: construct the JSDOM with `pretendToBeVisual: true`, and add
  `requestAnimationFrame` and `cancelAnimationFrame` to the globals they install, exactly
  as tables.mjs:13-15 does.
- Find the suite that leaks the global: bisect the SUITES order with
  `npm test -- <a> print`. If it is cheap (under 20 lines), make that suite restore its
  globals on exit. Otherwise write a one-line note in the run.mjs header.
- spaceswipe, timeboxed to about one hour:
  1. Reproduce with the full order.
  2. Look for a fake clock, a shared timer or pointer state left by an earlier suite, or a
     wall-clock threshold.
  3. Fix the suite's own setup.
  - Never loosen the assertion's threshold. Never skip or delete it.
  - If the cause isn't found in the timebox, split it out as `03b-spaceswipe.md` with the
    findings, add it to progress.json, and finish 03 with print and typeset only.
- Tests only. If the cause turns out to be a real `src/` bug, put that fix in its own
  commit with a test.

## Contract
- Every suite passes alone. Run `bash .claude/plans/core/harness/per-suite.sh /tmp/ps`,
  which runs `npm test -- <suite>` for each SUITES name and writes
  `/tmp/ps/per-suite.tsv` (name, seconds, exit). Result: every row in SUITES exits 0 (63 today, more once item 07 adds claudehooks).
- `npm test` passes 5 runs in a row. With 03b split off: 5 runs in a row in which only the
  known spaceswipe case may fail.
- The assertion count is at least 3013, so nothing was deleted or skipped.
- No-regression: `npm run check` and `npm run build`.

## Risks
- "Suite timing": suites don't wait out the debounces, so don't add sleeps.
- "Mount it or it's untested": keep mounting real components.

## Depends on
02
