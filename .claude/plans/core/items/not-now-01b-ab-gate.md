# 01b · The A/B regression gate

## Problem
"Nothing may get worse" needs a mechanical test, and a fixed band (±15%) would let a 14%
slowdown through. Comparing about 40 metrics at p < 0.05 each, uncorrected, would fail on
noise most of the time (evaluator round 2), and evaluators would learn to rerun until the
result came back green.

## Change
Add `perf.mjs ab <scenario|all> --base <git-ref> [--runs N]`, in
`scripts/dev/perf/ab.mjs` and `scripts/dev/perf/stats.mjs`, each ≤200 lines:
1. `git worktree add <tmp> <ref>`, with `node_modules` symlinked. Serve base and head on
   two ports.
2. Run the scenario **interleaved** (base, head, base, head…), so machine drift hits both
   sides equally. Defaults are `--runs 30` for one scenario and `--runs 12` for `all`.
3. Test each **primary** metric with a one-sided Mann-Whitney U ("head worse"). Apply a
   **Holm–Bonferroni** correction across all primaries in the run at α = 0.05.
4. Exit 1 if any primary is significantly worse after the correction. Secondaries are
   reported only (median, Δ%, raw p).
5. Print one line per metric, and remove the worktree on exit.
- Time budget: `ab all --base main` must finish in ≤25 min on this machine at 1x. If it
  doesn't, lower `all`'s default runs and state the budget in the help text.

## Contract
- Null self-test: `perf.mjs ab all --base HEAD` with head = base exits 0 in **5 of 5** runs.
  Record the run time; it must be ≤25 min.
- Power self-test: `perf.mjs ab typing --base HEAD --inject-delay 20` exits 1 in 5 of 5
  runs. `--inject-delay` adds a 20 ms busy-wait to a keydown listener on the head side
  only, through `addInitScript`, so no source changes.
- Unit-test `stats.mjs` (Mann-Whitney U against two known textbook values, and Holm
  ordering) in a new suite, `tests/unit/perfstats.mjs`.
- No-regression: `npm run check` and `npm run build`. No `src/` change.

## Risks
None from the list. Remove the worktree even on failure (`git worktree list` is clean
afterwards).

## Depends on
01a
