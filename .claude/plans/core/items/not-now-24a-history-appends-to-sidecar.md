# 24a · New text-document history goes to the sidecar (gated)

> **Gate: ask the user before starting, and quote this.** It changes where Inkblot writes
> new history.
> - Documents that already have embedded history keep it exactly as today (24b migrates
>   them).
> - A document **with no history yet** gets its history in
>   `.versions/<doc>.versions.json`, the place canvases and old text documents already use.
> - **An older Inkblot build** reads that history (its reader falls back to the sidecar).
>   But if the older build takes a checkpoint, it embeds a new list in the file, and from
>   then on both builds show only the embedded entries; the sidecar entries are hidden,
>   not deleted.
> - On a sync folder, another device may briefly show no history if the main file arrives
>   before the sidecar.
>
> Proceed only on an explicit yes; otherwise set `blocked` with "awaiting sign-off". (The
> user chose on 2026-11-23 to plan this but gate it.)

## Problem
Every autosave writes the whole embedded history back into the document file. Measured by
reading:
- `saveDocument` (`src/lib/FileSystem.js:232-283`) carries `versions` forward and appends
  checkpoint entries **inline** (`:248-256`).
- Up to 200 entries are kept (`versionStore.js:25`).
- Inferred: about 2.5 MB written per save at 10k words and 20 versions.

Current routing:
- `readVersionStore` (`versionStore.js:196-218`) uses embedded history when it is
  non-empty, otherwise the sidecar when it is non-empty, otherwise `'embedded'`
  (`:217`, "start embedding").
- Manual snapshots and restore checkpoints go through `appendVersionEntry` (`:236-250`)
  and `writeVersionStore`.
- The autosave checkpoint bypasses that routing.
- File rename, move and delete already carry the sidecar (`relocateSidecar`,
  `FileSystem.js:646`, called at `:679`, `:760`, `:799`, for `type === 'file'`).

## Change
JS and the Rust twin together, so parity stays green.
1. `readVersionStore`: when there is no embedded history and no sidecar, return
   `{ store: 'sidecar', versions: [] }` for text docs instead of `'embedded'`.
2. `saveDocument`, when `_appendVersion` is set:
   - If the file has non-empty embedded `versions`, append inline exactly as today.
   - Otherwise append through `pushVersionEntry` + `writeSidecarVersions` under the same
     lock. The doc lock is already held, and the helper must not take it again.
   - Never write a `versions` key into a file that had none or an empty one.
3. Rust: mirror both changes in `store/version_io.rs` and `store/documents.rs`, with
   parity cases in `tests/parity/cases/`.
- Expected size is about 250 lines. If it passes 400, the Rust twin plus parity becomes
  24a-ii, and JS and Rust land in back-to-back commits within one session, so parity is
  never red on main.

## Contract
- Unchanged where history exists: for a fixture doc with embedded history, a scripted
  save/checkpoint/snapshot sequence produces **byte-identical** files to main's code.
  Keep the old bodies as a test oracle.
- New documents: for a fresh doc, after save, checkpoint, snapshot and restore checkpoint:
  - The main file has no `versions` key.
  - The sidecar list deep-equals what main's code would have embedded.
  - The History panel's list (`listVersions` or equivalent) is identical.
- Bytes written per steady-state autosave, counted by the stub, for a fresh doc after 20
  checkpoints: about the content size, instead of content plus history.
- Older-build compatibility: run main's `readVersionStore` on a file written by the new
  code. It lists the same versions, because its sidecar fallback reads them.
- Parity: new cases pass, and breaking the Rust side once makes them fail.
- No-regression: `npm run check`, `npm run build`, `npm run check:rust`,
  `cd src-tauri && cargo build -q --workspace`, and
  `perf.mjs ab all --prod --base main` exits 0.

## Risks
- "Close a document before renaming, moving or deleting it": the doc lock is
  non-reentrant.
- The parity table: FileSystem.js and versionStore.js are mirrored.
- Fixtures only.

## Depends on
03, user sign-off
