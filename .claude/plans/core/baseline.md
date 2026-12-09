# Core health baseline

Measured 2026-11-23 on `main` at bb32f28 (macOS, Apple Silicon, 14 cores, warm caches).
Every later change is judged against these numbers. Measured = run or timed; Inferred =
argued from code. Only the `/?mock` page, fixtures and test stubs were used. No writer data.

The runtime numbers below were taken with a throwaway harness, since ported to
`scripts/dev/perf.mjs` (item 01a; see "Harness baseline (dev)" for its own numbers).
`harness/per-suite.sh` remains until item 22.

## Summary

| Front | Headline number |
|---|---|
| Startup | DOMContentLoaded 912 ms (1x) / 3320 ms (4x), dev build; eager JS 1.35 MB gz (prod build) |
| Typing | long doc keydown→paint p95 41.9 ms (1x) / 153.7 ms (4x); 53 long tasks per 51 keys at 4x, toolbar re-render is 25% of profile |
| Scrolling | p95 16.7 ms frame, 1 frame > 20 ms (1x): healthy |
| Memory | 119→121.7 MB over 20 open/close cycles, flat DOM/listeners: no leak found |
| Autosave I/O | whole file incl. up to 200 embedded versions read+written every 800 ms save (Inferred 5 MB at 10k words / 20 versions) |
| Bundle | JS 2.32 MB gz total, 1.35 MB gz eager; compromise, phosphor weights, citeproc, print, react-dom/server eager |
| Binary | release 46 MB, no [profile.release] tuning; target/debug 70 GB on disk |
| Build/check | `npm run check` FAILS on clean main at lint:unused (19.6 s); full projected ~77.5 s; npm test 48.5 s; check:rust ~111 s |
| Tests | 1 flaky (spaceswipe), 2 order-dependent (print, typeset fail alone) |
| Agent | ~2.3k tok auto-loaded at start (cheap); pre-bash hook false positives (3 hit in this run); no guard on generated files; 3 doc drifts |

## Gaps (not measured, with reason)

- Production-build runtime: `?mock` only exists in the dev build (main.jsx:31). Every React number above is inflated by dev mode and StrictMode.
- Desktop launch time, real WebKit/WebView2 rendering, real plugin-fs IPC latency: running the desktop app is not allowed in this task.
- Real document sizes and version counts: these are private, so autosave byte figures are estimates from mock shapes.
- Whether tokenizers `onig` and ort `tracing` are needed: settings deny reading the tokenizer JSON, so this needs a build test.
- Unused CSS: needs a coverage run.
- Cold-cache cargo and vite builds were not measured.

## Runtime, web page (general-purpose; /?mock on the Vite DEV build, React dev + StrictMode, headless Chromium 1400x900; harness in harness/)
Seed: "Long chapter" 20,001 words / 250 paragraphs + Extra 00-09 via window.__ibMockSeed (scripts/dev/tauri-mock.js:39). p50/p95, n=20 unless noted. All Measured.

| metric | 1x | 4x CPU |
|---|---|---|
| DOMContentLoaded | 912 / 945 | 3320 / 3422 |
| nav -> landing | 984 / 1019 | 3615 / 3726 |
| project open (dblclick -> file list) | 880 / 895 | 3001 / 3273 |
| doc open, click -> editable (Chapter one) | 199 / 224 | 814 / 885 |
| nav -> focused contenteditable (incl. Playwright waits) | 4222 / 4334 | 9400 / 9888 |
| long tasks per cold load: count / worst | 4 / 704 | 13-14 / 2932 |
| long doc open: ready / LT worst / LT total | 226 / 331 / 501 | 1043 / 684 / 1120 |
| keydown -> after next paint, long doc (n=51) | 15.1 / 41.9, max 55 | 22.3 / 153.7, max 186 |
| keydown -> rAF (n=51) | 8.4 / 16.4 | 10.7 / 83.7 |
| interactions >= 16 ms / max (event timing) | 24 of 51 / 32 | 51 of 51 / 120 |
| long tasks while typing 51 keys | 0 | 53, worst 116, total 3594 |
| scroll 240 frames x 40 px: p95 / >20 / >50 / max | 16.7 / 1 / 0 / 33 | 16.8 / 2 / 1 / 117 |
| new canvas: Enter -> surface / LT worst; reopen | 131 / 125; 102 | 607 / 499; 339 |
| new timeline | 133 / 126; 92 | 638 / 555; 375 |
| new map (setup card) | 264 / 97; 111 | 741 / 448; 389 |
| back to editor from map | 162 (LT 108) | 590 (LT 368) |

