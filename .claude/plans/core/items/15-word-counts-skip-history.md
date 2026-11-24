# 15 · Project word counts skip version history (text documents)

## Problem
Measured by reading. `project_word_counts` (`src-tauri/src/stats_commands.rs:193-210`)
parses every document into a full `serde_json::Value`, embedded version history included.
- It runs for every deadline on each stats refresh (`src/stats/runtime.js:295`).
- At 200 versions, a 10k-word text document is about 25 MB of JSON built into a `Value`
  (Inferred).
- `count_document` (`src-tauri/crates/inkblot-core/src/store/stats.rs:550-566`) branches
  by kind:
  - canvas, map and timeline read other fields;
  - text reads `raw["content"]`.

## Change
- For **text documents only**, parse in two steps so the result never differs from today:
  1. If the first non-whitespace byte is not `{`, go straight to the old path. A derived
     struct would also accept a JSON array by position, and `[{"type":"text",…}]` would
     count where today it counts 0.
  2. Otherwise, deserialize into `TextCountOnly { content: Value }` with a hand-written
     `Deserialize` whose visitor implements **only** `visit_map`. It reads `content`,
     defaults to `Null` when the key is absent, errors on a duplicate key, and checks
     every other key as a full parse would, then drops it (see Speed).
  3. If that deserialization **fails for any reason** (top-level array, string, number,
     duplicate `content` key, invalid JSON), fall back to today's full `Value` path for
     that document. The Ok/Err outcome and the count then match today exactly, and only
     the well-formed, common case gets faster.
- Canvas, map and timeline are unchanged.
- The logic lives in inkblot-core (rust.md).
- If the counter has a `Mirrors:` twin, run `npm run parity`.

## Contract
- **Equality**, a cargo test in inkblot-core. The old path stays in the test as an
  oracle. Each case must give the same `Result` variant and the same count, or the same
  error kind. All cases are generated; `showcase/fixtures` holds no documents.
  - Text docs with 0, 20 and 200 versions, including lists, tables and CJK.
  - Canvas, map and timeline docs.
  - Malformed inputs:
    - an empty top-level array
    - `[{"type":"text","text":"hi"}]` and other non-empty arrays whose first element
      holds text
    - a top-level string
    - a number
    - an empty file
    - invalid JSON
    - a duplicate `content` key
    - `content: null`
    - `content` as a string
- **Speed:** an `#[ignore]` test (`cargo test -p inkblot-core --release -- --ignored
  word_counts_speed`) runs 50 old and new parses, interleaved, on a 10k-word,
  200-version text document. The new median is ≤40% of the old one.
  - Re-planned with the user's sign-off (attempt 1): the original ≤20% can't be met
    together with error equality. Every byte of history must still be validated, and
    measured on this fixture that floor is about 32% even with `IgnoredAny`, which
    checks too little to use (it takes `1e400` and nesting past 128).
  - Other keys are checked by a `deserialize_any` visitor that drops each value, not
    `IgnoredAny`, so the narrow parse refuses exactly what a full parse refuses.
- No-regression: `npm run check:rust`, `cd src-tauri && cargo build -q --workspace`,
  `npm run check` and `npm run build`.

## Risks
- The parity table, if the counter is mirrored.
- The serde_json `float_roundtrip` feature stays on.

## Depends on
—
