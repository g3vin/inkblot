# scripts/

Each script's header says how to run it. This is the index.

| Script | What it does |
|---|---|
| `affected.mjs` | `npm run affected [-- --files <path>…]`: the suites and checks a change, or touching those paths, needs |
| `generate-types.sh` | `npm run types` / `types:check`: the TypeScript view of the Rust `#[typeshare]` types |
| `lint-design.mjs` | `npm run lint:design`: no raw colours, fonts or radii, ratcheted against `design-baseline.json` (generated) |
| `lint-size.mjs` | `npm run lint:size`: no source file over 700 lines, ratcheted against `size-baseline.json` |
| `gen-spring-tokens.mjs` | writes the `--spring-*` tokens in `tokens.css` from `src/ui/physics.js` |
| `claude/audit.mjs` | the ledger behind the `audit` skill: picks the next slice to review, records what was audited and its findings |
| `claude/post-edit.mjs` | Claude Code hook: formats or lints each file Claude edits |
| `claude/pre-bash.mjs` | Claude Code hook: blocks recursive grep and reads of the huge data files |
| `claude/private-writing.mjs` | Claude Code hook: keeps the writer's own documents (Inkblot's app data, linked projects) out of every session |
| `claude/tidy.mjs` | the bookkeeping behind the `tidy` skill (the diff since the last tidy), and the Stop hook that asks for it |
| `dev/tauri-mock.js` | the in-browser stand-in for the desktop shell (`/?mock`) |
| `dev/screenshot.mjs` | headless screenshots of the app or the `?design` showcase |
| `dev/capture.mjs` | screenshots every surface in `design-review/surfaces.json`, every theme, two sizes |
| `dev/compare.mjs` | pixel-diffs two capture runs |
| `dev/a11y.mjs` | axe-core's WCAG 2.2 A and AA rules on every surface, theme and size, ratcheted against `a11y-baseline.json` (`dev/a11y/ratchet.mjs`; counts only fall) |
| `dev/tasks.mjs` | runs the task scripts in `tests/tasks/` (start a project, find a command…) on `/?mock` in WebKit and Chromium, by pointer or `--keyboard` only; counts steps, errors and wall time (`dev/tasks/api.mjs` is what a task is handed) |
| `dev/measure.mjs` | computed styles and behaviour of overlays, for the design review |
| `dev/layout.mjs` | element boxes, clipped text, ellipses and overlapping controls on every surface; `--block-fonts`, `--dir rtl`, `--locale`, and `--diff` of two box runs (rules in `dev/layout/probe.mjs`) |
| `dev/fixtures/generate.mjs` | `npm run fixtures -- <name> [--out <dir>]`: the seeded test projects (`scale`, a million words; `scripts`; `kinds`), also `/?mock&fixture=<name>` |
| `dev/surfaces.mjs` | shared by capture, measure, a11y, tasks and layout: the catalogue, sizes, opening a surface |
| `dev/gallery.mjs` | rating galleries: `build` makes a private claude-artifacts page with a database from a manifest of mock captures (`dev/gallery/`); `pull` turns its database export into the item's `ratings.json` (scores, pick, SEQ, SUS) |
| `dev/perf.mjs` | the page's speed on `/?mock` (load, typing, views, heap…), each scenario's primary metrics (`--prod` measures the production build, `dev/perf/prod.mjs`); `perf.mjs bundle` reports what the build ships and what loads first (`dev/perf/bundle.mjs`); `perf.mjs ab` is the A/B regression gate against a git ref (`dev/perf/ab.mjs`, statistics in `dev/perf/stats.mjs`); `dev/perf/` holds its scenarios and page driver |
