# 22 · Per-suite timings, and `affected` for a named file

## Problem
Measured:
- `tests/unit/run.mjs` prints no timings. Finding the slowest suites took 63 separate
  processes (191 s of summed time) against a 48.5 s full run.
- `scripts/affected.mjs` takes no file list. Asking "what does touching X select?"
  needed a temp worktree and a throwaway edit in this baseline.

## Change
- **`run.mjs --time`.** After the summary, print `<suite>\t<ms>` per suite, slowest first.
  Print the top 10, or every suite with `--verbose`. Also write
  `tests/unit/.suite-times.json` (gitignored), which item 23 reads. Time with
  `performance.now()` around each suite. Default output is unchanged.
- **`affected.mjs --files a b …`.** Use the given paths instead of the git diff, with
  the same output format. Document it in one line in the tests.md rule and in
  scripts/README.md.
- Both changes stay under 80 lines.

## Contract
- `npm test -- --time --verbose` prints exactly `SUITES.length` timing rows (read the count
  from run.mjs at check time, never hard-coded). Without `--verbose` it prints
  `min(10, SUITES.length)` rows.
- `.suite-times.json` has one key per SUITES name.
- Default `npm test` stdout is identical to main's, ignoring durations. Diff both on the
  same tree.
- For each of `src/lib/docKind.js`, `src/components/FileTree.jsx` and `src/ui/Button.jsx`:
  1. Run `node scripts/affected.mjs --files <path>`.
  2. In a temp worktree of the **same commit**, append a comment line to that file and run
     `node scripts/affected.mjs`.
  3. The two outputs are identical. Then remove the worktree.
- With no `--files`, `npm run affected` gives the same output as main on the same dirty
  tree. To run main's version there, copy it in temporarily:
  `git show main:scripts/affected.mjs > scripts/affected.main.mjs`, then run
  `node scripts/affected.main.mjs`, then delete the copy. It resolves the repo from its
  own path.
- No-regression: `npm run check`.

## Risks
None from the list.

## Depends on
03
