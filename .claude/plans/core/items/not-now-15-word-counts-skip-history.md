# 15 · Project word counts skip version history (text documents)

## Problem
Measured by reading. `project_word_counts` (`src-tauri/src/stats_commands.rs:193-210`)
reads and parses every document into a full `serde_json::Value`, including the embedded
version history.
- It runs for every deadline on each stats refresh (`src/stats/runtime.js:295`).
- At 200 versions, a 10k-word text document is about 25 MB of JSON built into a `Value`
  (Inferred).
- The counting itself is `count_document` (`inkblot-core` `stats.rs:550-566`), which
  branches on kind: canvas, map and timeline read fields other than `content`.

## Change
- For **text documents only**, deserialize into
  `struct TextCountOnly { #[serde(default)] content: serde_json::Value }`. serde skips
  `versions` and every other field as `IgnoredAny`, without building them.
- Pass it to the same text-counting function `count_document` uses for text today. Read
  that branch first and match its input exactly.
- Canvas, map and timeline keep today's full `Value` path, unchanged.
- The logic lives in inkblot-core, not in the command wrapper (rust.md).
- Is there a JS twin? Check whether the counter has a `Mirrors:` line. If it does, run
  `npm run parity`.

## Contract
- Equality: a cargo test in inkblot-core counts generated documents with the old path and
  the new one, and the counts are identical. `showcase/fixtures/` holds no project
  documents, so all of these are generated:
  - text documents with 0, 20 and 200 versions, including lists, tables and CJK
  - canvas, map and timeline documents, which go through the old path; asserted unchanged
- Speed: an `#[ignore]` test, `cargo test -p inkblot-core --release -- --ignored
  word_counts_speed`, times 50 interleaved runs of old and new on a 10k-word, 200-version
  text document. The new median is at most 20% of the old one.
- No-regression: `npm run check:rust`, `cd src-tauri && cargo build -q --workspace`,
  `npm run check` and `npm run build`.

## Risks
- The parity table, if the counter is mirrored.
- The serde_json `float_roundtrip` feature stays on.

## Depends on
—
