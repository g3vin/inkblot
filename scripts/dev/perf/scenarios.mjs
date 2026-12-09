/**
 * scenarios.mjs — what perf.mjs measures. Each scenario is one run on a fresh `/?mock`
 * page, returning one value per metric and the LoAF scripts it saw.
 *
 * `primary` names at most three metrics and their kind ('ms', 'count', 'kb'): those are
 * what the A/B gate (item 01b) tests; the rest are printed for diagnosis. `runs`
 * overrides the default 20 where a run is long (heap, idle).
 */
import { openMock, openProject, openDoc, takePerf, sinceClick, now, quantile } from './page.mjs'

async function inProject(browser, env, doc) {
  const opened = await openMock(browser, env)
  await openProject(opened.page)
  if (doc) await openDoc(opened.page, doc)
  return opened
}

/** Lets the page settle for `ms`, then forgets the long tasks so far. */
async function quiet(page, ms) {
  await page.waitForTimeout(ms)
  await takePerf(page)
}

/** Closes the run's page; its values, with the long tasks since the last take. */
async function finish({ context, page }, values) {
  const perf = await takePerf(page)
  await context.close()
  return { values: { ...values, longTasks: perf.lt.length, worstTask: Math.max(0, ...perf.lt) }, loaf: perf.loaf }
}

/** Every ms from a keydown to its rAF and to the task after its paint, over 51 keys. */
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

/** 240 frames scrolling 40 px each from the top: the gap before each. */
const scrollFrames = () => new Promise((resolve) => {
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
})

/** A new view of each kind from ⌘K, and the selectors that say it is drawn. */
const VIEWS = [
  { metric: 'canvas', command: 'New canvas…', name: 'Board', ready: '.canvas-surface, .canvas-viewport' },
  { metric: 'timeline', command: 'New timeline…', name: 'Story', ready: '.timeline-plot, .timeline-empty' },
  { metric: 'map', command: 'New map…', name: 'World', ready: '.map-setup-card', region: '.map-surface:not(.is-loading)' },
]

/** Creates `view`, times it, then times its second open from the sidebar. */
async function openView(page, view, values) {
  const shown = (selector) => page.locator(`${selector} >> visible=true`).first().waitFor({ timeout: 30000 })
  await page.keyboard.press('Meta+k')
  await shown('.ib-palette-input')
  await page.keyboard.type(view.command, { delay: 5 })
  await page.waitForTimeout(250)
  await page.locator('.ib-palette [role=option]').filter({ hasText: view.command }).first().click()
  await page.waitForTimeout(300)
  await page.keyboard.type(view.name, { delay: 5 })
  const start = await now(page)
  await page.keyboard.press('Enter')
  await shown(view.ready)
  values[view.metric] = (await now(page)) - start
  if (view.region) {
    await page.locator(".map-setup-option:has-text('A blank sheet')").click()
    await page.locator(".map-setup-choices .map-button:has-text('A region')").click()
    await shown(view.region)
    values.mapRegion = await sinceClick(page)
  }
  await page.waitForTimeout(1500)
  await openDoc(page, 'Chapter one')
  await page.waitForTimeout(800)
  await page.locator(`.left-sidebar .file-item-label >> text="${view.name}"`).first().click()
  await shown(view.region || view.ready)
  values[`${view.metric}Reopen`] = await sinceClick(page)
  await page.waitForTimeout(1200)
}

