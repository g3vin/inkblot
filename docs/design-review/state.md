# Design review — state

Where the design review loop stands. The loop is how DESIGN.md changes deliberately
(DESIGN.md §16): audit a pattern family, prototype options behind a dev-only variant
switch, the design lead picks, then one implementation replaces the rest. Picks are
logged in [decisions.md](decisions.md); the audit is [audit.md](audit.md).

## The control

| | |
| --- | --- |
| **Control sha** | The merge of `chore/capture-tooling` into `main` (captured at `b40eaf8`, its head; its only `src/` change marks the globe once its surface is drawn) |
| **Captured** | 2026-12-14 |
| **Surfaces** | 94 in [`design-review/surfaces.json`](../../design-review/surfaces.json) |
| **Screenshots** | 543 (light, dark and midnight × desktop 1400×900 and iPad 820×1180), 0 failed |
| **Repeatable** | Two captures of the same sha, `compare.mjs control4 control5 --strict`: 543 of 543 identical. Each screenshot waits for running pop-up animations to finish, so a busy machine can't catch one mid-animation |
| **Menus** | 15 menu surfaces: 12 native ones saved as JSON item lists, 3 in-page ones screenshotted |
| **Measurements** | `measure.json`: 27 overlays, 40 element probes, 0 failed (the probe of the new tab's floating capsule went with the capsule) |
| **Tooling** | `scripts/dev/capture.mjs`, `measure.mjs`, `compare.mjs`, `surfaces.mjs`, `tauri-mock.js`; `playwright-core` (1.64.1, the version of CI's Playwright image), `pixelmatch` and `pngjs` are dev dependencies |

Rounds 01 to 03b merged on 2026-10-23, so the control is `main` again. Before this
capture, 10 surfaces no longer opened, because the UI had moved on since the October
control: the toolbar's » became pages (2026-10-30), the landing page became piles of
paper, tabs were removed, and colour choices became the ink wheel. Their steps now do
what a writer does today (`toolbarPage` turns the toolbar to the page holding a button;
the New tab surface shows New document's draft), and `toolbar-read-aloud-clicked` is
retired: it guarded a pop-up opened from », which no longer exists. The iPad captures
also found the toolbar unusable at 820px with both sidebars docked; `fix/toolbar-narrow`
makes sidebars hover below 1000px (DESIGN.md §6), and a `reveal` step brings a hidden
sidebar up before a surface acts in it.

Screenshots and measurements aren't committed (`design-review/out/` is ignored).
Rebuild them from the sha:

```bash
npm ci
npx playwright-core install chromium-headless-shell   # once
npm run dev &
node scripts/dev/capture.mjs --run control
node scripts/dev/measure.mjs --run control
```

A run fixes the clock, seeds `Math.random` (maps draw their stars and galaxies from
it), asks for reduced motion, hides the caret and blocks off-site requests. Every
surface × theme × viewport starts from a fresh page. Midnight is a stored choice over
the dark colour scheme, so a midnight page is seeded with that preference. WebGL views
can antialias a few pixels differently between runs, which is why `compare.mjs` has a
`--noise` floor (0.005% by default). Run captures on a quiet machine: under heavy load
(another session's perf runs, or the Mac sleeping) steps time out, and a timed-out step
reads as a failure.

## Visual check in CI

CI's `visual` job captures every surface at the base and at the head in the Playwright
image (Chromium only, sharded by theme × viewport), then runs `compare.mjs base head --strict
--intended …`. The base is a PR's base sha, a manual run's `base` input, or else the
head's parent; its capture uses the base's own scripts and is cached by its sha. The
diff board (before, after and diff of each changed screenshot) is the `visual-diff`
artifact, and its summary is on the run's page.

A screenshot taken under load can catch a page a moment early, so a capture job retakes
both sides of each screenshot that changed, up to twice, and keeps the retakes: a change
counts only if it persists. The summary says how many were retaken and which settled
("Retaken: 3, settled: 1 (…)"); a surface that settles often has a step to fix, by waiting
for a real condition (`waitFor`) rather than for longer.

Every screenshot the head's catalogue expects (`capture.mjs --shots`) must exist after
the retakes: one the head lacks is listed as **uncaptured** in the report and fails the
job whatever `visual-intended.txt` says, so a surface that times out on both sides is
never silently skipped. A step that waits on slow work gets a `timeout` that fits it
(map-planet's globe surface is generated on the CPU and takes tens of seconds on a busy
runner). The base is cached only when every one of its screenshots was captured.

The job fails when a surface changed (or gained or lost a screenshot) and the change
doesn't list it in [`design-review/visual-intended.txt`](../../design-review/visual-intended.txt):
one surface id or glob per line, `#` for the reason. Only the lines the change adds
count, so an old line never excuses a later change and the file never needs clearing.

## Accessibility check in CI

CI's `a11y-scan` shards (the visual job's theme × viewport) open every surface at the head
as the capture does and run axe-core's WCAG 2.2 A and AA rules (`scripts/dev/a11y.mjs`).
The `a11y` job merges the scans and fails when a screenshot's failing elements under any
rule rise above [`scripts/a11y-baseline.json`](../../scripts/a11y-baseline.json), or a
screenshot wasn't scanned. Counts may only fall: when the job reports some fell, lock them
in from that run's `a11y-*` artifacts with `node scripts/dev/a11y.mjs --check <files…>
--update-baseline` (CI's Linux counts are the record). Each failing element's selector is in
the artifact, under `targets`.

## Task scripts in CI

CI's `tasks` job runs the task scripts in `tests/tasks/` (`scripts/dev/tasks.mjs`): a
writer's job done step by step on `/?mock`, finding controls by role and name as a screen
reader would, in WebKit (for WKWebView and WebKitGTK) and Chromium (for WebView2 and
Android's WebView), once by pointer and once by keyboard alone, where `t.click` throws and
the page refuses pointer input. It fails when a step fails, the page logs an error, or
pointer input reaches the page in keyboard mode. The table is on the run's page and the
runs are the `tasks` artifact. A task that can't yet be done by keyboard says why
(`export const keyboard = '…'`) and is reported as skipped: that reason is an
accessibility finding to fix, not a pass.

## Coverage

Everything in `surfaces.json`, by the family it's filed under (the audit regroups
them):

- **modal** (18): New project, Customize toolbar, Customize inspector layout, Rename a
  Book part, Folder types, Page setup, Author details, the eight Settings panes, Help
  (and Help filtered to nothing) and Export map.
- **menu** (15): three in-page `Menu`s are screenshotted (More table tools, More typeset
  options, Work on). The twelve native ones are saved as JSON: New project options, the
  project, document, editor, toolbar and inspector-header right-click menus, New…,
  Alignment, Typeset Insert, Export (Print & export), the Typeset toolbar's Export and
  the map toolbar's Zoom.
- **editor** (14): text, scrolled, a selection, a new document, a new document's draft,
  split, focus mode, page view, both sidebars hidden, screenplay, locked, conversation
  tile, bubble paragraph, and renaming in the tree.
- **panel** (10): Files, Book, the inspector tabs (Clipboard, Notes, Timeline,
  References, History, Stats), History in the Typeset layout, and References opened by
  Insert citation. The Workbench is the default tab, so it shows in the editor shots.
- **popover** (9): Table cell fill and the canvas card colour (both the ink wheel), Read
  aloud options, the footnote editor, the sidebar search, project search, Print options,
  Go to page and the e-book Reader options.
- **map** (6): the setup chooser, a blank sheet, the Earth, a planet, a star system and a
  galaxy.
- **toolbar** (5): the find bar, find with replace, the table toolbar, the toolbar
  turned to its second page, and the timer capsule.
- **print** (4): Typeset, Print & export, the e-book preview and spreads.
- **empty-state** (3): a project with no documents, no document chosen, and the palette
  with no results. Panels' own empty states are in their panel shots.
- **card** (2), **palette** (2), **canvas** (2), **confirmation** (1, Remove from the
  Book), **landing** (1), **toast** (1, the update banner), **timeline** (1).

### What the mock can't show

These are listed in `surfaces.json` → `unreachable`. In short:

- **Native menus** are drawn by the OS. Their item lists are captured as JSON, so their
  copy can be audited, but not their look.
- **Confirmations** other than Remove from the Book use the native dialog plugin or
  `window.confirm`. The audit reads their copy from source.
- **Print and export** hand off to the system panels.
- **Detached windows, dictation, read aloud, Workbench lookups, Pinterest, link
  previews, online map tiles and satellite pictures** need the Rust side, models or the
  network. So does the Online maps dialog, and the Timer complete sheet needs a timer to
  run out.
- **Gestures and drags**: trackpad panel swiping, drag ghosts and the traffic lights.

The iPad viewport renders with an iPad user agent and touch, so `data-platform="ios"`
and its glass are on, and both sidebars hover rather than dock. Seven surfaces are
desktop only: the toolbar right-click menu, Spreads, Typeset Insert, the Typeset
toolbar's Export, the map's Zoom and the canvas card colour (their buttons don't fit the
narrow toolbar), and Both sidebars hidden (at 820px that is the editor surface itself).

## Audit

Done 2026-10-20: [audit.md](audit.md), and the board `design-review/out/audit.html`
(rebuilt from the control run). Twelve families scored. The order of rounds, confirmed
by the design lead on 2026-10-20:

1. Modals: shell and behaviour
2. Pop-ups
3. Toolbars and capsules
4. Panels (with the map and timeline's in-card inspector)
5. List rows and empty states
6. Confirmations, toasts and errors
7. Copy and naming
8. Cards, then forms

## Rounds

| Round | Family | State |
| --- | --- | --- |
| [01](rounds/01-modals.md) | Modals: shell and behaviour | Merged 2026-10-23 ([PR #79](https://github.com/g3vin/inkblot/pull/79), `7a04be2`): 1B, 2C, 3C, 4C, 5B, 6C |
| [02](rounds/02-popups.md) | Pop-ups: shell and behaviour | Merged 2026-10-23 ([PR #80](https://github.com/g3vin/inkblot/pull/80), `02d4a2d`): 1B, 2C, 3C, 4C, 5C |
| [02b](rounds/02b-menus.md) | Pop-ups: menus (native vs in-page, », a pop-up from a pop-up, the command palette) | Merged 2026-10-23 ([PR #84](https://github.com/g3vin/inkblot/pull/84), `581cf0c`): 1B, 2B, 3D, 4B |
| [03](rounds/03-toolbars.md) | Toolbars and capsules (the timeline's tools, the card toolbar's buttons, capsules, the find bar) | Merged 2026-10-23 ([PR #86](https://github.com/g3vin/inkblot/pull/86), `b6b2ca5`): 1B, 2B, 3B, 4C |
| [03b](rounds/03b-dynamic-toolbar.md) | The dynamic toolbar: a toolbar button's pop-up opens in the toolbar, as find does; the » glyph. Asked for by the design lead on 2026-10-22. Reopens 02b.2 (» as a list) and 02b.3 (a pop-up opened inside a pop-up) | Merged 2026-10-23 ([PR #115](https://github.com/g3vin/inkblot/pull/115), `3569189`): 1C, 2D, 3B, 4B. The » itself later became toolbar pages (2026-10-30) |

The design lead confirmed the order above on 2026-10-20.

**Next step:** round 04, panels (with the map and timeline's in-card inspector), from
this control. It is the quality program's front 2 (`.claude/plans/program/`), which
starts in Wave 2.
