# Core health plan

**Goal:** Make Inkblot faster, lighter and smoother, and cheaper for agents to work in, with
**no new features and nothing worse**. No behaviour, fidelity, speed or test strength may
be lost anywhere.

- Baseline numbers: [baseline.md](baseline.md), measured 2026-11-23 on `main` bb32f28.
- How a session carries out one item: [LOOP.md](LOOP.md).
- Handoff state: [progress.json](progress.json), in rank order.

## Overview

Startup and typing carry the user-felt cost:
- The production build loads **1.35 MB gz** eagerly. compromise, six weights of every
  icon, citeproc, react-dom/server and lodash all load before the first document.
- On project open, a citation engine is built for an empty library (0.3 s at 1x, 1.6 s at
  4x CPU).
- Every keystroke re-renders the whole toolbar (53 long tasks per 51 keys at 4x, dev).
- Every autosave rewrites the document's whole embedded version history.

Agents pay in other ways:
- `npm run check` is **red on clean main** (lint:unused), so no tests run under it.
- Two suites fail when run alone, and one is flaky.
- `npm test` runs serially in 48.5 s.
- The pre-bash hook blocks innocent commands.
- Nothing guards the generated files.

Scrolling and memory were healthy on the dev build. Item 01c re-checks them on production.

### Regression rule (every item)