- Heap after GC (1x): 119.1 MB start, 121.1 after 10 open/close cycles, 121.7 after 20 (203 then 69 KB/cycle: levelling, warm-up, not a leak). DOM nodes 789 -> 799 -> 799; JS listeners 929 flat; window listeners 162.
- Idle 10 s focused editor: 0 rAF, TaskDuration 132 ms, ScriptDuration 4.6 ms, 0 layouts, 602 style recalcs (~60/s) from `text-caret-blink` infinite animation (Editor.prose.css:43). 2 Hz lag sampler diagnostics/perf.ts:63; 1 Hz setInterval stats/runtime.js:130 that always calls changed() (:149-152). ~1.3% CPU at 1x.
- Lazy: only map (EditorCanvas.jsx:69 LazyMapPane, 48 modules on first map). Canvas and timeline load 0 new modules (in startup graph).

Hot spots (CPU profiles at 4x, source-mapped):
1. P1 Measured: toolbar re-renders every keystroke. ToolbarHost.jsx:259 (pageNodes useMemo), :272 (shown.map -> every ToolbarItem incl. hidden pages). 1833 of 7264 ms of the typing profile; source of the 53 long tasks at 4x. Cause (Inferred): surface.ts:521-525 publishes a fresh readToolbarState object every frame; coalesce.ts:80 has no equality check; useLatestBridgeState (useBridge.ts:92-96) setBox on every push; toolbarContext.js:37-52 rebuilds ctx -> memo invalidated. Same subtree tops canvas creation (217 ms), project open (227), long-doc open (77).
2. P1 Measured: citeproc CSL engine built on project open with an EMPTY library: format.js:26-44 engineFor (new CSL.Engine) called from formatLibrary format.js:193-195 BEFORE the `if (!references.length) return`; triggered from useReferences.js:213. 856 ms inclusive at 4x (XmlJSON.getNodesByName 459 ms); LoAF 324 ms at 1x, 1.6-1.8 s at 4x.
3. P1 Measured (dev-skewed): main.jsx module eval LoAF 703 ms 1x / 2924 ms 4x; 1843 ms of that is top-level createElement in the @phosphor-icons/react barrel (src/ui/icons.js:211). Production tree-shakes part (Inferred). compromise evaluates at load (~170 ms self at 4x) because Workbench.jsx:10 -> SynonymTile.jsx:15 import it statically, defeating the lazy import in nameContext.ts:29.
4. P2: long-doc open 1120 ms LT at 4x but ~300 ms JS (rest is style/layout of 250 paragraphs, 47,484 px). useEditorDocCache.js:40/107 installEditorState 63-68 ms. countEditorWords (wordCount.ts:46) walks the whole doc per keystroke: ~2.5 ms/key at 4x on 20k words, linear in length.
5. P2: idle not fully idle (caret animation style recalcs; 1 Hz stats tick notifying all subscribers, LoAF 135-262 ms at 4x when coinciding with load).

GAPs: production build not measured (?mock exists only in dev, main.jsx:31); next run should be `vite build` + `vite preview` with tauri-mock.js injected via addInitScript as scripts/dev/surfaces.mjs does. Dev runtime (jsxDEV owner stacks 2577 ms self while typing) and StrictMode inflate React numbers. One run of 51 keys per throttle. Map ready-after-region unreliable. Real WebKit/Tauri webview, GPU, map filters not measured.

