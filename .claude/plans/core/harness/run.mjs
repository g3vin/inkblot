// node run.mjs <phase> [throttle]   phases: load typing heap views idle
import fs from 'node:fs'
import { launch, newPage, URL, openProject, openDoc, takePerf, summLoaf, topScripts, pct, r } from './common.mjs'

const [phase, thr = '1'] = process.argv.slice(2)
const throttle = Number(thr)
const out = {}
const b = await launch()
const log = (...a) => console.log(...a)
const stats = (a) => `n=${a.length} p50=${r(pct(a, 50))} p95=${r(pct(a, 95))} max=${r(Math.max(...a))}`

async function setup() {
  const x = await newPage(b, { throttle })
  await x.page.addInitScript(() => { addEventListener('pointerdown', () => { window.__lastClick = performance.now() }, true) })
  await x.page.goto(URL)
  await openProject(x.page)
  return x
}

async function readyEditor(page, name) {
  await page.evaluate(() => { window.__lastClick = 0 })
  await openDoc(page, name)
  await page.waitForFunction((n) => { const pm = document.querySelector('.ProseMirror[contenteditable=true]'); return pm && pm.querySelector('h1')?.textContent && document.title !== '' }, name, { timeout: 30000 })
  return page.evaluate(() => performance.now() - window.__lastClick)
}

if (phase === 'load') {
  const landing = [], docOpen = [], editable = [], ltN = [], ltW = [], dcl = []
  let lastPerf
  for (let i = 0; i < 20; i++) {
    const { ctx, page } = await newPage(b, { throttle })
    await page.addInitScript(() => { addEventListener('pointerdown', () => { window.__lastClick = performance.now() }, true) })
    await page.goto(URL)
    await page.locator('text=Novel >> visible=true').first().waitFor()
    landing.push(await page.evaluate(() => performance.now()))
    dcl.push(await page.evaluate(() => performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd))
    await openProject(page)
    docOpen.push(await readyEditor(page, 'Chapter one'))
    await page.locator('.ProseMirror p').nth(2).click()
    await page.waitForFunction(() => document.activeElement?.classList.contains('ProseMirror'))
    editable.push(await page.evaluate(() => performance.now()))
    await page.waitForTimeout(300)
    const p = await takePerf(page)
    const s = summLoaf(p); ltN.push(s.n); ltW.push(s.worst); lastPerf = p
    if (i === 0) out.modules = await page.evaluate(() => { const e = performance.getEntriesByType('resource'); return { count: e.length, kb: Math.round(e.reduce((a, x) => a + (x.transferSize || 0), 0) / 1024) } })
    await ctx.close()
  }
  log(`LOAD throttle=${throttle}`)
  log(' DCL', stats(dcl)); log(' landing(Novel visible)', stats(landing)); log(' click->doc open', stats(docOpen)); log(' nav->focused editor (incl. automation)', stats(editable))
  log(' longtasks per load', stats(ltN), ' worst', stats(ltW))
  log(' resources', JSON.stringify(out.modules))
  log(' top LoAF scripts (last run):', topScripts(lastPerf, 6).join('\n   '))
}

