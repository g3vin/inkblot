# 05 · Stop re-rendering the whole toolbar on every keystroke

## Problem
Measured, P1, on the dev build. Typing in the 20k-word mock doc at 4x CPU spends 1,833 of
7,264 ms of the profile in the toolbar subtree:
- `ToolbarHost.jsx:259`: the `pageNodes` useMemo.
- `ToolbarHost.jsx:272`: `shown.map`, which renders every ToolbarItem, hidden pages
  included.
- It produces 53 long tasks over 51 keys (worst 116 ms), and keydown→paint p95 is 153.7 ms.
- The same subtree tops canvas creation (217 ms), project open (227 ms) and long-doc open
  (77 ms).

The cause, verified by reading:
- `publishToolbarState` (`src/bridge/surface.ts:521-525`) pushes a fresh
  `readToolbarState(...)` object every frame.
- `createCoalescer` (`src/bridge/coalesce.ts:63-85`) has no equality check.
- `useLatestBridgeState` (`src/bridge/useBridge.ts:92-96`) calls `setBox` on every
  delivery, so `toolbarContext.js:37-52` rebuilds `ctx` and the memo is invalidated.
- `readToolbarState`'s fields (`readState.ts:197-211`) don't change on a plain keystroke.

## Change
- In `publishToolbarState`, push only when the state differs from the last pushed one. Use
  a field-wise deep equality, `toolbarStateEqual`, placed next to `readToolbarState`.
  Payloads are JSON-safe, so the comparison is exact.
- Pin the comparison to the state shape: a test asserts its key set equals
  `readToolbarState`'s full key set, so a new field can't escape it.
- Reset "last" when the active editor or target changes.
- Leave the coalescer unchanged.
- Memoizing `ToolbarItem` would be a separate, later commit, done only if the profile
  still shows it.

## Contract
- Primary, on the production build, against main:
  - `perf.mjs ab typing --prod --base main --throttle 4` shows the long-task count and
    keydown→paint p95 **better** at p < 0.05 (Holm-corrected).
  - `perf.mjs ab typing --prod --base main --throttle 1` shows no significant regression.
  - The dev figures (53 long tasks, 153.7 ms) are context, not targets.
- Behaviour, as new assertions in the bridge or toolbar suite:
  - A plain character publishes no `toolbarState`.
  - Toggling bold, changing block type, and flipping undo availability each publish
    exactly once.
  - A pane switch publishes.
  - `npm test -- toolbar bridge editor` passes.
- No-regression: `perf.mjs ab all --prod --base main` exits 0, plus `npm run check` and
  `npm run build`.

## Risks
- `.claude/rules/bridge.md`: coalesce only whole-state events, and the chrome keeps no
  second copy. The dedupe is surface-side, and the chrome still renders the latest event.
- "Pass mutable state as an accessor": cache the published value, never the editor.

## Depends on
01c
