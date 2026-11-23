# 24b · Move existing embedded history to the sidecar (gated)

> **Gate:** the same sign-off as 24a, asked separately. This one **rewrites existing
> files**. Quote 24a's gate text, plus:
> - A legacy document that has *both* a sidecar and embedded history today shows only the
>   embedded entries. After migration it shows both lists merged, so older hidden entries
>   reappear.
>
> Proceed only on an explicit yes.

## Problem
After 24a, documents that already have embedded history still rewrite all of it on every
autosave (`FileSystem.js:248-256`). That is an Inferred 2.5 MB per save at 10k words and
20 versions.

Also unmeasured: whether folder rename and move carry text sidecars. `relocateSidecar` is
called only for `type === 'file'` (`FileSystem.js:679`, `:760`, `:799`). Folder operations
may move documents but not their `.versions/` entries.

## Change
1. **Measure first.** A test renames and moves a folder that contains a canvas with sidecar
   history, on main's code. If its history is lost, that is an existing bug: fix it in its
   own commit (JS and Rust, parity) before migrating, since migration would expose text
   documents to it too.
2. Migration at the first checkpoint of a document with embedded history:
   1. Merge embedded and existing sidecar entries, de-duplicated by id or timestamp, newest
      first, same caps.
   2. Write them to the sidecar.
   3. Read the sidecar back and compare it deep-equal.
   4. Only then rewrite the main file without `versions`.
   5. A crash between steps 2 and 4 leaves both copies. The reader prefers embedded, so
      what is shown is unchanged until a later checkpoint completes the migration.
3. Rust twin plus parity cases. Add a `BREAKING CHANGE:` footer (on-disk format) and a
   CHANGELOG.md line under Unreleased.

## Contract
- In the stubbed fs, with fixtures of 0, 1, 20 and 200 embedded entries (named included),
  and one legacy doc that has both:
  - After migration, the listed history deep-equals the pre-migration list, or the merged
    list for the legacy case.
  - Content bytes are unchanged.
  - An injected throw between steps 2 and 4 leaves the listed history identical, and the
    next checkpoint completes the migration with no duplicates.
- Folder rename and move keep text and canvas history, using step 1's test, which now
  passes.
- Bytes written per steady-state autosave after migration: about the content size.
- Parity cases pass, and breaking the Rust side once makes them fail.
- No-regression: `npm run check`, `npm run build`, `npm run check:rust`,
  `cd src-tauri && cargo build -q --workspace`, and `perf.mjs ab all --prod --base main`
  exits 0.

## Risks
- "Close a document before renaming, moving or deleting it".
- The parity table.
- Fixtures only, never real projects.

## Depends on
24a, user sign-off
