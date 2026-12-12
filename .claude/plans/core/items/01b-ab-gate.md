# 01b · The A/B regression gate

## Problem
"Nothing may get worse" needs a mechanical test.
- A fixed band (±15%) lets a 14% slowdown through.
- Separate uncorrected tests over many metrics fail on noise.
- Round-3 review found three more flaws:
  - A null test of "5 of 5 green" at α = 0.05 passes only ~77% of the time, even for a
    correct gate.
  - Power was shown only against a gross 20 ms delay.
  - An item runs several `ab` commands, so its false-failure rate compounds across them.

## Change
Add `perf.mjs ab <s1,s2,…> --base <git-ref> [--runs N] [--after 0,3000] [--prod] [--throttle 1|4] [--inject-delay <ms>] [--slow-chunk <pattern>:<ms>]`, in
`scripts/dev/perf/ab.mjs` and `scripts/dev/perf/stats.mjs` (≤200 lines each).

1. **One call per item.** An `ab` call takes a comma-separated list of scenarios. **All
   primaries of all listed scenarios form one family**, and Holm–Bonferroni runs across
   that family at α = 0.05. An item's gate is a single `ab` call listing every scenario its
   contract names, so the false-failure rate is about 5% per item, not per command.
2. **Interleaving.** The base `<ref>` goes into a temp `git worktree` with `node_modules`
   symlinked. Base and head are served on two ports and run interleaved, alternating
   which side goes first.
3. **Test.** A one-sided Mann-Whitney U per primary ("head worse"). The gate exits 1 if
   any primary is significantly worse after the correction.
4. **Fixed rerun protocol.** If the first run fails, `ab` runs the whole family once more
   by itself. An item fails only if **the same metric** is significantly worse in both
   runs. Under the null that happens about 0.05 × 0.05 of the time, while a real
   regression fails both. The output says which run failed and whether it reproduced.
5. **Stated power.**
   - For each primary, `ab` prints the minimum detectable slowdown (MDS).
   - It is computed for the **whole protocol**: power ≥0.8 that the same metric fails in
     both runs, so per-run power is at least about 0.9.
   - It uses the **Holm-adjusted α** for that metric's position in the family. The
     worst case is α/m.
   - It is estimated by resampling the base side's samples.
   - `ab` exits 3 ("underpowered") if that exceeds **5% of the base median** for a latency metric
   or 1 long task for a count metric. The fix is more `--runs`, never a looser threshold.
6. **Test hooks**, applied to the head side only:
   - `--inject-delay <ms>` adds a `keydown` listener (through `addInitScript`) that
     busy-waits `<ms>` on **every** keydown.
   - `--slow-chunk <pattern>:<ms>` delays responses whose URL matches, using Playwright's
     `page.route` (item 01d uses it).
   - Neither touches source.
7. **Time budget.** Each run prints an ETA, and the help text gives the measured cost per
   scenario.
   - Re-planned in attempt 1: on the prod build at 4x, typing's p95 paint varies ~8% run
     to run, so it needs many runs a side to see 5% (MDS 3.1 ms at 20 runs against a
     1.6 ms limit). The 5% limit stands and the fix is runs. The user approved a default
     of 80. At 80, 4 of 5 live null runs still had a typing MDS of ~2.1 ms against
     ~1.7 ms, and 1 of 5 did at 120. Resampling those 1,200 samples put the underpowered
     rate at 11-18% for 120 runs and 0 of 140 for 160, so the implementer raised it to
     160 while the user was away, and told them. An `ab typing,project` gate takes
     ~95 min, ~190 with the rerun.
8. **Symmetric sides.** The first evaluation found head ~1.4% faster than base on typing
   across 10 null runs of the same commit (pooled paired difference -0.50 ± 0.15 ms),
   which hid part of a real slowdown. Base had kept the first port, the first server
   start and the worktree as the preview's cwd. Now a prod preview runs from this tree on
   both sides (only `outDir` differs), and each pass swaps the ports and start order at
   its halfway round.

## Contract
- `tests/unit/perfstats.mjs`, a new suite in SUITES, checks the statistics offline on
  simulated data with a fixed seed:
  - Mann-Whitney U matches two published textbook values.
  - Holm orders and adjusts a known vector correctly.
  - Over 2,000 null families of 6 metrics drawn from the noise of the 01a harness output
    (saved as a fixture), the per-run family false-positive rate is 0.035–0.065, and
    with the rerun protocol it is ≤0.01.
  - Protocol power, simulated at the fixture's variance, the default `--runs` and the
    Holm worst-case α for a 6-metric family:
    - ≥0.8 at the MDS that `ab` reports;
    - ≥0.99 at 2× the MDS.
- In the browser:
  - Null: `perf.mjs ab typing,project --base HEAD --prod --throttle 4` exits 0 in 5 of 5
    runs. With the rerun protocol, the chance of a false failure in 5 is about 1%.
  - No side bias: over those five null runs' pass-1 rounds, the pooled paired difference
    (head minus base, round by round) of typing.paintP95 is within 2 standard errors of 0.
  - Power, live: `perf.mjs ab typing,project --base HEAD --prod --throttle 4 --inject-delay <2× the reported typing MDS>`
    exits 1 in 5 of 5 runs. At 2× the MDS, protocol power is ≥0.99, so 5 of 5 is
    expected about 95% of the time. The exact operating point is proven by the offline
    simulation.
- `git worktree list` is clean after every run, failures included.
- No-regression: `npm run check` and `npm run build`. No `src/` change.

## Risks
None from the list.

## Depends on
01a