if (phase === 'typing') {
  const { page, cdp } = await setup()
  await takePerf(page)
  const openMs = await readyEditor(page, 'Long chapter')
  await page.waitForTimeout(1500)
  const pOpen = await takePerf(page)
  log(`LONG DOC throttle=${throttle} open click->ready ${r(openMs)}ms longtasks`, JSON.stringify(summLoaf(pOpen)), 'words', await page.evaluate(() => document.querySelector('.ProseMirror').innerText.split(/\s+/).length))
  log('  open top:', topScripts(pOpen, 5).join('\n   '))
  // Caret into the middle.
  await page.evaluate(() => { const p = document.querySelectorAll('.ProseMirror p')[125]; p.scrollIntoView({ block: 'center' }) })
  await page.locator('.ProseMirror p').nth(125).click()
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    window.__kp = []; window.__ev = []
    document.addEventListener('keydown', (e) => { const ts = e.timeStamp; requestAnimationFrame(() => { const raf = performance.now(); setTimeout(() => window.__kp.push({ raf: raf - ts, paint: performance.now() - ts }), 0) }) }, true)
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'keydown' || e.name === 'keypress' || e.name === 'input' || e.name === 'beforeinput') window.__ev.push({ n: e.name, d: e.duration, id: e.interactionId, proc: e.processingEnd - e.processingStart, delay: e.processingStart - e.startTime }) }).observe({ type: 'event', durationThreshold: 16, buffered: false })
  })
  await takePerf(page)
  if (phase && process.env.PROFILE) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start') }
  const chars = 'the quick brown fox jumps over '
  for (let i = 0; i < 40; i++) { await page.keyboard.press(chars[i % chars.length] === ' ' ? 'Space' : chars[i % chars.length]); await page.waitForTimeout(120) }
  await page.keyboard.press('Enter'); await page.waitForTimeout(150)
  for (let i = 0; i < 10; i++) { await page.keyboard.press('Backspace'); await page.waitForTimeout(120) }
  if (process.env.PROFILE) { const { profile } = await cdp.send('Profiler.stop'); fs.writeFileSync(`prof-typing-${throttle}.json`, JSON.stringify(profile)) }
  await page.waitForTimeout(400)
  const kp = await page.evaluate(() => window.__kp)
  const ev = await page.evaluate(() => window.__ev)
  const pType = await takePerf(page)
  log(' keydown->rAF', stats(kp.map((x) => x.raf)))
  log(' keydown->after paint', stats(kp.map((x) => x.paint)))
  const byId = new Map(); for (const e of ev) if (e.id) byId.set(e.id, Math.max(byId.get(e.id) || 0, e.d))
  log(' event-timing interactions >=16ms:', byId.size, 'of', kp.length, 'max', Math.max(0, ...byId.values()), 'p95(ev)', r(pct([...byId.values(), ...Array(Math.max(0, kp.length - byId.size)).fill(8)], 95)))
  log(' longtasks during typing', JSON.stringify(summLoaf(pType)))
  log('  typing top:', topScripts(pType, 5).join('\n   '))
  // Autosave after a pause (800 ms debounce) -> long tasks
  await page.keyboard.press('x'); await page.waitForTimeout(2500)
  const pSave = await takePerf(page)
  log(' after-pause (autosave) longtasks', JSON.stringify(summLoaf(pSave)), topScripts(pSave, 3).join(' | '))
  // Scroll smoothness: 240 frames, 40px each.
  await page.evaluate(() => document.querySelector('.pane-scroll').scrollTop = 0)
  await page.waitForTimeout(500); await takePerf(page)
  const fr = await page.evaluate(() => new Promise((res) => {
    const el = document.querySelector('.pane-scroll'); const d = []; let last = performance.now(); let n = 0
    const step = (t) => { d.push(t - last); last = t; el.scrollTop += 40; if (++n < 240 && el.scrollTop + el.clientHeight < el.scrollHeight) requestAnimationFrame(step); else res({ d, h: el.scrollHeight }) }
    requestAnimationFrame((t) => { last = t; requestAnimationFrame(step) })
  }))
  const pScroll = await takePerf(page)
  log(` SCROLL frames=${fr.d.length} scrollHeight=${fr.h} frame p50=${r(pct(fr.d, 50))} p95=${r(pct(fr.d, 95))} max=${r(Math.max(...fr.d))} >20ms=${fr.d.filter((x) => x > 20).length} >50ms=${fr.d.filter((x) => x > 50).length} longtasks`, JSON.stringify(summLoaf(pScroll)))
  log('  scroll top:', topScripts(pScroll, 3).join(' | '))
}

