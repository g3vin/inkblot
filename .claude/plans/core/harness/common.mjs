// Shared driver for the runtime baseline. Only ever talks to the ?mock page.
import { createRequire } from 'node:module'
const require = createRequire('/Users/gavin/programming-projects/inkblot/package.json')
const { chromium } = require('playwright-core')

export const URL = 'http://localhost:5173/?mock'

// Mock-only data: a ~20k-word chapter and ten small chapters.
const words = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ut enim ad minim veniam quis nostrud exercitation ullamco laboris nisi'.split(' ')
let s = 7
const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff }
const para = (n) => ({ type: 'paragraph', content: [{ type: 'text', text: Array.from({ length: n }, () => words[Math.floor(rnd() * words.length)]).join(' ') + '.' }] })
const longDoc = JSON.stringify({ content: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Long' }] }, ...Array.from({ length: 250 }, () => para(80))] }, notes: [] })
const smallDoc = (i) => JSON.stringify({ content: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: `Small ${i}` }] }, ...Array.from({ length: 20 }, () => para(60))] }, notes: [] })
export const SEED = {
  files: Object.fromEntries([['/mock/Novel/Long chapter.json', longDoc], ...Array.from({ length: 10 }, (_, i) => [`/mock/Novel/Extra ${String(i).padStart(2, '0')}.json`, smallDoc(i)])]),
  dirs: [],
}

export async function launch() {
  return chromium.launch({ executablePath: '/Users/gavin/Library/Caches/ms-playwright/chromium-1243/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] })
}

// Fresh context + page with observers installed before any app script.
export async function newPage(browser, { throttle = 1, seed = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.error('page error:', e.message))
  if (seed) await page.addInitScript((seedData) => { window.__ibMockSeed = seedData }, SEED)
  await page.addInitScript(() => {
    window.__perf = { lt: [], loaf: [] }; performance.setResourceTimingBufferSize(10000)
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.lt.push({ t: e.startTime, d: e.duration }) }).observe({ type: 'longtask', buffered: true }) } catch {}
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) {
          if (e.duration < 50) continue
          window.__perf.loaf.push({ t: e.startTime, d: e.duration, block: e.blockingDuration, scripts: e.scripts.map((x) => ({ d: Math.round(x.duration), inv: x.invoker, src: (x.sourceURL || '').replace(/^https?:\/\/localhost:5173/, '') + ':' + x.sourceCharPosition, fn: x.sourceFunctionName })) })
        }
      }).observe({ type: 'long-animation-frame', buffered: true })
    } catch {}
  })
  const cdp = await ctx.newCDPSession(page)
  if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle })
  return { ctx, page, cdp }
}

export const pct = (arr, p) => { const a = [...arr].sort((x, y) => x - y); if (!a.length) return NaN; return a[Math.min(a.length - 1, Math.ceil((p / 100) * a.length) - 1)] }
export const r = (x) => Math.round(x * 10) / 10

export async function openProject(page) {
  await page.locator('text=Novel >> visible=true').first().dblclick()
  await page.locator('.left-sidebar').waitFor()
}
export async function openDoc(page, name) {
  await page.locator(`.left-sidebar .file-item-label >> text="${name}"`).first().click()
  await page.waitForFunction(() => document.querySelector('.ProseMirror[contenteditable=true]'), null, { timeout: 30000 })
}
export async function takePerf(page) { return page.evaluate(() => { const p = window.__perf; window.__perf = { lt: [], loaf: [] }; return p }) }
export function summLoaf(p) {
  const lt = p.lt
  return { n: lt.length, worst: r(Math.max(0, ...lt.map((x) => x.d))), total: r(lt.reduce((a, x) => a + x.d, 0)) }
}
// Top scripts by duration across LoAF entries.
export function topScripts(p, k = 5) {
  const m = new Map()
  for (const f of p.loaf) for (const sc of f.scripts) { const key = `${sc.inv} @ ${sc.src} ${sc.fn}`; m.set(key, (m.get(key) || 0) + sc.d) }
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([k2, v]) => `${v}ms ${k2}`)
}
