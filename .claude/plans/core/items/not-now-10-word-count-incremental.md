# 10 · Word count in time proportional to the edit, not the document

## Problem
Measured. `countEditorWords` (`src/lib/wordCount.ts:47-56`) caches per document version.
Each edit creates a new version, which runs `countWords(editor.getText())` over the
**whole** document.
- It is called on each `docChanged` (`src/bridge/surface.ts:249`) and by the badge, the
  stats and the running heads.
- On the 20k-word mock doc at 4x CPU it costs about 2.5 ms per keystroke, growing
  linearly with document length.

`editor.getText()` uses TipTap's `getTextBetween` with the schema's `textSerializers` and a
`\n\n` block separator. Atom nodes that render text (citations, hard breaks, name tags)
contribute through their serializers.

## Change
- Count per **top-level block**, memoised in a `WeakMap<Node, number>` keyed by the
  immutable ProseMirror node.
- Each block's text comes from `getTextBetween(block, {from: 0, to: block.content.size},
  {blockSeparator: '\n\n', textSerializers})`. `textSerializers` comes from
  `getTextSerializersFromSchema(editor.schema)` and is cached per schema. That is exactly
  what `getText` does for the whole document.
- A **top-level atom** (Bibliography, `Bibliography.js:74-75`; PageBreak,
  `PageBreak.js:25-26`; any other block atom in `editorExtensions.js`) has no content
  range. Call its own `textSerializers[node.type.name]` directly, the way `getText`
  does when it meets the node.
- The total is the sum over blocks, joined as `getText` joins them.
- This is equal only if no word crosses a block boundary. The separator `\n\n` is a
  boundary for `countWords`: **verify that first**, and drop the item if it isn't.
- Keep the per-version `counted` cache in front.

## Contract
- **Equality oracle:** a new test in the suite covering wordCount.ts (`npm run affected`).
  - It builds an editor with the **app's full extension set**, imported rather than copied
    from the list the editor uses.
  - It generates documents with paragraphs, headings, lists, tables, blockquotes, CJK,
    hyphenation, empty blocks, hard breaks, citations, name tags and every atom with a
    text serializer.
    - It lists those atoms with
      `Object.keys(getTextSerializersFromSchema(schema))`.
    - It fails if any of them is missing from the generator.
  - Across 1,000 seeded random edit transactions per document, it asserts
    `countEditorWords(editor) === countWords(editor.getText())` after every transaction.
- **Cold count is not slower, asserted:** on fresh caches, a full count of the 20k-word
  document, 50 interleaved runs per path (new path vs `countWords(getText())`). A one-sided
  Mann-Whitney U ("new slower") gives p ≥ 0.05. No tolerance band. This covers first open, paste over all,
  replace-all and a large undo.
- **Speed, asserted:** in the same test, on a generated 20k-word document, the median of
  200 single-character edits on the new path is ≤25% of the old path's median. Both are
  timed in-process and interleaved.
- No-regression: `npm test -- <suites from npm run affected>` (stats, editor), plus
  `npm run check` and `npm run build`.
- Once 01c is done, `perf.mjs ab typing,docopen,heap --prod --base main --throttle 4` exits 0.

## Risks
None from the list.

## Depends on
—
