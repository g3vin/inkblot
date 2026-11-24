/**
 * scenarios.mjs — what perf.mjs measures. Each scenario is one run on a fresh `/?mock`
 * page, returning one value per metric and the LoAF scripts it saw.
 *
 * `primary` names at most three metrics and their kind ('ms' latency, 'count', 'kb'):
 * those are what the A/B gate (item 01b) tests. Every other metric is secondary, printed
 * for diagnosis. `runs` overrides the default 20 where a run is long (heap, idle).
 */
import { openMock, openProject, openDoc, takePerf, sinceClick, now, quantile } from './page.mjs'

const longTasks = (perf) => perf.lt.length
const worst = (perf) => Math.max(0, ...perf.lt)
async function inProject(browser, env, doc) {
  const opened = await openMock(browser, env)
  await openProject(opened.page)
  if (doc) await openDoc(opened.page, doc)
  return opened
}

/** Every ms from a keydown to the frame after its paint, and its rAF, while typing 51 keys. */
async function typeKeys(page) {
  await page.evaluate(() => {
    window.__keys = []
    document.addEventListener('keydown', (e) => {
      const at = e.timeStamp
      requestAnimationFrame(() => { const raf = performance.now(); setTimeout(() => window.__keys.push({ raf: raf - at, paint: performance.now() - at }), 0) })
    }, true)
  })
  const chars = 'the quick brown fox jumps over '
  for (let i = 0; i < 40; i += 1) { await page.keyboard.press(chars[i % chars.length] === ' ' ? 'Space' : chars[i % chars.length]); await page.waitForTimeout(120) }
  await page.keyboard.press('Enter'); await page.waitForTimeout(150)
  for (let i = 0; i < 10; i += 1) { await page.keyboard.press('Backspace'); await page.waitForTimeout(120) }
  await page.waitForTimeout(400)
  return page.evaluate(() => window.__keys)
}

/** A new view of each kind from ⌘K, and the readiness selectors that say it is drawn. */
const VIEWS = [
  { metric: 'canvas', command: 'New canvas…', name: 'Board', ready: '.canvas-surface, .canvas-viewport' },
  { metric: 'timeline', command: 'New timeline…', name: 'Story', ready: '.timeline-plot, .timeline-empty' },
  { metric: 'map', command: 'New map…', name: 'World', ready: '.map-setup-card', region: '.map-surface:not(.is-loading)' },
]

