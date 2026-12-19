#!/usr/bin/env node
/**
 * tasks.mjs — runs the task scripts in tests/tasks/ (a writer's job, done step by step
 * through the real UI) against the `/?mock` page in Playwright's WebKit, which stands
 * for WKWebView and WebKitGTK, and Chromium, which stands for WebView2 and Android's
 * WebView. Each run gets a fresh browser context. It counts steps, errors (a failed
 * step, a page error, a console error, refused pointer input) and wall time, prints a
 * table, writes design-review/out/tasks/<run>.json, and exits 1 if any run failed or a
 * repeat's counts differed from the first's.
 *
 *   npm run dev                                           # in another terminal
 *   node scripts/dev/tasks.mjs                            # every task, both engines, pointer
 *   node scripts/dev/tasks.mjs --keyboard                 # keyboard only: no pointer input
 *   node scripts/dev/tasks.mjs --mode both --repeat 5     # pointer and keyboard, 5 runs each
 *   node scripts/dev/tasks.mjs --engine webkit --only 'find-*'
 *
 * A task is `tests/tasks/<id>.mjs`, exporting `title` and a default `async (t) => …` that
 * uses the API in tasks/api.mjs. In keyboard mode `t.click` and `t.hover` throw and the
 * page refuses pointer input. A task that can't yet be done by keyboard exports
 * `keyboard: '<why>'`, and keyboard runs report it as skipped with that reason.
 *
 * Options: --engine webkit|chromium (comma list; default both), --mode pointer|keyboard|both
 * (--keyboard is --mode keyboard), --repeat <n>, --only <glob on the id>, --run <name>
 * (default the sha). Environment: BASE_URL, CHROMIUM (see surfaces.mjs).
 */
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { webkit } from 'playwright-core'
import { POINTER_GUARD, createTask, passed, summarise } from './tasks/api.mjs'
import { VIEWPORTS, base, cli, globRegExp, launch, repo } from './surfaces.mjs'

const DIR = path.join(repo, 'tests/tasks')
const OUT = path.join(repo, 'design-review/out/tasks')
const ENGINES = { webkit: () => webkit.launch(), chromium: launch }

const { args, opt, opts } = cli()
const engines = opts('engine').length ? opts('engine') : Object.keys(ENGINES)
const mode = args.includes('--keyboard') ? 'keyboard' : opt('mode', 'pointer')
const modes = mode === 'both' ? ['pointer', 'keyboard'] : [mode]
const repeat = Number(opt('repeat', 1))
const only = opts('only').map(globRegExp)
for (const engine of engines) if (!ENGINES[engine]) throw new Error(`no engine ${engine} (webkit, chromium)`)
for (const m of modes) if (!['pointer', 'keyboard'].includes(m)) throw new Error(`no mode ${m} (pointer, keyboard, both)`)

const ids = fs.readdirSync(DIR).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4)).filter((id) => !only.length || only.some((re) => re.test(id))).sort()
if (!ids.length) throw new Error('no task matches')
const tasks = await Promise.all(ids.map(async (id) => ({ id, ...(await import(pathToFileURL(path.join(DIR, `${id}.mjs`)).href)) })))

async function runOnce(browser, engine, task, m) {
  const context = await browser.newContext({ ...VIEWPORTS.desktop, reducedMotion: 'reduce' })
  const page = await context.newPage()
  // Off-site requests never leave (a background image, the update check), and the app
  // reads the platform for its shortcuts: the tasks press ⌘K on Linux too.
  await page.route((url) => url.protocol.startsWith('http') && !url.href.startsWith(base), (route) => route.abort())
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel' }))
  if (m === 'keyboard') await page.addInitScript(POINTER_GUARD)
  const { run } = createTask(page, { keyboard: m === 'keyboard', url: new URL('/?mock', base).href })
  const started = Date.now()
  const record = await run(task.default)
  const ms = Date.now() - started
  await context.close()
  return { task: task.id, engine, mode: m, ms, ...record, ok: passed(record) }
}

const runs = []
const skipped = []
for (const engine of engines) {
  const browser = await ENGINES[engine]()
  for (const task of tasks) {
    for (const m of modes) {
      if (m === 'keyboard' && task.keyboard) {
        skipped.push({ task: task.id, engine, reason: task.keyboard })
        continue
      }
      for (let i = 0; i < repeat; i++) {
        const run = await runOnce(browser, engine, task, m)
        runs.push(run)
        console.log(`${run.ok ? 'ok  ' : 'FAIL'} ${engine.padEnd(8)} ${m.padEnd(8)} ${task.id}  ${run.steps.length} steps, ${run.errors.length} errors, ${run.ms} ms`)
        for (const e of run.errors) console.log(`       ${e.kind}: ${e.message}`)
      }
    }
  }
  await browser.close()
}

const rows = summarise(runs)
console.log(`\n${'task'.padEnd(22)} ${'engine'.padEnd(8)} ${'mode'.padEnd(8)} passed  steps  errors  median ms`)
for (const r of rows) {
  const counts = `${r.steps}`.padStart(5) + `${r.errors}`.padStart(8) + (r.stable ? '' : ' (varied)')
  console.log(`${r.task.padEnd(22)} ${r.engine.padEnd(8)} ${r.mode.padEnd(8)} ${`${r.passed}/${r.total}`.padStart(6)} ${counts}  ${String(r.medianMs).padStart(9)}`)
}
for (const s of skipped) console.log(`skipped ${s.task} in ${s.engine} by keyboard: ${s.reason}`)

const sha = (() => {
  try { return execSync('git rev-parse --short HEAD', { cwd: repo }).toString().trim() } catch { return 'nosha' }
})()
fs.mkdirSync(OUT, { recursive: true })
const file = path.join(OUT, `${opt('run', sha)}.json`)
fs.writeFileSync(file, `${JSON.stringify({ sha, base, repeat, rows, skipped, runs }, null, 2)}\n`)
const failed = rows.filter((r) => r.passed < r.total || !r.stable)
console.log(`\n${failed.length ? `✗ ${failed.length} of ${rows.length} failed or varied` : `✓ ${rows.length} task rows passed`} → ${path.relative(repo, file)}`)
process.exitCode = failed.length ? 1 : 0