## Bundle (general-purpose, vite 8.3.5/rolldown; scratch build of same config, dist/ shell-denied)
- npm run build 0.80 s warm (Measured). JS 79 files 8.13 MB / 2.32 MB gz; CSS 446 KB / 86.6 KB gz; fonts 46 woff2 715 KB + 43 woff 570 KB; video 2.2 MB (each clip in webm AND mp4); stray .DS_Store copied from public/.
- EAGER (index.html entry + 30 modulepreloads + 2 CSS): 4.47 MB raw / 1.35 MB gz (Measured).
- Top chunks gz: platform.js 599 KB E (phosphor 558K raw, react-dom 402K, citeproc 372K, src/print 117K, extensions 106K, lodash 72K); index.js 364 KB E (components 472K raw, print 176K, hooks 91K, motion 124K, canvas 57K, timeline 47K); GlobeView 271 KB lazy; countries-50m 230 KB lazy; three-*.js 147 KB E = actually compromise; maplibre worker 144 KB lazy; FileSystem.js 109 KB E (prosemirror+tiptap core); starMeshes 97 KB lazy; index.css 61 KB E (2,105 rules, 50 @font-face, 21 KB data URIs).
- Lazy candidates (gz est):
  1 compromise ~147 KB: POSTile.jsx:8, SynonymTile.jsx:15 via Workbench.jsx:9-10 -> RightSidebar.jsx:27 -> EditorLayout.jsx:31 -> Editor.jsx:14.
  2 phosphor ~159 KB, ~100 KB saving: src/ui/icons.js:12-211 imports 199 icons from barrel; each def embeds all 6 weights, only Light+Fill used.
  3 citeproc ~106 KB: lib/references/format.js:14 reached from extensions/Citation.js:23, Bibliography.js:14, hooks/useReferences.js:23.
  4 src/print ~88 KB: EditorCanvas.jsx:54, EditorLayout.jsx:26-27 (-> useLayoutPrintActions.js:12 -> runExport.js:26 docx.ts), DigitalPreview.jsx:37.
  5 react-dom/server ~55 KB (legacy+modern builds): src/ui/iconElement.js:6 (via extensions/citationPopover.js:12), src/map/mapExport.js:13 (via ExportMapDialog.jsx:22).
  6 canvas ~18 KB (EditorCanvas.jsx:36), timeline ~20 KB (EditorCanvas.jsx:37; TimelineSurface.jsx:38 pulls MapPanelView). Pattern: LazyMapPane EditorCanvas.jsx:69.
  7 full lodash ~20 KB for 5 debounce imports (useEditorAutosave.js:20, useEditorWordCount.js:15, canvas/useCanvasDocument.js:14, ...).
  8 FocusModeOverlay/VersionComparePane EditorCanvas.jsx:50,52 ~10 KB; RightSidebar finishing/Stats/History RightSidebar.jsx:14,29 ~20 KB; lib/help.ts via ui/useNativeMenu.js:17 ~7 KB.
  9 framer-motion+motion-dom ~39 KB in 7 chrome files (likely stays).
  10 Dead dynamic imports (module is also modulepreloaded): FileTree.jsx:334, :371; editorMenu.js:271.
- Already lazy: GlobeView/maplibre, SpaceView/three, countries, CSL styles, pinterestScrape. Dev mock/showcase stripped (main.jsx:31,50).
- Dupes: none in bundle (Measured). lint:unused fails, 7 exports (same as ergonomics).
- Settings: no build.target, no polyfills, sourcemaps off, reportCompressedSize false; >500 kB chunk warning printed.
- GAPs: real dist/ not inspected (equivalent scratch build); unused CSS needs coverage run; parse/eval not measured; per-package gz by ratio.

## Rust and shell (general-purpose; rustc 1.93, 14-core M-series)
- Deps (Measured): 355 unique crates; inkblot 354, inkblot-models 232, inkblot-core 147 transitive. Heavy subtrees: tauri 210, reqwest 115, tokenizers 75, inkblot-dictation 47, font-kit 28, cpal 17, ort 13. 17 duplicated crates; only font-kit (dirs 6/7, core-graphics 0.23/0.25) and brotli 8/9 (reqwest compression vs tauri-utils) are in our control.
- Clean debug build (scratch target, --timings): 41 s wall, 596 units, 320 s CPU. Top: whisper-rs-sys build 17.6 s, objc2-foundation 12.2, tauri-utils 9.8+7.7, inkblot-core 8.6, inkblot 5.8, tokio 5.1, rustls 5.0. `cargo test --no-run` warm 11 s.
- Disk: repo src-tauri/target/debug 70 GB (Measured du); stale target/aarch64-apple-darwin/release/libinkblot_ffi.a 131 MB (Sep 26).
- Features: tauri `tray-icon` (src-tauri/Cargo.toml:77) appears unused. tokenizers default features (inkblot-models/Cargo.toml:29) bring progressbar/indicatif + esaxx_fast (training only). ort defaults (inkblot-models/Cargo.toml:26) download-binaries/copy-dylibs/tls-native/tracing; tracing probably unused. tokio not "full". reqwest rustls, cookies used (pinterest.rs:110). Keep serde_json float_roundtrip. Plugins fs/dialog/opener/notification + protocol-asset all used.
- Release profile: none set (opt 3, lto off, cgu 16, unwind, strip debuginfo). `cargo build --release -p inkblot` 69 s; binary 45,964,864 B (46 MB), ort+whisper statically linked; debug binary 89 MB.
- Startup (lib.rs:70-87): 4 plugins, 5 manage(Default); models lazy. diagnostics init (core diagnostics/mod.rs:105-160) small sync file I/O, prune Reports/Crashes (KEEP_FILES=100), est <5 ms (Inferred). trackpad::install, build_main. GAP: no wall-clock launch.
- AUTOSAVE (Measured by reading FileSystem.js:220-283, useEditorAutosave.js:29,111-126): every 800 ms after typing stops: plugin-fs mkdir + readTextFile(whole file) + JSON.parse + JSON.stringify + writeTextFile(whole file). Version history (contentJson+contentHtml+words per entry, cap 200 unnamed, versionStore.js:25) lives in the same file, appended only at the 15 s checkpoint (_appendVersion :82-89) but re-read and re-written on every 800 ms save (FileSystem.js:240-266). Inferred bytes per autosave (read+write): 1k words 7 KB content, 0.5 MB @20 versions, 5 MB @200; 10k words 69 KB / 5 MB / 49 MB; 50k words 346 KB / 25 MB / 246 MB.
- No per-keystroke invoke. Periodic: noteExcerpt -> preferences_set 1 s after autosave when excerpt changed (docExcerpts.js:91-96), rewrites whole preferences file (preferences.rs:126); stats_record_session <= every 60 s (tracker.js:33); diagnostics_heartbeat every 15 s (diagnostics/index.ts:25).
- project_word_counts (stats_commands.rs:193-210) full-parses every document including version history, for every deadline on each stats refresh (stats/runtime.js:295).
- Blocking: sync commands with disk I/O on main thread: diagnostics_heartbeat (diagnostics_commands.rs:79, every 15 s), write_report :70, counts :115, delete_all :120. Async commands doing std::fs without spawn_blocking: all stats_*, preferences_*, project_word_counts. PreferenceStore::load holds `scopes` mutex across read (preferences.rs:100-108).
- Inferred BUG: PreferenceStore::set load/insert/persist not under one lock (preferences.rs:143-147) -> lost update; persist uses plain fs::write, no tmp+rename (:126) -> crash can truncate preferences.json.
- GAPs: launch time (desktop run forbidden); real plugin-fs IPC latency; real doc sizes/version counts (private); whether onig / ort tracing needed (needs a build).

