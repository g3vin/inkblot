# 14 · Canvas and timeline panes load like the map pane

## Problem
Measured: creating a canvas or a timeline in the mock loads **zero** new modules, so both
are in the startup graph. That is about 18 KB gz for canvas (57 KB raw) and 20 KB gz for
timeline (47 KB raw).
- `src/components/EditorCanvas.jsx:36` and `:37` import CanvasPane and TimelinePane
  statically.
- `TimelineSurface.jsx:38` also pulls in MapPanelView.
- The map pane is already lazy (`EditorCanvas.jsx:69`, `LazyMapPane`).

## Change
- `LazyCanvasPane` and `LazyTimelinePane`, built exactly like `LazyMapPane`.
- Start both imports when the project opens (in parallel with project load), not at idle,
  so they are ready before any tab can be clicked.
- If the restored tab is a canvas or timeline, the reveal gate already waits for it,
  through the same ready path as the map pane.
- Pure models in `src/lib/canvas*.js` and `src/lib/timeline/` stay eager where the file
  tree, search or stats use them. Check with
  `rg -n "from '\.\./(canvas|timeline)" src/components src/bridge src/lib`.

## Contract
- Bundle: eager gz falls by at least 30 KB.
- **No significant regression** in any of the following; if one can't be met, set the item
  `blocked` with the numbers:
  - `perf.mjs ab firstuse-canvas --prod --base main --throttle 4` and
    `firstuse-timeline`, at both `--after` values.
  - `ab views` (reopen).
  - `ab project --restore-tab canvas` and `--restore-tab timeline` (time to reveal).
  - `ab load` and `ab project`.
- Behaviour:
  - The canvas, timeline and reveal suites pass.
  - New: a project restoring a canvas tab reveals only after the canvas pane has mounted.
- No-regression: `perf.mjs ab all --prod --base main` exits 0, plus `npm run check` and
  `npm run build`.

## Risks
- "Mount it or it's untested".
- The reveal gate.
- Timeline is a Known gap, so change only when it loads.

## Depends on
01d
