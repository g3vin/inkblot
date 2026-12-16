/**
 * page.mjs — what every perf scenario shares: the Vite dev server, the browser, the
 * seeded `/?mock` page with its long-task and long-animation-frame observers, and the
 * small statistics the report prints.
 *
 * Only the mock is ever driven. Its projects are seeded from here through
 * `window.__ibMockSeed` (scripts/dev/tauri-mock.js), from a fixed-seed generator, so
 * every run opens the same documents.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

/* ---------------- the seed ---------------- */

const WORDS = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ut enim ad minim veniam quis nostrud exercitation ullamco laboris nisi'.split(' ')

/** A ~20,000-word "Long chapter" and ten small ones, in the mock's Novel project. */
function makeSeed() {
  let state = 7
  const random = () => { state = (state * 1103515245 + 12345) & 0x7fffffff; return state / 0x7fffffff }
  const paragraph = (words) => ({ type: 'paragraph', content: [{ type: 'text', text: Array.from({ length: words }, () => WORDS[Math.floor(random() * WORDS.length)]).join(' ') + '.' }] })
  const doc = (title, paragraphs, words) => JSON.stringify({
    content: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: title }] }, ...Array.from({ length: paragraphs }, () => paragraph(words))] },
    notes: [],
  })
  const files = { '/mock/Novel/Long chapter.json': doc('Long', 250, 80) }
  for (let i = 0; i < 10; i += 1) files[`/mock/Novel/Extra ${String(i).padStart(2, '0')}.json`] = doc(`Small ${i}`, 20, 60)
  return { files, dirs: [] }
}
export const SEED = makeSeed()

/* ---------------- server and browser ---------------- */

/** `npm run dev` on `port` (or `vite preview` of the build in `outDir`), resolved once it answers; `stop()` ends it. */
export async function startDev(port, cwd = repo, outDir) {
  // ab serves both builds from one tree, which Vite's lock against a second preview of a
  // project refuses: the two servers share nothing but the config.
  const command = outDir ? ['exec', '--', 'vite', 'preview', '--outDir', outDir, '--bypass-lock'] : ['run', 'dev', '--']
  const child = spawn('npm', [...command, '--port', String(port), '--strictPort'], { cwd, stdio: 'ignore', detached: true })
  const stop = () => { try { process.kill(-child.pid) } catch { /* already gone */ } }
  // Node runs no 'exit' handlers on a signal, and the server is detached: end it here too.
  process.once('exit', stop)
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) process.once(signal, () => { stop(); process.exit(code) })
  const url = `http://localhost:${port}`
  for (let waited = 0; waited < 60000; waited += 250) {
    if (child.exitCode !== null) throw new Error(`npm ${command[0]} exited (${child.exitCode}); is port ${port} taken?`)
    try { if ((await fetch(url)).ok) return { url, stop } } catch { /* not up yet */ }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  stop()
  throw new Error(`npm run dev did not answer on ${url} within 60 s`)
}

/** Chromium from playwright-core (or CHROMIUM, as the other dev scripts take). Exits 2 without one. */
export async function launch() {
  let chromium
  try {
    ({ chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core'))
  } catch {
    console.error('perf.mjs needs playwright-core, which is not a dependency:\n  npm i --no-save playwright-core')
    process.exit(2)
  }
  const executablePath = process.env.CHROMIUM || chromium.executablePath()
  if (!fs.existsSync(executablePath)) {
    console.error(`No Chromium at ${executablePath}.\n  npx playwright-core install chromium   (or set CHROMIUM to one)`)
    process.exit(2)
  }
  return chromium.launch({ executablePath, args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] })
}

/* ---------------- the page ---------------- */

/**
 * A fresh context on `/?mock`, seeded, with the observers in before any app script. A
 * production build has no `?mock` branch, so `mock` (tauri-mock.js's source) goes in as
 * an init script. `injectDelay` and `slowChunk` slow the page on purpose, for the A/B
 * gate's own tests.
 */
export async function openMock(browser, { url, throttle = 1, mock, injectDelay, slowChunk }) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.error('page error:', error.message))
  await page.addInitScript((seed) => { window.__ibMockSeed = seed }, SEED)
  if (mock) await page.addInitScript({ content: mock })
  if (injectDelay) await page.addInitScript((ms) => addEventListener('keydown', () => { for (const end = performance.now() + ms; performance.now() < end;); }, true), injectDelay)
  if (slowChunk) await page.route((u) => u.href.includes(slowChunk.pattern), async (route) => { await new Promise((resolve) => setTimeout(resolve, slowChunk.ms)); await route.continue() })
  await page.addInitScript(() => {
    window.__perf = { lt: [], loaf: [] }
    performance.setResourceTimingBufferSize(10000)
    addEventListener('pointerdown', () => { window.__lastClick = performance.now() }, true)
    try { new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__perf.lt.push(e.duration) }).observe({ type: 'longtask', buffered: true }) } catch { /* unsupported */ }
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (e.duration < 50) continue
          window.__perf.loaf.push(e.scripts.map((s) => ({ d: Math.round(s.duration), at: `${s.invoker} @ ${s.sourceURL}:${s.sourceCharPosition} ${s.sourceFunctionName}`.replace(/https?:\/\/localhost:\d+|\?v=\w+/g, '').trim() })))
        }
      }).observe({ type: 'long-animation-frame', buffered: true })
    } catch { /* unsupported */ }
  })
  const cdp = await context.newCDPSession(page)
  if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle })
  await page.goto(`${url}/?mock`)
  return { context, page, cdp }
}

export async function openProject(page) {
  await page.locator('text=Novel >> visible=true').first().dblclick()
  await page.locator('.left-sidebar').waitFor()
}

const heading = () => document.querySelector('.ProseMirror[contenteditable=true] h1')?.textContent || ''

/**
 * Click a document in the sidebar; ms from the click until an editor shows a heading
 * other than the one before (every seeded document opens with a different one).
 */
export async function openDoc(page, name) {
  const before = await page.evaluate(heading)
  await page.evaluate(() => { window.__lastClick = 0 })
  await page.locator(`.left-sidebar .file-item-label >> text="${name}"`).first().click()
  await page.waitForFunction(`(${heading})() && (${heading})() !== ${JSON.stringify(before)}`, null, { timeout: 30000 })
  return sinceClick(page)
}

/** The long tasks and LoAF scripts since the last take, then empties them. */
export async function takePerf(page) {
  return page.evaluate(() => { const taken = window.__perf; window.__perf = { lt: [], loaf: [] }; return taken })
}

export const sinceClick = (page) => page.evaluate(() => performance.now() - window.__lastClick)
export const now = (page) => page.evaluate(() => performance.now())

/* ---------------- statistics ---------------- */

export const quantile = (values, q) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] : NaN
}
export const round = (value) => Math.round(value * 10) / 10

/** Script time by attribution, summed over LoAF entries, heaviest first. */
export function topScripts(loafs, count = 5) {
  const total = new Map()
  for (const frame of loafs) for (const script of frame) total.set(script.at, (total.get(script.at) || 0) + script.d)
  return [...total].sort((a, b) => b[1] - a[1]).slice(0, count).map(([at, ms]) => `${ms}ms ${at}`)
}