export const SCENARIOS = {
  load: {
    primary: { dcl: 'ms', landing: 'ms', longTasks: 'count' },
    async once(browser, env) {
      const opened = await openMock(browser, env)
      const { page } = opened
      await page.locator('text=Novel >> visible=true').first().waitFor()
      const landing = await now(page)
      const dcl = await page.evaluate(() => performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd)
      await openProject(page)
      await openDoc(page, 'Chapter one')
      await page.locator('.ProseMirror p').nth(2).click()
      await page.waitForFunction(() => document.activeElement?.classList.contains('ProseMirror'))
      const editable = await now(page)
      await page.waitForTimeout(300)
      return finish(opened, { dcl, landing, editable })
    },
  },

  project: {
    primary: { open: 'ms', longTasks: 'count' },
    async once(browser, env) {
      const opened = await openMock(browser, env)
      const { page } = opened
      await page.locator('text=Novel >> visible=true').first().waitFor()
      await quiet(page, 500)
      const start = await now(page)
      await page.locator('text=Novel >> visible=true').first().dblclick()
      await page.locator('.left-sidebar .file-item-label >> visible=true').first().waitFor()
      const open = (await now(page)) - start
      await page.waitForTimeout(1000)
      return finish(opened, { open })
    },
  },

  docopen: {
    primary: { chapter: 'ms', longDoc: 'ms', longTasks: 'count' },
    async once(browser, env) {
      const opened = await inProject(browser, env)
      const { page } = opened
      await page.waitForTimeout(1000)
      const chapter = await openDoc(page, 'Chapter one')
      await quiet(page, 1000)
      const longDoc = await openDoc(page, 'Long chapter')
      await page.waitForTimeout(1500)
      return finish(opened, { chapter, longDoc })
    },
  },

  typing: {
    primary: { paintP95: 'ms', longTasks: 'count' },
    async once(browser, env) {
      const opened = await inProject(browser, env, 'Long chapter')
      const { page } = opened
      await page.evaluate(() => document.querySelectorAll('.ProseMirror p')[125].scrollIntoView({ block: 'center' }))
      await page.locator('.ProseMirror p').nth(125).click()
      await quiet(page, 1500)
      const keys = await typeKeys(page)
      const paint = keys.map((k) => k.paint)
      return finish(opened, { paintP95: quantile(paint, 0.95), paintP50: quantile(paint, 0.5), rafP95: quantile(keys.map((k) => k.raf), 0.95) })
    },
  },

  scroll: {
    primary: { frameP95: 'ms', over20: 'count' },
    async once(browser, env) {
      const opened = await inProject(browser, env, 'Long chapter')
      await quiet(opened.page, 1500)
      const frames = await opened.page.evaluate(scrollFrames)
      return finish(opened, {
        frameP95: quantile(frames, 0.95), over20: frames.filter((g) => g > 20).length, over50: frames.filter((g) => g > 50).length, worstFrame: Math.max(...frames),
      })
    },
  },

  views: {
    primary: { canvas: 'ms', timeline: 'ms', map: 'ms' },
    async once(browser, env) {
      const opened = await inProject(browser, env, 'Chapter one')
      const { page } = opened
      await quiet(page, 1000)
      const values = {}
      for (const view of VIEWS) await openView(page, view, values)
      values.backToEditor = await openDoc(page, 'Chapter one')
      return finish(opened, values)
    },
  },

  heap: {
    primary: { growthKb: 'kb', nodesPerCycle: 'count' },
    runs: 3,
    async once(browser, env) {
      const opened = await inProject(browser, env, 'Chapter one')
      const { page, cdp } = opened
      await quiet(page, 1000)
      const snap = async () => {
        await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage')
        const { usedSize } = await cdp.send('Runtime.getHeapUsage')
        const { nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters')
        return { mb: usedSize / 1048576, nodes, listeners: jsEventListeners }
      }
      const series = [await snap()]
      // Twenty cycles of opening another document and coming back; the first ten warm up.
      for (let i = 0; i < 20; i += 1) {
        await openDoc(page, `Extra ${String(i % 10).padStart(2, '0')}`); await page.waitForTimeout(250)
        await openDoc(page, 'Chapter one'); await page.waitForTimeout(250)
        if (i % 10 === 9) { await page.waitForTimeout(1500); series.push(await snap()) }
      }
      const [start, warm, end] = series
      return finish(opened, {
        growthKb: (end.mb - warm.mb) * 1024 / 10, nodesPerCycle: (end.nodes - warm.nodes) / 10,
        listenersPerCycle: (end.listeners - warm.listeners) / 10, startMb: start.mb, endMb: end.mb,
      })
    },
  },

  idle: {
    primary: { taskMs: 'ms', rafCalls: 'count' },
    runs: 3,
    async once(browser, env) {
      const opened = await inProject(browser, env, 'Chapter one')
      const { page, cdp } = opened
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
      await takePerf(page); await page.waitForTimeout(10000)
      const after = await metrics()
      const counts = await page.evaluate(() => window.__idle)
      return finish(opened, {
        taskMs: (after.TaskDuration - before.TaskDuration) * 1000, rafCalls: counts.raf, scriptMs: (after.ScriptDuration - before.ScriptDuration) * 1000,
        styleRecalcs: after.RecalcStyleCount - before.RecalcStyleCount, timeouts: counts.timeouts,
      })
    },
  },
}