export const SCENARIOS = {
  load: {
    primary: { dcl: 'ms', landing: 'ms', longTasks: 'count' },
    async once(browser, env) {
      const { context, page } = await openMock(browser, env)
      await page.locator('text=Novel >> visible=true').first().waitFor()
      const landing = await now(page)
      const dcl = await page.evaluate(() => performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd)
      await openProject(page)
      await openDoc(page, 'Chapter one')
      await page.locator('.ProseMirror p').nth(2).click()
      await page.waitForFunction(() => document.activeElement?.classList.contains('ProseMirror'))
      const editable = await now(page)
      await page.waitForTimeout(300)
      const perf = await takePerf(page)
      await context.close()
      return { values: { dcl, landing, longTasks: longTasks(perf), worstTask: worst(perf), editable }, loaf: perf.loaf }
    },
  },

  project: {
    primary: { open: 'ms', longTasks: 'count' },
    async once(browser, env) {
      const { context, page } = await openMock(browser, env)
      await page.locator('text=Novel >> visible=true').first().waitFor()
      await page.waitForTimeout(500)
      await takePerf(page)
      const start = await now(page)
      await page.locator('text=Novel >> visible=true').first().dblclick()
      await page.locator('.left-sidebar .file-item-label >> visible=true').first().waitFor()
      const open = (await now(page)) - start
      await page.waitForTimeout(1000)
      const perf = await takePerf(page)
      await context.close()
      return { values: { open, longTasks: longTasks(perf), worstTask: worst(perf) }, loaf: perf.loaf }
    },
  },

  docopen: {
    primary: { chapter: 'ms', longDoc: 'ms', longTasks: 'count' },
    async once(browser, env) {
      const { context, page } = await inProject(browser, env)
      await page.waitForTimeout(1000)
      const chapter = await openDoc(page, 'Chapter one')
      await page.waitForTimeout(1000)
      await takePerf(page)
      const longDoc = await openDoc(page, 'Long chapter')
      await page.waitForTimeout(1500)
      const perf = await takePerf(page)
      await context.close()
      return { values: { chapter, longDoc, longTasks: longTasks(perf), worstTask: worst(perf) }, loaf: perf.loaf }
    },
  },

  typing: {
    primary: { paintP95: 'ms', longTasks: 'count' },
    async once(browser, env) {
      const { context, page } = await inProject(browser, env, 'Long chapter')
      await page.evaluate(() => document.querySelectorAll('.ProseMirror p')[125].scrollIntoView({ block: 'center' }))
      await page.locator('.ProseMirror p').nth(125).click()
      await page.waitForTimeout(1500)
      await takePerf(page)
      const keys = await typeKeys(page)
      const perf = await takePerf(page)
      await context.close()
      const paint = keys.map((k) => k.paint)
      return {
        values: { paintP95: quantile(paint, 0.95), paintP50: quantile(paint, 0.5), rafP95: quantile(keys.map((k) => k.raf), 0.95), longTasks: longTasks(perf), worstTask: worst(perf) },
        loaf: perf.loaf,
      }
    },
  },

  scroll: {
    primary: { frameP95: 'ms', over20: 'count' },
    async once(browser, env) {
      const { context, page } = await inProject(browser, env, 'Long chapter')
      await page.waitForTimeout(1500)
      await takePerf(page)
      // 240 frames, 40 px each, from the top.
      const frames = await page.evaluate(() => new Promise((resolve) => {
        const pane = document.querySelector('.pane-scroll')
        pane.scrollTop = 0
        const gaps = []
        let last = 0
        const step = (t) => {
          gaps.push(t - last); last = t; pane.scrollTop += 40
          if (gaps.length < 240 && pane.scrollTop + pane.clientHeight < pane.scrollHeight) requestAnimationFrame(step)
          else resolve(gaps)
        }
        requestAnimationFrame((t) => { last = t; requestAnimationFrame(step) })
      }))
      const perf = await takePerf(page)
      await context.close()
      return {
        values: { frameP95: quantile(frames, 0.95), over20: frames.filter((g) => g > 20).length, over50: frames.filter((g) => g > 50).length, worstFrame: Math.max(...frames), longTasks: longTasks(perf) },
        loaf: perf.loaf,
      }
    },
  },

  views: {
    primary: { canvas: 'ms', timeline: 'ms', map: 'ms' },
    async once(browser, env) {
      const { context, page } = await inProject(browser, env, 'Chapter one')
      await page.waitForTimeout(1000)
      await takePerf(page)
      const values = {}
      for (const view of VIEWS) {
        await page.keyboard.press('Meta+k')
        await page.locator('.ib-palette-input >> visible=true').waitFor()
        await page.keyboard.type(view.command, { delay: 5 })
        await page.waitForTimeout(250)
        await page.locator('.ib-palette [role=option]').filter({ hasText: view.command }).first().click()
        await page.waitForTimeout(300)
        await page.keyboard.type(view.name, { delay: 5 })
        const start = await now(page)
        await page.keyboard.press('Enter')
        await page.locator(`${view.ready} >> visible=true`).first().waitFor({ timeout: 30000 })
        values[view.metric] = (await now(page)) - start
        if (view.region) {
          await page.locator(".map-setup-option:has-text('A blank sheet')").click()
          await page.evaluate(() => { window.__lastClick = 0 })
          await page.locator(".map-setup-choices .map-button:has-text('A region')").click()
          await page.locator(`${view.region} >> visible=true`).first().waitFor({ timeout: 30000 })
          values.mapRegion = await sinceClick(page)
        }
        await page.waitForTimeout(1500)
        // Back to the chapter, then the view again from the sidebar: its second open.
        await openDoc(page, 'Chapter one')
        await page.waitForTimeout(800)
        await page.evaluate(() => { window.__lastClick = 0 })
        await page.locator(`.left-sidebar .file-item-label >> text="${view.name}"`).first().click()
        await page.locator(`${view.region || view.ready} >> visible=true`).first().waitFor({ timeout: 30000 })
        values[`${view.metric}Reopen`] = await sinceClick(page)
        await page.waitForTimeout(1200)
      }
      await page.evaluate(() => { window.__lastClick = 0 })
      await page.locator('.left-sidebar .file-item-label >> text="Chapter one"').first().click()
      await page.waitForSelector('.ProseMirror[contenteditable=true] h1')
      values.backToEditor = await sinceClick(page)
      const perf = await takePerf(page)
      await context.close()
      return { values: { ...values, longTasks: longTasks(perf) }, loaf: perf.loaf }
    },
  },

  heap: {
    primary: { growthKb: 'kb', nodesPerCycle: 'count' },
    runs: 3,
    async once(browser, env) {
      const { context, page, cdp } = await inProject(browser, env, 'Chapter one')
      await page.waitForTimeout(1000)
      const snap = async () => {
        await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage')
        const heap = await cdp.send('Runtime.getHeapUsage')
        const dom = await cdp.send('Memory.getDOMCounters')
        return { mb: heap.usedSize / 1048576, nodes: dom.nodes, listeners: dom.jsEventListeners }
      }
      const series = [await snap()]
      // Twenty cycles of opening another document and coming back; the first ten warm up.
      for (let i = 0; i < 20; i += 1) {
        await openDoc(page, `Extra ${String(i % 10).padStart(2, '0')}`); await page.waitForTimeout(250)
        await openDoc(page, 'Chapter one'); await page.waitForTimeout(250)
        if (i % 10 === 9) { await page.waitForTimeout(1500); series.push(await snap()) }
      }
      const perf = await takePerf(page)
      await context.close()
      const [start, warm, end] = series
      return {
        values: { growthKb: (end.mb - warm.mb) * 1024 / 10, nodesPerCycle: (end.nodes - warm.nodes) / 10, listenersPerCycle: (end.listeners - warm.listeners) / 10, startMb: start.mb, endMb: end.mb },
        loaf: perf.loaf,
      }
    },
  },

  idle: {
    primary: { taskMs: 'ms', rafCalls: 'count' },
    runs: 3,
    async once(browser, env) {
      const { context, page, cdp } = await inProject(browser, env, 'Chapter one')
      await page.locator('.ProseMirror p').nth(2).click()
      await page.waitForTimeout(20000) // past the autosave and the 15 s checkpoint
      await page.evaluate(() => {
        const counts = window.__idle = { raf: 0, timeouts: 0 }
        const raf = window.requestAnimationFrame; window.requestAnimationFrame = (f) => { counts.raf += 1; return raf(f) }
        const timeout = window.setTimeout; window.setTimeout = (...a) => { counts.timeouts += 1; return timeout(...a) }
      })
      await cdp.send('Performance.enable')
      const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
      const before = await metrics()
      await takePerf(page)
      await page.waitForTimeout(10000)
      const after = await metrics()
      const counts = await page.evaluate(() => window.__idle)
      const perf = await takePerf(page)
      await context.close()
      return {
        values: {
          taskMs: (after.TaskDuration - before.TaskDuration) * 1000, rafCalls: counts.raf, scriptMs: (after.ScriptDuration - before.ScriptDuration) * 1000,
          styleRecalcs: after.RecalcStyleCount - before.RecalcStyleCount, timeouts: counts.timeouts, longTasks: longTasks(perf),
        },
        loaf: perf.loaf,
      }
    },
  },
}
