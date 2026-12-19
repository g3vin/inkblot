#!/usr/bin/env node
/**
 * layout.mjs — where things sit on every surface in design-review/surfaces.json: the boxes
 * of its text and controls, text clipped by its box, purposeful ellipses, and neighbouring
 * controls that overlap. For font fallbacks (fonts blocked against loaded), right-to-left
 * layout and longer translations. It opens each surface as capture.mjs does, against
 * scripts/dev/tauri-mock.js, in the light theme.
 *
 *   npm run dev                                          # in another terminal
 *   node scripts/dev/layout.mjs                          # probe everything → design-review/out/layout/<run>.json
 *   node scripts/dev/layout.mjs --dir rtl --locale ar    # with <html dir="rtl" lang="ar">
 *   node scripts/dev/layout.mjs --only editor-text --boxes --run loaded
 *   node scripts/dev/layout.mjs --only editor-text --boxes --block-fonts --run blocked
 *   node scripts/dev/layout.mjs --diff design-review/out/layout/loaded.json design-review/out/layout/blocked.json
 *
 * A clip is text overflowing a box that doesn't scroll on that axis (scroll size past the
 * client size), or a line of text (or a textless control) partly cut off by its nearest
 * ancestor that clips overflow; one wholly outside it (a pager's other page, a paragraph's
 * lines on the next page) is not counted. With `text-overflow: ellipsis` or a line clamp
 * on either it is an ellipsis instead, counted apart. An overlap is two visible controls
 * close in the tree (not one inside the
 * other) whose boxes intersect. The rules are in layout/probe.mjs.
 *
 * Options: --run <name> (default the sha), --only <glob>, --viewports desktop,ipad, --jobs
 * <n> (default 4), --boxes (keep every box, for --diff), --block-fonts (abort web-font
 * requests, so the fallback stack renders), --dir ltr|rtl, --locale <tag>, --diff <a> <b>
 * (the largest move per element, in px), --allow-failed (exit 0 though a surface didn't
 * open; by default that exits 1, after writing the JSON). Environment: BASE_URL, CHROMIUM
 * (see capture.mjs).
 */
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { diffBoxes, findings } from './layout/probe.mjs'
import { VIEWPORTS, cli, launch, pick, pool, preparePage, repo, settle, shots } from './surfaces.mjs'

const OUT = path.join(repo, 'design-review/out/layout')
const ATTEMPTS = 2
const { args, opt, opts } = cli()
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const shotName = ([surface, , viewport]) => `${surface.id}-${viewport}`

// Runs in the page: every visible element that holds text or is a control, keyed by its
// child-index path from <body> so two runs of the same DOM name it the same.
function collect() {
  const CONTROL = 'button, a[href], input, select, textarea, [role=button], [role=tab], [role=menuitem], [role=option], [role=switch], [role=checkbox], [role=radio], [role=slider]'
  const FIELD = new Set(['INPUT', 'TEXTAREA', 'SELECT'])
  const round = (v) => Math.round(v * 100) / 100
  const scrolls = (v) => v === 'auto' || v === 'scroll'
  const cuts = (v) => v === 'hidden' || v === 'clip'
  const endsInEllipsis = (style) => style.textOverflow === 'ellipsis' || style.webkitLineClamp !== 'none'
  // The nearest ancestor that doesn't let overflow show. A fixed element escapes every
  // ancestor's clip, so one on the way up ends the search.
  const clipOf = (el) => {
    for (let node = el; node.parentElement; node = node.parentElement) {
      if (getComputedStyle(node).position === 'fixed') return null
      const style = getComputedStyle(node.parentElement)
      if (style.overflowX === 'visible' && style.overflowY === 'visible') continue
      const r = node.parentElement.getBoundingClientRect()
      return { box: [r.x, r.y, r.width, r.height].map(round), axes: [cuts(style.overflowX), cuts(style.overflowY)], ellipsis: endsInEllipsis(style) }
    }
    return null
  }
  // The boxes of an element's own text, a line (or a fragment of one) each.
  const linesOf = (el) => [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim()).flatMap((n) => {
    const range = document.createRange()
    range.selectNodeContents(n)
    return [...range.getClientRects()].filter((r) => r.width && r.height).map((r) => [r.x, r.y, r.width, r.height].map(round))
  })
  const out = []
  const walk = (el, key) => {
    for (const [i, child] of [...el.children].entries()) {
      const childKey = `${key}>${i}`
      walk(child, childKey)
      if (!(child instanceof HTMLElement) || !child.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue
      const control = child.matches(CONTROL)
      const text = [...child.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim())
      const r = child.getBoundingClientRect()
      if (!(control || text) || !r.width || !r.height) continue
      const style = getComputedStyle(child)
      const field = FIELD.has(child.tagName) || child.isContentEditable
      const clip = clipOf(child)
      out.push({
        key: childKey,
        name: [child.tagName.toLowerCase(), ...[...child.classList].slice(0, 2)].join('.'),
        box: [r.x, r.y, r.width, r.height].map(round),
        control,
        text,
        scroll: [field || scrolls(style.overflowX), field || scrolls(style.overflowY)],
        sw: child.scrollWidth,
        cw: child.clientWidth,
        sh: child.scrollHeight,
        ch: child.clientHeight,
        ellipsis: endsInEllipsis(style),
        clip,
        lines: clip && text ? linesOf(child) : [],
      })
    }
  }
  walk(document.body, 'body')
  return out
}

// A surface can still be moving after its settle when the machine is busy (a map easing
// to its fit scales its scale bar), so the boxes are kept once two readings agree.
async function steady(page) {
  let last = await page.evaluate(collect)
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(250)
    const now = await page.evaluate(collect)
    if (JSON.stringify(now) === JSON.stringify(last)) return now
    last = now
  }
  return last
}