if (phase === 'heap') {
  const { page, cdp } = await setup()
  await readyEditor(page, 'Chapter one')
  await page.waitForTimeout(1000)
  const snap = async () => {
    await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage')
    const h = await cdp.send('Runtime.getHeapUsage'); const d = await cdp.send('Memory.getDOMCounters')
    return { mb: h.usedSize / 1048576, nodes: d.nodes, listeners: d.jsEventListeners, docs: d.documents }
  }
  const s0 = await snap()
  const series = [s0]
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < 10; i++) {
      await readyEditor(page, `Extra ${String(i).padStart(2, '0')}`)
      await page.waitForTimeout(250)
      await readyEditor(page, 'Chapter one')
      await page.waitForTimeout(250)
      if (i === 9) { await page.waitForTimeout(1500); series.push(await snap()) }
    }
  }
  const f = (s) => `${r(s.mb)}MB nodes=${s.nodes} listeners=${s.listeners} docs=${s.docs}`
  log('HEAP start', f(s0)); log(' after 10 cycles', f(series[1])); log(' after 20 cycles', f(series[2]))
  log(' growth/cycle first10', r((series[1].mb - s0.mb) * 1024 / 10), 'KB; second10', r((series[2].mb - series[1].mb) * 1024 / 10), 'KB; nodes/cycle', r((series[2].nodes - series[1].nodes) / 10), 'listeners/cycle', r((series[2].listeners - series[1].listeners) / 10))
  if (process.env.LISTENERS) {
    const { result } = await cdp.send('Runtime.evaluate', { expression: 'window' })
    const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId })
    const c = {}; for (const l of listeners) c[l.type] = (c[l.type] || 0) + 1
    log(' window listeners', listeners.length, JSON.stringify(c))
  }
}

if (phase === 'views') {
  const { page, cdp } = await setup()
  await readyEditor(page, 'Chapter one')
  await page.waitForTimeout(1000)
  const res = () => page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name.replace('http://localhost:5173', '')))
  const kinds0 = [
    { cmd: 'New canvas…', name: 'Board', ready: '.canvas-surface, .canvas-viewport' },
    { cmd: 'New timeline…', name: 'Story', ready: '.timeline-plot, .timeline-empty' },
    { cmd: 'New map…', name: 'World', ready: '.map-setup-card', then: async () => { await page.locator(".map-setup-option:has-text('A blank sheet')").click(); await page.evaluate(() => { window.__lastClick = 0 }); await page.locator(".map-setup-choices .map-button:has-text('A region')").click() }, ready2: '.map-surface:not(.is-loading)' },
  ]
  const kinds = process.env.ONLYMAP ? kinds0.slice(2) : kinds0
  for (const k of kinds) {
    const before = new Set(await res())
    await takePerf(page)
    if (process.env.PROFILE) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start') }
    await page.keyboard.press('Meta+k')
    await page.locator('.ib-palette-input >> visible=true').waitFor()
    await page.keyboard.type(k.cmd, { delay: 5 })
    await page.waitForTimeout(250)
    await page.locator('.ib-palette [role=option]').filter({ hasText: k.cmd }).first().click()
    await page.waitForTimeout(300)
    await page.keyboard.type(k.name, { delay: 5 })
    const t0 = await page.evaluate(() => performance.now())
    await page.keyboard.press('Enter')
    await page.locator(`${k.ready} >> visible=true`).first().waitFor({ timeout: 30000 })
    let tti = (await page.evaluate(() => performance.now())) - t0
    let tti2 = ''
    if (k.then) { await k.then(); await page.locator(`${k.ready2} >> visible=true`).first().waitFor({ timeout: 30000 }); tti2 = ` blank-region click->ready ${r(await page.evaluate(() => performance.now() - window.__lastClick))}ms` }
    await page.waitForTimeout(1500)
    if (process.env.PROFILE) { const { profile } = await cdp.send('Profiler.stop'); fs.writeFileSync(`prof-${k.name}-${throttle}.json`, JSON.stringify(profile)) }
    const p = await takePerf(page)
    const added = (await res()).filter((x) => !before.has(x))
    const srcMods = added.filter((x) => x.startsWith('/src/'))
    const deps = added.filter((x) => x.includes('/node_modules/'))
    log(`${k.cmd} throttle=${throttle} Enter->surface ${r(tti)}ms${tti2} longtasks ${JSON.stringify(summLoaf(p))} new modules src=${srcMods.length} deps=${deps.length}`)
    log('  deps:', deps.map((x) => x.replace(/^.*node_modules\/(\.vite\/deps\/)?/, '').replace(/\?.*$/, '')).slice(0, 12).join(', '))
    log('  src dirs:', [...new Set(srcMods.map((x) => x.split('/').slice(0, 3).join('/')))].join(', '))
    log('  top:', topScripts(p, 4).join('\n   '))
    // Reopen: go back to a chapter, then open the view from the sidebar.
    await readyEditor(page, 'Chapter one'); await page.waitForTimeout(800); await takePerf(page)
    await page.evaluate(() => { window.__lastClick = 0 })
    await page.locator(`.left-sidebar .file-item-label >> text="${k.name}"`).first().click()
    await page.locator(`${k.then ? k.ready2 : k.ready} >> visible=true`).first().waitFor({ timeout: 30000 })
    const reopen = await page.evaluate(() => performance.now() - window.__lastClick)
    await page.waitForTimeout(1200)
    log(`  reopen click->ready ${r(reopen)}ms longtasks ${JSON.stringify(summLoaf(await takePerf(page)))}`)
  }
  // View switch back to editor
  await page.evaluate(() => { window.__lastClick = 0 })
  const back = await readyEditor(page, 'Chapter one'); await page.waitForTimeout(800)
  log(` back to editor ${r(back)}ms longtasks ${JSON.stringify(summLoaf(await takePerf(page)))}`)
}

