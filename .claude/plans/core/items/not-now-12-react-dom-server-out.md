# 12 · Take react-dom/server out of the startup bundle

## Problem
Measured: react-dom/server ships in the eager set, about 55 KB gz, with **both** the legacy
and modern server builds (194 KB raw). Two imports pull it in:
- `src/ui/iconElement.js:6`. It needs only an `<Icon>`'s SVG markup, cached as a template
  (`:15-23`). Its callers are node views built while TipTap mounts, which can happen inside
  React effects: ConversationTile.js:211, ResizableImage.js:17, HiddenText.js:112 and
  citationPopover.js:75. citationPopover uses **size 12**.
- `src/map/mapExport.js:13`, through `ExportMapDialog.jsx:22`. Export is a user action.

## Change
- iconElement.js: build the SVG element **without React**, from item 13's path data
  (`iconPaths.js`). Use `document.createElementNS` with exactly the attributes `Icon.jsx`
  renders, keep the same `Map` cache, and clone it on return. No `flushSync` and no root,
  so it is safe inside effects (evaluator round 1).
- mapExport.js: do `const { renderToStaticMarkup } = await import('react-dom/server')`
  inside the export function, making it async where needed. Its callers already await the
  export.
- Idle preload: when a map document opens, start `import('react-dom/server')` in
  `requestIdleCallback`, so the first export doesn't pay for it. Export is only reachable
  from an open map.
- Afterwards, `rg -n "react-dom/server" src` shows only the dynamic import.

## Contract
- Bundle: `perf.mjs bundle --find renderToStaticMarkup` lists no eager chunk, and eager gz
  falls by at least 45 KB.
- Markup identity:
  - Before the change, capture `iconElement(name, {size, active}).outerHTML` on main for
    every name in `ICONS` × sizes {12, 16, 20} × active {true, false}.
  - After it, a test asserts the same output with attributes sorted. This is a full
    attribute comparison, not just geometry.
- In context: a suite mounts an editor containing a conversation tile, a resizable image, a
  hidden-text node and a citation popover. The icon elements they insert are non-empty and
  equal to the fixture.
- Map export: the SVG output for a seeded mock map is byte-identical to a fixture captured
  on main, and `perf.mjs ab firstuse-mapexport --prod --base main` shows no significant regression
  at `--after 0` or `--after 3000` (item 01d).
- No-regression: `npm test -- icons ui maps <others from affected>`,
  `perf.mjs ab all --prod --base main` exits 0, plus `npm run check` and `npm run build`.

## Risks
"Pass mutable state as an accessor": node views call iconElement at build time, which is
unchanged.

## Depends on
01d, 13