## Build and checks (checks agent; main bb32f28, warm caches, single sequential runs)
- npm run check: 19.59 s, EXIT 1 — chain stops at lint:unused, so lint:dupes, typecheck, tests never run under it. Stages: lint 16.16 | lint:design 0.31 | lint:size 0.19 | lint:unused 2.81 FAIL | lint:dupes 6.22 | typecheck 3.27. Projected full chain ~77.5 s (Inferred).
- npm test: 48.51 s, 1 FAIL (63 suites, 3013 assertions). Sequential single process (tests/unit/run.mjs for-loop await import). Sum of isolated suite runs 191 s; ~1.6 s per-process startup.
- Top suites (isolated): editor 19.84, mapdom 19.52, mapchrome 17.59, entries 17.40, dom 17.10.
- FLAKY/ORDER-DEPENDENT (Measured): spaceswipe "a flick a third of the way still turns to the next tab" fails in full run, passes alone (x3). print and typeset FAIL ALONE: ReferenceError requestAnimationFrame not defined at src/extensions/SelectionHighlight.js:273 (from tests/unit/print.mjs:227, typeset.mjs:344); pass in full run thanks to an earlier suite's globals.
- npm run build 0.88 s (unverified output; >500 kB chunk warning).
- check:rust ~110.9 s: fmt 0.41 | clippy 51.92 | cargo test 29.03 | parity 29.27 | types:check 0.22. Warm-ish.
- affected (scripts/affected.mjs, no file-list option; probed in a temp worktree): docKind.js -> 38/63 suites + parity; Button.jsx 25/63 + lint:design; canvasGeometry.js 15; SelectionHighlight.js 15; FileTree.jsx 2 (icons, help) + lint:design; inkblot-core doc_kind.rs / canvas_geometry.rs -> 0 suites, cargo test -p inkblot-core + parity. Scanners affected.mjs:29-34 applied :105; lint:design :131; twins :110.
- Success output: npm test 82 lines; cargo test 42; parity 105; types:check 5.
- GAPs: no per-suite timing in runner; cold-cache builds not measured.