1. **Statistical gate, one per item** (item 01b).
   - An item's gate is **one** call, `node scripts/dev/perf.mjs ab <every scenario its
     contract names, comma-separated> --base main`. Base and head run interleaved.
   - All primary metrics in that call form one family.
   - The gate fails if any primary is worse by a one-sided Mann-Whitney U at α = 0.05,
     **Holm-corrected** across the family. No size of slowdown is tolerated.
   - **Fixed rerun protocol:** a failing call reruns once, and the item fails only if the
     same metric is worse both times.
   - Each primary has a stated minimum detectable slowdown (MDS). It is computed for the
     two-run protocol at the Holm-adjusted α, with power ≥0.8, and must be ≤5% of the
     base median (≤1 for a count). Otherwise the call exits 3 (underpowered), and the fix
     is more runs.
   - **What the gate can't see:** a slowdown smaller than the MDS isn't guaranteed to be
     caught. No tolerance is granted, but sensitivity is finite.
   - **Cumulative drift check.** Sub-MDS slowdowns could add up across items.
     - After every 5 items reach `done`, and at the end, compare against the commit this
       plan was measured on: `perf.mjs ab <family> --prod --base bb32f28 --throttle 4`.
     - Run it **once per scenario family**, so each call keeps item-sized power. Each call
       has the same 25-minute budget, rerun included.
     - The harness and seeds come from head and drive both sides, so scenarios added
       later run against the old build too.
     - Any family that fails stops the loop, and the user is asked.
     - This version of the drift check has not been reviewed (it was revised after
       round 5).
   - Bundle sizes are deterministic, so any growth fails.
2. **Lazy loading may not slow first use at all.** For items that make a module lazy
   (06, 09, 12, 14), the first-use scenarios (01d) must show **no significant regression at
   `--after 0` and at `--after 3000`**, and `typing-after-reveal` must not regress. Imports
   start at project open or reveal, not at idle. If an item can't meet this, it is
   `blocked`, not relaxed.
3. **No trade of one resource for another.** Saving CPU by holding more memory, or speed by
   losing fidelity, fails the item.
4. Behaviour and fidelity are proven by oracle tests: byte- or markup-identical output
   against fixtures captured on main, pixel-zero screenshot diffs, and old-code oracles
   kept in tests.
5. The assertion count never falls.
6. `npm run check` and `npm run build` pass. When Rust or a `Mirrors:` module changes,
   `npm run check:rust`, `npm run parity` and the workspace build pass too.


## Status after review

Five review rounds. Rounds 1–3 covered the whole plan, and rounds 4–5 re-planned failures.
- **16 items passed** and are in the ranked table.
- **9 are under "Not now"** with the last reviewer's reasons. Their files are kept as
  `items/not-now-*.md`.
- Can start now, in rank order: **02, 15, 03, 01a, 01b, 01c, 05, 18, 19, 22, 23**.
- Blocked on a Not-now item: 04 (waits on 01d (Not now)); 06 (waits on 01d (Not now)); 13 (waits on 17 (Not now)); 09 (waits on 01d (Not now)); 14 (waits on 01d (Not now)).

## Ranked items

Score = gain (1–5) × confidence (0–1) ÷ (risk + effort, 2–6). Higher scores run first,
unless a dependency is not done yet.

| Rank | # | Item | Front | Expected gain | G | C | R+E | Score |
|---|---|---|---|---|---|---|---|---|
| 1 | 02 | [`npm run check` green](items/02-lint-unused-green.md) | build / agent | Check reaches the tests again | 4 | 1 | 2 | 2.00 |
| 2 | 04 | [No citation engine for an empty library](items/04-citeproc-empty-library.md) | startup | Project open −0.3 s at 1x, up to −1.6 s at 4x | 4 | 1 | 2 | 2.00 |
| 3 | 15 | [Word counts skip history (Rust)](items/15-word-counts-skip-history.md) | I/O | Text-doc count parse −80% when history exists | 3 | 1 | 2 | 1.50 |
| 4 | 03 | [Suite isolation](items/03-test-isolation.md) | tests / agent | print and typeset pass alone; spaceswipe stable | 3 | 0.9 | 2 | 1.35 |
| 5 | 01a | [Perf harness](items/01a-perf-harness.md) | all | Committed, repeatable runtime measurement | 4 | 1 | 3 | 1.33 |
| 6 | 01b | [A/B gate](items/01b-ab-gate.md) | all | "Nothing worse" mechanical, ~5% false-fail per item before rerun | 4 | 1 | 3 | 1.33 |
| 7 | 01c | [Prod build + bundle report](items/01c-prod-and-bundle.md) | all | Real numbers; scroll and heap confirmed on prod | 4 | 1 | 3 | 1.33 |
| 8 | 05 | [Toolbar state dedupe](items/05-toolbar-state-dedupe.md) | typing | Typing long tasks and p95 significantly better at 4x | 5 | 0.8 | 3 | 1.33 |
| 9 | 06 | [compromise lazy](items/06-compromise-lazy.md) | startup / bundle | Eager −147 KB gz; −170 ms eval at 4x | 4 | 0.75 | 3 | 1.00 |
| 10 | 18 | [Doc drift + docrefs test](items/18-doc-drift.md) | agent | 3 broken refs fixed; drift caught by a test | 2 | 1 | 2 | 1.00 |
| 11 | 19 | [In-repo debounce](items/19-lodash-debounce.md) | bundle | Eager −~20 KB gz | 3 | 0.9 | 3 | 0.90 |
| 12 | 22 | [Suite timing, affected --files](items/22-check-tooling.md) | agent | Slow suites and change breadth visible | 2 | 0.9 | 2 | 0.90 |
| 13 | 13 | [Two icon weights](items/13-phosphor-two-weights.md) | startup / bundle | Eager −~100 KB gz | 4 | 0.8 | 4 | 0.80 |
| 14 | 23 | [Parallel test runner](items/23-parallel-test-runner.md) | test time | `npm test` 48.5→≤30 s | 4 | 0.6 | 3 | 0.80 |
| 15 | 09 | [citeproc lazy](items/09-citeproc-lazy.md) | startup / bundle | Eager −~100 KB gz | 3 | 0.7 | 3 | 0.70 |
| 16 | 14 | [Canvas and timeline lazy](items/14-canvas-timeline-lazy.md) | bundle | Eager −~38 KB gz | 2 | 0.7 | 2 | 0.70 |

- 24a and 24b each need the user's explicit sign-off (decided 2026-11-23), and are listed
  last.
- If 06, 09, 12, 13, 14 and 19 all land, the combined eager-bundle saving is about
  −460 KB gz, from 1.35 MB to about 0.89 MB (Inferred).

## Every front

| Front | Covered by | Note |
|---|---|---|
| Startup | 04, 06, 09, 12, 13, 14 | |
| Typing latency | 05, 10 | Autosave I/O: 24a, 24b |
| Scrolling | 01c re-check | Healthy in dev: p95 16.7 ms, 1 of 240 frames over 20 ms. |
| Memory | 01c re-check | No leak in dev: +2.6 MB over 20 cycles, levelling. Heap A/B guards 10. |
| Bundle size | 06, 09, 12, 13, 14, 19 | |
| Binary size | — | Release profile and cargo features are under "Not now". |
| Build time | — | Vite builds in under 1 s warm. Cargo is dominated by whisper and ort native builds. `check:rust` (111 s: clippy 52, cargo test 29, parity 29) is unprofiled beyond stages; see "Not now". |
| Test and check time | 02, 03, 22, 23 | |
| Robustness | 16, 21, 24b (folder sidecar check) | |
| Agent ergonomics | 01a–01d, 02, 03, 07, 17, 18, 22, 23 | Auto-loaded context is already lean: ~2.3k tok at start. |
| Desktop launch | — | Can't be measured here. Reading the startup code found only bounded work (baseline.md → Rust). The user can time a launch themselves. |

## Not now

- **Autosave CPU cache (old item 08).** Skipping the re-parse means holding a second copy
  of the history in memory, about 5 MB per open 10k-word doc with 20 versions. That trades
  memory for CPU (rule 3). 24a and 24b remove the cost properly.
- **Lazy Page Setup, Digital Preview and export (old item 11).** `PaneEditorSurface` (every
  text pane's scroll area) is in `src/print`, so most of print must stay eager. The rest is
  unmeasured. Measure it with `perf.mjs bundle` (01c) before planning.
- **Atomic preferences write (temp file + rename).** Crash safety for `preferences.json`,
  for a small per-call cost: an extra syscall, more with fsync. That trade is the user's
  call.
- **Release profile (thin LTO, codegen-units=1, strip).** Likely −15 to −30% on the 46 MB
  binary, but it lengthens release builds (69 s), and `strip` can remove symbols from
  crash backtraces. The user's call.
- **Cargo features.** tauri `tray-icon` is used (`src/stats/tray.js:59`). What is left
  (tokenizers training extras, ort `tracing`) is unmeasured and small. Revisit with a
  `--timings` A/B.
- **check:rust time (111 s).** Clippy (52 s) and parity (29 s) dominate. It needs a
  per-crate and per-case profile before any change.
- **Font woff fallbacks (570 KB on disk).** They come from the `@fontsource` package CSS
  (`src/styles/fonts.js:7-8`): about 1% of the installer, for owning every `@font-face`
  rule. `public/.DS_Store` is untracked, local only.
- **Caret blink style recalcs** (~60/s while idle, `Editor.prose.css:43`). 1.3% idle CPU,
  and any fix risks a visible caret change.
- **1 Hz stats tick notifying all subscribers** (`stats/runtime.js:130,149`). The timer UI
  needs it; profile on prod (01c) first.
- **Dead dynamic imports** (`FileTree.jsx:334,371`, `editorMenu.js:271`). No gain until
  their importers go lazy.
- **Landing video in WebM and MP4 (2.2 MB).** Per-webview codec support is a platform
  question for the user.
- **Long-document open (1.1 s of long tasks at 4x, mostly style and layout).**
  `content-visibility` would change scroll height and print fidelity.
- **Files over 1,000 lines; font-kit and brotli duplicate crates; framer-motion eager;
  `docKind.js` reach (38 of 63 suites).** No measured gain, upstream, needed at first
  paint, and true reach, respectively.
- **70 GB `src-tauri/target/debug` and a stale 131 MB `libinkblot_ffi.a`.** The user's
  disk, not the repo.

### Failed plan review: still to re-plan

- **10** Incremental word count (round 5). The cold-count gate is absence-of-significance with no stated power. A timing assertion in a unit suite fails `npm run check` about 5% of the time. The per-block WeakMap trades memory for CPU (rule 3). Line references are stale (Bibliography renderText at :107; PageBreak is `src/print/PageBreak.js:56`).
- **17** Generated-file guard (round 5). It adds one process per Edit/Write, a stated cost the rule forbids, so the check should fold into an existing hook process. MultiEdit overlap must be judged on the simulated result of all edits, not per edit.
- **01d** First-use scenarios (round 5). The validity check can't be met on main: a still-eager chunk loads before the timer starts. `--after` is unspecified for validity runs. `--after 0,3000` doubles the primaries past the 8 cap, and the budget doesn't say whether it includes the rerun.
- **07** pre-bash false positives (round 5). Blanking quoted text unblocks `bash -c "…grep -r…"` and `sh -c '…'`, which are blocked today. The per-segment file test unblocks `F=<typeshare>; cat $F` and `ls <typeshare> | xargs cat`. The line range is stale (the file has 56 lines).

- **12** react-dom/server out: it depends on path data (`iconPaths.js`) that item 13 does not produce (13 emits `iconComponents.js`).
- **16** Preferences lock: the race exists only within one scope, and a single global mutex held across `fs::write` makes `get` and other scopes wait on disk. Needs per-scope locks or a contended-latency A/B.
- **21** Rust I/O off main: no UI hitch is shown. Going async loses today's ordering (a heartbeat after `delete_all` could recreate session.json). There is no latency A/B, and the command list is incomplete (`page_started`, `expect_reload`, `take_notices`).
- **24a** History to the sidecar (gated): `duplicateEntry` (FileSystem.js:701-720) and folder operations do not carry text sidecars, so new-document history can be lost or orphaned. The gate omits this, and the 01c dependency is missing.
- **24b** Migrate embedded history (gated): the same duplicate gap. A merge under the 200 cap can evict entries visible today, and it is likely over 400 lines with the folder fix.

## Evaluation record

### Round 1: 11 pass, 14 fail; plan fail
The fixes covered the harness split, an A/B gate in place of tolerance bands, first-use
scenarios, a re-scope of 03/04/08/11/12/13/14/21, 20 and 23 moved to "Not now" on failed
evidence, and the parallel runner added. 24 was dropped (its read path already exists), and
25 was split into 24 and 25. Rank scores were added.

### Round 2: 9 pass, 16 fail; plan fail
- **Harness and gate.** The harness became four items (01a–01d). The gate gained a Holm
  correction, a null self-test (5 of 5) and a time budget.
- **Lazy loading.** No first-use regression is tolerated now at either delay, imports start
  at open or reveal, and 09 gained a first-reference path.
- **04, 05, 07.** 04 uses a counting wrapper over the real citeproc. 05 gates on prod A/B,
  not dev thresholds. 07 keeps wrapper and `-exec` greps blocked.
- **08, 16, 11.** 08 moved to "Not now" (memory-for-CPU trade). 16 dropped fsync and gained
  a deterministic barrier test and a latency A/B. 11 moved to "Not now".
- **13 and 15.** 13 keeps icons.js to a one-line change. 15 is text-only, with canvas, map
  and timeline in the oracle.
- **Sidecar.** It was re-diagnosed from code: appends are inline at
  `FileSystem.js:248-256`, and `relocateSidecar` already covers file operations. It is now
  24a (route new history) and 24b (migrate, plus the folder-operation check), each gated.
- **LOOP.md.** It now has a merge-gated `done` and contract-scoped evaluator runs.

### Round 3: 13 pass, 12 fail; plan fail (stopped: three-round cap)

The 12 failures moved to "Not now → Failed plan review". Plan-level points:
- **Per-item noise.** Each item runs several `ab` families, so a correct item can fail on
  noise; that belongs to 01b's re-plan.
- **LOOP.md.** The reviewer's LOOP.md findings (`done` without a merge, an
  uncontract-scoped `ab`) match the version before this round's rewrite, which it
  probably read mid-update. The current LOOP.md has `passed`/`done` and contract-scoped
  runs. The missing stuck-`doing` recovery rule was real and has been added since the
  review.
- **Missed test file.** `tests/unit/hooks.mjs` already tests the hooks, which the plan
  missed (it affects 07 and 17).

### Rounds 4–5: re-planned items

- **Round 4** graded 7 re-planned items: 22 passed, 6 failed, and the rule failed.
- After fixes, **round 5** passed 01b and 15. 01d, 07, 10 and 17 failed again on new
  gaps, and went back to "Not now".
- The rule's power and α fixes passed. Its drift check was revised after round 5 and has
  not been reviewed.
