# 18 · Docs that match the tree, and a test that keeps them matching

## Problem
Measured, from the ergonomics baseline:
- `scripts/README.md:24` names `tests/unit/voice-reference.json`, which doesn't exist.
- `scripts/README.md:12` names `npm run lexicon`, which is not a package.json script.
- The `tests/unit/run.mjs` header describes 58 of 63 suites. It is missing `maplib`,
  `maptrace`, `mapdom`, `mapchrome` and `toolwheel`, yet it is the place agents go to learn
  what each suite covers.
- Facts agents re-discover every session:
  - `Editor.jsx` is at 698 of 700 lines, so any addition trips `lint:size`.
  - lint:unused was red on main (item 02 fixes that).

## Change
- Fix the two README rows. Find where voice-reference data actually lives, or remove the
  row. Name the real way to run fetch-lexicon.mjs (`node scripts/fetch-lexicon.mjs`), or
  add nothing if it is a one-off.
- Add a header paragraph to `run.mjs` for each of the five missing suites, in the existing
  style.
- Add a doc-consistency suite, `tests/unit/docrefs.mjs`. Add it to SUITES and make it a
  scanner in `scripts/affected.mjs` for `*.md` and `scripts/README.md` changes. It asserts:
  1. Every backticked repo path in CLAUDE.md, ARCHITECTURE.md, CONTRIBUTING.md,
     `.claude/rules/*.md`, `.claude/skills/*/SKILL.md` and scripts/README.md exists. Use an
     allowlist for placeholders and deliberately absent paths: `.claude/audit/`,
     `src-tauri/permissions/`, `useX.js`.
  2. Every `npm run <x>` named in those docs is a package.json script.
  3. Every SUITES name appears in run.mjs's header.
- Don't add the 698/700 fact to CLAUDE.md, since it changes too often. The post-edit hook
  already reports a size crossing immediately.

## Contract
- `npm test -- docrefs` passes. Prove it can fail: rename one path in a scratch copy and
  see it fail, then revert.
- `node scripts/affected.mjs`, after touching a .md file in a temp worktree (method in
  baseline.md → checks), lists `docrefs`.
- No-regression: `npm run check`. CLAUDE.md is no longer than 6,140 B.

## Risks
None from the list.

## Depends on
02
