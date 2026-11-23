# 22 · Per-suite timings, and `affected` for a named file

## Problem
Measured:
- `tests/unit/run.mjs` has no timing output. Finding the slowest suites took 63 separate
  processes and 191 s of sum time, against a 48.5 s full run.
- `scripts/affected.mjs` takes no file list. To ask "what does touching X select?", an
  agent must make a throwaway edit, and this baseline needed a temporary git worktree.
- A one-line change to `src/lib/docKind.js` selects 38 of 63 suites. Agents can't cheaply
  check that kind of breadth before editing.

## Change
- `run.mjs --time`: prints `<suite>\t<ms>` per suite after the summary, sorted descending,
  with the top 10 only unless `--verbose`. Use `performance.now()` around each suite's
  import and run. The default output is unchanged, so success stays short.
- `affected.mjs [--files a b …]`: with `--files`, use those paths instead of the git diff.
  Same output format. Document it in the tests.md rule (one line) and scripts/README.md.
- Both changes stay under 60 lines.

## Contract
- `npm test -- --time` prints 63 timing rows when `--verbose` is set, and 10 otherwise.
  The default `npm test` output is byte-identical to before (diff the two runs' stdout,
  ignoring durations).
- `node scripts/affected.mjs --files src/lib/docKind.js` prints the same suites and
  commands as the temp-worktree method did: 38 suites plus parity (baseline.md → Build and
  checks). The same holds for FileTree.jsx (2 suites + lint:design).
- No-regression: `npm run check`. `npm run affected` with no args on a dirty tree prints the
  same as before.

## Risks
None from the list.

## Depends on
03