async function probeShot(browser, [surface, , viewport]) {
  const context = await browser.newContext({ ...VIEWPORTS[viewport], colorScheme: 'light', reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    const run = await preparePage(page, surface)
    if (args.includes('--block-fonts')) await page.route((url) => /\.(woff2?|ttf|otf)$/.test(url.pathname), (route) => route.abort())
    const [dir, lang] = [opt('dir'), opt('locale')]
    if (dir || lang) {
      // An init script runs before <html> exists, so the attributes go on once it is parsed.
      await page.addInitScript(([d, l]) => {
        addEventListener('DOMContentLoaded', () => {
          if (d) document.documentElement.dir = d
          if (l) document.documentElement.lang = l
        })
      }, [dir, lang])
    }
    await run(surface.steps)
    await settle(page, surface)
    const elements = await steady(page)
    const found = findings(elements)
    const named = new Set([...found.clips, ...found.ellipses, ...found.overlaps.flat()])
    return {
      ...found,
      names: Object.fromEntries(elements.filter((el) => named.has(el.key)).map((el) => [el.key, el.name])),
      boxes: Object.fromEntries(elements.map((el) => [el.key, el.box])),
    }
  } finally {
    await context.close()
  }
}

function sha() {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: repo }).toString().trim()
  } catch {
    return 'nosha'
  }
}

async function probe() {
  const started = Date.now()
  const viewports = opts('viewports').length ? opts('viewports') : Object.keys(VIEWPORTS)
  const jobs = shots(pick(opts('only')), ['light'], viewports)
  const browser = await launch()
  const results = await pool(jobs, Number(opt('jobs', 4)), async (job) => {
    let error
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      try {
        const r = await probeShot(browser, job)
        console.log(`${String(r.clips.length).padStart(3)} clip ${String(r.ellipses.length).padStart(3)} ellipsis ${String(r.overlaps.length).padStart(3)} overlap  ${shotName(job)}`)
        return r
      } catch (e) {
        error = e.message.split('\n')[0]
      }
    }
    console.log(`FAIL ${shotName(job)}  ${error}`)
    return { error }
  })
  await browser.close()
  const out = { sha: sha(), dir: opt('dir', 'ltr'), locale: opt('locale', 'en'), blockFonts: args.includes('--block-fonts'), shots: {}, failed: {} }
  if (args.includes('--boxes')) out.boxes = {}
  jobs.forEach((job, i) => {
    const { boxes, error, ...rest } = results[i]
    if (error) out.failed[shotName(job)] = error
    else {
      out.shots[shotName(job)] = rest
      if (out.boxes) out.boxes[shotName(job)] = boxes
    }
  })
  fs.mkdirSync(OUT, { recursive: true })
  const file = path.join(OUT, `${opt('run', out.sha)}.json`)
  fs.writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`)
  const sum = (kind) => Object.values(out.shots).reduce((n, s) => n + s[kind].length, 0)
  console.log(`\n${Object.keys(out.shots).length} probed, ${Object.keys(out.failed).length} failed in ${((Date.now() - started) / 1000).toFixed(0)}s → ${path.relative(repo, file)}`)
  console.log(`clips ${sum('clips')}, ellipses ${sum('ellipses')}, overlaps ${sum('overlaps')}`)
  const worst = Object.entries(out.shots).map(([shot, s]) => [shot, s.clips.length + s.overlaps.length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1])
  if (worst.length) console.log(`most clips and overlaps: ${worst.slice(0, 8).map(([shot, n]) => `${shot} ${n}`).join(', ')}`)
  // A shot that didn't open has no counts: 0 clips must not read as clean.
  if (Object.keys(out.failed).length && !args.includes('--allow-failed')) process.exitCode = 1
}

function diff([a, b]) {
  const [before, after] = [readJson(a), readJson(b)]
  if (!before.boxes || !after.boxes) throw new Error('--diff needs two runs made with --boxes')
  const shotsDiff = diffBoxes(before.boxes, after.boxes)
  for (const [shot, d] of Object.entries(shotsDiff)) {
    const top = d.moves.slice(0, 3).map(([key, px]) => `${key} ${px}px`).join(', ')
    console.log(`${String(d.max).padStart(8)}px  ${shot}${top ? `  (${top})` : ''}${d.gone.length + d.added.length ? `  ${d.gone.length} gone, ${d.added.length} added` : ''}`)
  }
  console.log(`largest move: ${Math.max(0, ...Object.values(shotsDiff).map((d) => d.max))}px across ${Object.keys(shotsDiff).length} shots`)
}

if (args.includes('--diff')) diff(args.slice(args.indexOf('--diff') + 1).filter((x) => !x.startsWith('--')))
else await probe()
