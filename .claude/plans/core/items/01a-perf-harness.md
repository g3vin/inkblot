# 01a · A committed perf harness (dev build)

## Problem
Runtime items need numbers a later session can measure again. The baseline scripts in
`.claude/plans/core/harness/` (`common.mjs`, `run.mjs`, `analyze.mjs`, 408 lines) are
uncommitted, and `common.mjs` `launch()` hard-codes a Chromium path. Each session would
re-derive the method (agent-felt), and no contract could be checked mechanically.

## Change
Port the harness into `scripts/dev/perf.mjs` (CLI, ≤150 lines) plus
`scripts/dev/perf/scenarios.mjs` and `scripts/dev/perf/page.mjs`, each ≤250 lines.
Together that is ≤460 new lines, most of it moved from the harness.
  - Re-planned with the user's sign-off (attempt 1): the original ≤400 couldn't hold all
    eight scenarios and the header docs; each file stays under its own cap.
- Scenarios: `load`, `project`, `docopen`, `typing`, `scroll`, `views` (first and second
  open of canvas, timeline and map), `heap`, `idle`, and `all`. Flags: `--throttle 1|4`,
  `--runs N` (default 20), `--json <file>`, `--port`.
- Each scenario declares its **primary metrics**, at most 3: for example, typing has
  keydown→paint p95 and the long-task count. Everything else is secondary. Item 01b's gate
  uses the primaries.
- Each scenario also records LoAF top script attributions.
- `npm run dev` is started and stopped by the script.
- Seeding is deterministic through `window.__ibMockSeed` (`scripts/dev/tauri-mock.js:39`),
  using the same LCG and documents as `harness/common.mjs`.
- Chromium comes from `playwright-core`'s `chromium.executablePath()`. If `playwright-core`
  is missing, it prints `npm i --no-save playwright-core` and exits 2.
- Index it in `scripts/README.md`, and name it in `.claude/skills/run-app/SKILL.md` step 4.
- Delete the harness scripts it replaces. Keep `harness/per-suite.sh` until item 22.

## Contract
- `node scripts/dev/perf.mjs all --throttle 4 --json /tmp/a.json` completes.
- Each primary metric's median is within 2× of the dev table in baseline.md. That is a
  sanity check of the port, not a gate. Record the numbers in baseline.md under
  "Harness baseline (dev)".
- Mock only: `rg -n "Application Support|com.inkblot.app|https?://(?!localhost)" scripts/dev/perf*`
  is empty (use `rg -P`).
- No-regression: `npm run check` and `npm run build`. No `src/` change.

## Risks
None from "Things that will bite you". Dev tooling only; the private-writing rule applies.

## Depends on
—
