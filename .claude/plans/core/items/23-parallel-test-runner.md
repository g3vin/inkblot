# 23 · Run the unit suites in parallel, one process each

## Problem
Measured:
- `npm test` takes 48.5 s, in one process, running the suites one after another
  (`tests/unit/run.mjs`, a for loop that `await import`s each suite).
- Shared globals between suites caused order dependence: print and typeset fail alone, and
  spaceswipe flakes (item 03).
- Run in isolation, the suites sum to 191 s, with about 1.6 s of process start each; the
  slowest is editor at 19.8 s. On 14 cores, a pool of one process per suite would bound
  wall time near the slowest suite plus overhead: about 22–25 s (Inferred).
- Every agent iteration that runs the whole suite pays the 48.5 s.

## Change
- `run.mjs`: by default, run each suite in its own child process. Use a pool of
  `min(os.availableParallelism() - 1, 8)`, longest suites first. Use item 22's `--time`
  data, kept in `tests/unit/.suite-times.json` (gitignored), falling back to SUITES order.
- Collect each child's stdout and print it in SUITES order, so the output format is
  **unchanged**: only failures plus the summary, and `--verbose` PASS lines.
- Sum assertion and failure counts.
- `--serial` keeps today's single-process behaviour, for debugging.
- `npm test -- <suite>` with one or two suites runs them in-process as today, with no child
  overhead.

## Contract
- `npm test` wall time is at most 30 s, median of 5 (baseline 48.5 s).
- The same work runs:
  - The summary's assertion count equals `npm test -- --serial` on the same tree, and is at
    least 3013.
  - The set of failing suites is identical between the two on a tree with one deliberately
    broken assertion (checked in a scratch worktree).
  - stdout, apart from durations, is identical to `--serial` on a green tree.
- `npm test` is green 5 runs in a row, so the parallel load doesn't make timing-sensitive
  suites flaky. If one flakes, fix its setup the way item 03 says, or block this item.
- No-regression: `npm run check` and `npm run affected` (which may call the runner).

## Risks
"Suite timing": suites rely on flushes, not wall clock. Under CPU load, a wall-clock
assertion that passed serially may fail, and the 5-run check is there to catch it.

## Depends on
03, 22