## Agent ergonomics (explore-inkblot, 2026-11-23)
- Auto-load (Measured): CLAUDE.md 6,140 B ~1,535 tok; rules bridge ~210, file-size ~510, rust ~211, tests ~235, ui ~918. No rule @-imports; ui.md only links DESIGN.md (76 KB ~19k tok) and says grep sections. Skill+agent descriptions ~730 tok. Session start ~2.3k tok; touching .jsx +1,428 tok; touching crates +721.
- Skill bodies on invoke: perf-review ~3.2k, design-review ~2.7k, audit ~1.2k, tidy ~850, run-app ~520, add-bridge-message ~400, add-toolbar-item ~370.
- Files >1,000 code lines (Measured), all in size-baseline: map/model.rs 1472, PrintLayout.css 1160, MapSurface.jsx 1137, bridge/tests/fixtures.rs 1137, Canvas.css 1082, ConversationTile.js 1072, FileTree.jsx 1052, types/page_setup.rs 1051, Map.css 1039; next EditorCanvas.jsx 956, tests/unit/finishing.mjs 946, NoteHoverPreview.jsx 945. Editor.jsx 698/700 (any addition trips lint:size).
- Hooks: post-edit 1.2 s per JS edit (rustfmt / eslint --fix / lint-design repo-wide / size). private-writing 28 ms/call. tidy stop 0.13 s, asks once per stop when >=10 code lines changed since mark (tidy.mjs:15,78,83-96).
- pre-bash FALSE POSITIVES (Measured): blocks `git commit -m "avoid grep -r"`, heredoc bodies containing `grep -r`, and any command containing `cat` + typeshare filename anywhere (pre-bash.mjs:29-40, :45-53, :50 matches whole command string). Two blocks hit during this very run.
- Check output on clean tree: lint:size 5 lines 0.2 s; lint:design 5 lines 0.25 s; lint:dupes 5 lines 5.9 s; affected 6 lines 0.2 s.
- lint:unused FAILS on clean main (rc 1): 7 unused exports: diagnostics/index.ts:20 addCrumb, :46 saveCrashReport; diagnostics/snapshot.ts:21 SCHEMA; entityLinks.js:19 TAG_SELECTOR; markVisibility.ts:16 MARK_VISIBILITY_KEY, :59 useMarkVisibility; nameContext.ts:51 startsSentence.
- Generated files: no hook guards Edit/Write on src/types/inkblot-core.ts (5,097 lines, has typeshare header), scripts/design-baseline.json (no header possible), --spring-* tokens (header unverified).
- Doc drift: scripts/README.md:24 names nonexistent tests/unit/voice-reference.json; scripts/README.md:12 names `npm run lexicon` (no such script); tests/unit/run.mjs header lists 58/63 suites (missing maplib, maptrace, mapdom, mapchrome, toolwheel).
- GAP: audit.mjs not read; tokens.css generated header not verified.

## Harness baseline (dev)

`node scripts/dev/perf.mjs all --throttle 4` (20 runs; heap and idle 3), plus heap and idle
at 1x, on a 647da32 tree with this harness (2026-11-24), Chromium 1243 via `CHROMIUM`. Medians. All Measured.
A sanity check of the port, not a gate: each primary within 2x of the table above.

| scenario | primary (* = gate) | 4x | above, 4x |
|---|---|---|---|
| load | dcl / landing / longTasks | 3178 / 3443 / 13 | 3320 / 3615 / 13-14 |
| project | open / longTasks | 3236 / 7 | 3001 / – |
| docopen | chapter / longDoc / longTasks | 792 / 676 / 2 | 814 / 1043 / – |
| typing | paintP95 / longTasks | 123 / 32 | 154 / 53 |
| scroll | frameP95 / over20 | 16.7 / 0 | 16.8 / 2 |
| views | canvas / timeline / map | 485 / 539 / 766 | 607 / 638 / 741 |
| heap | growthKb / nodesPerCycle | 16 / 0 (1x: 151 / 0) | 1x: 69 / 0 |
| idle | taskMs / rafCalls | 264 / 0 (1x: 329 / 0) | 1x: 132 / 0 |

- Outside 2x: idle taskMs at 1x (329 vs 132) and heap growthKb at 1x (151 vs 69). The old
  harness, run on the same tree the same day, gives 331-398 ms and 151.9 KB, so the port
  measures what it did; the difference is drift since bb32f28, not the port. scroll over20
  is 0 against 2, a count too small to compare by ratio.
- Noisy counts. heap growthKb moved 16-151 between sessions (an evaluator's rerun: 62 at
  4x; 68, 97, 151 at 1x, against the old harness's 69). typing longTasks at 4x was 32 here,
  17 in the evaluator's full run and 35 in its 6-run rerun (old harness: 24-39), against
  53 above. Both ports agree run for run; the count itself drifts between sessions. Item
  01b must size `--runs` for these, and heap and idle (3 runs by default) are underpowered
  for a one-sided Mann-Whitney until it does.
- Not ported from the throwaway harness: resource and module counts on load, new modules
  per view (the lazy-loading items will want them), and the CPU-profile analyser.
