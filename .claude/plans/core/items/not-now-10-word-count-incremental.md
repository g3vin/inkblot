# 10 · Word count in time proportional to the edit, not the document

## Problem
Measured. `countEditorWords` (`src/lib/wordCount.ts:46`) walks the whole document. In a
20k-word doc at 4x CPU that is about 2.5 ms per keystroke, and it grows linearly with
document length. It is called from `src/hooks/useEditorWordCount.js` (debounced at `:102`
and `:134`). For a 100k-word manuscript it extrapolates to about 12 ms per run on a
low-end machine (Inferred).

## Change
- ProseMirror nodes are immutable and shared across states. Memoise the per-block count in
  a module-level `WeakMap<Node, number>` inside wordCount.ts: count each top-level block
  once, and sum the blocks.
- An edit creates new nodes only along the changed path, so a keystroke recounts one
  paragraph.
- The total must be **identical** to today's for every document. Word boundaries never
  cross blocks: confirm by reading how countEditorWords joins block text, with the
  separator it uses. If they *can* cross, keep the cache at a level where they can't, or
  drop this item.
- No change to the debounce or to callers.

## Contract
- Equality, mechanical:
  - A new test in the suite covering wordCount.ts runs over generated documents
    (`showcase/fixtures/` holds no project documents, so all are generated): random paragraphs, lists, tables,
    CJK, hyphenation, empty blocks.
  - Through 1,000 random edit transactions on each, it asserts that the memoised count ===
    the old whole-walk count. Keep the old function in the test as the oracle.
- Metric: a micro-benchmark in the same test file (logged, not asserted) or
  `node scripts/dev/perf.mjs typing --throttle 4`. Word-count self time per key falls by
  at least 80% on the 20k-word doc.
- No-regression: `npm test -- <suites from npm run affected>` (stats, editor), heap scenario
  (`perf.mjs ab heap --base main`): no significant growth (WeakMap entries die with old nodes),
  `npm run check`, `npm run build`.

## Risks
None listed. Watch the CJK and segmenter path: if `Intl.Segmenter` is used per block, the
per-block cache is fine.

## Depends on
01c