if (phase === 'idle') {
  const { page, cdp } = await setup()
  await page.addInitScript(() => {})
  await readyEditor(page, 'Chapter one')
  await page.locator('.ProseMirror p').nth(2).click()
  await page.waitForTimeout(20000) // past autosave + 15 s checkpoint
  await page.evaluate(() => {
    const c = window.__idle = { raf: 0, to: 0, iv: 0, toStacks: {} }
    const R = window.requestAnimationFrame; window.requestAnimationFrame = (f) => { c.raf++; return R(f) }
    const T = window.setTimeout; window.setTimeout = (f, ms, ...a) => { c.to++; const k = (new Error().stack.split('\n')[2] || '').trim().replace(/\?[^:]*/, '').replace('http://localhost:5173', ''); c.toStacks[k] = (c.toStacks[k] || 0) + 1; return T(f, ms, ...a) }
    const I = window.setInterval; window.setInterval = (...a) => { c.iv++; return I(...a) }
  })
  await cdp.send('Performance.enable')
  const m0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
  await takePerf(page)
  await page.waitForTimeout(10000)
  const m1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
  const c = await page.evaluate(() => window.__idle)
  const d = (k) => r((m1[k] - m0[k]) * (k.endsWith('Duration') ? 1000 : 1))
  log(`IDLE 10s focused editor: rAF calls=${c.raf} setTimeout=${c.to} setInterval=${c.iv} TaskDuration=${d('TaskDuration')}ms ScriptDuration=${d('ScriptDuration')}ms Layouts=${d('LayoutCount')} StyleRecalcs=${d('RecalcStyleCount')} longtasks=${JSON.stringify(summLoaf(await takePerf(page)))}`)
  log('  timeout callers:', JSON.stringify(Object.entries(c.toStacks).sort((a, b2) => b2[1] - a[1]).slice(0, 5)))
}

await b.close()
