# 21 · Keep disk I/O off the main thread and the async workers

## Problem
Measured by reading:
- These synchronous (`pub fn`, not async) Tauri commands do disk I/O **on the main
  thread**, through inkblot-core:
  - `diagnostics_heartbeat` (`src-tauri/src/diagnostics_commands.rs:79`) reads and
    rewrites session.json, with up to 100 breadcrumbs. It runs every 15 s while something
    changed (`src/lib/diagnostics/index.ts:25`).
  - `diagnostics_write_report` (`:70`), `diagnostics_counts` (`:115`) and
    `diagnostics_delete_all` (`:120`).
- Async `stats_*` commands block a tokio worker on `std::fs`, inside the core stats store.

The effect is a UI hitch whenever the disk is slow: an iCloud-backed home, a spinning disk
or low-end eMMC. Inferred; no desktop measurement is allowed.

## Change
- The four diagnostics commands become `async fn`, with their body in
  `tauri::async_runtime::spawn_blocking(move || …).await`.
- Every `stats_*` command in `src-tauri/src/stats_commands.rs` (list them with
  `rg -n "#\[tauri::command\]" -A2 src-tauri/src/stats_commands.rs`) wraps its store call
  the same way. `project_word_counts` is item 15 and `preferences_*` is item 16. If item 15
  already wrapped one, leave it.
- Logic stays in inkblot-core; only the wrappers change (rust.md). Command names, arguments
  and returns are unchanged.
- Heartbeat writes must not interleave: keep or add a mutex inside the core function.

## Contract
- A command list is written into the commit body: every command touched.
- For each listed command, `rg -n -A12 "fn <name>" src-tauri/src/*_commands.rs` shows an
  `async fn` whose body calls `spawn_blocking`. Add `tests/unit/claudehooks.mjs`-style
  static check `tests/unit/rustcommands.mjs` (a scanner suite) that asserts this for the
  listed names, so it can't regress.
- `npm run types:check` shows no change in the generated types.
- A cargo test runs two concurrent heartbeats and finds session.json valid JSON with both
  breadcrumb sets applied.
- No-regression: `npm run check:rust`, `cd src-tauri && cargo build -q --workspace`,
  `npm test -- diagnostics stats`, `npm run check`.

## Risks
None from the list. Diagnostics end up in bug reports, so never log writer text
(CONTRIBUTING → Logging).

## Depends on
15, 16
