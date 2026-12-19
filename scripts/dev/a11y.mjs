#!/usr/bin/env node
/**
 * a11y.mjs — axe-core's WCAG 2.2 A and AA rules on every surface in
 * design-review/surfaces.json, in every theme and at both sizes, ratcheted against
 * scripts/a11y-baseline.json: a screenshot's failing elements per rule may only fall
 * (the comparison is a11y/ratchet.mjs). It opens each surface as capture.mjs does, against
 * scripts/dev/tauri-mock.js.
 *
 *   npm run dev                                          # in another terminal
 *   node scripts/dev/a11y.mjs                            # scan everything, check the baseline
 *   node scripts/dev/a11y.mjs --only 'sheet-*'           # some surfaces (a glob on the id)
 *   node scripts/dev/a11y.mjs --scan-only --run light    # scan, write, don't check (a CI shard)
 *   node scripts/dev/a11y.mjs --check a.json b.json      # merge scans, check every shot
 *   node scripts/dev/a11y.mjs … --update-baseline        # record the counts (only ever DOWN)
 *
 * A scan writes design-review/out/a11y/<run>.json: the counts per shot and rule, and the
 * elements that fail (axe's selectors) for fixing them. The check fails if any count rose
 * or an expected shot is missing (a scan only expects its own themes, sizes and surfaces;
 * --check expects them all). Counts that fell are reported, to be locked in with
 * --update-baseline, which refuses a rise unless --force. Record the baseline from CI's
 * scans (the `a11y-*` artifacts): a Mac's can differ where font rendering moves contrast
 * or layout.
 *
 * Options: --run <name> (default the sha), --only <glob>, --themes, --viewports, --jobs <n>
 * (default 4), --scan-only, --check <files…>, --update-baseline, --force. Environment:
 * BASE_URL, CHROMIUM (see capture.mjs).
 */
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import axe from 'axe-core'
import { compare, lower, totals } from './a11y/ratchet.mjs'
import { THEMES, VIEWPORTS, catalogue, cli, colorScheme, launch, pick, pool, preparePage, repo, settle, shots } from './surfaces.mjs'

// axe has no wcag22a tag: WCAG 2.2's only new A criteria carry wcag2a or wcag21a. Rules axe
// marks experimental or deprecated don't run, as in axe's own default.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const BASELINE = path.join(repo, 'scripts/a11y-baseline.json')
const OUT = path.join(repo, 'design-review/out/a11y')
const ATTEMPTS = 3

const { args, opt, opts } = cli()
const name = ([surface, theme, viewport]) => `${surface.id}-${theme}-${viewport}`
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

async function scanShot(browser, [surface, theme, viewport]) {
  const context = await browser.newContext({ ...VIEWPORTS[viewport], colorScheme: colorScheme(theme), reducedMotion: 'reduce', bypassCSP: true })
  try {
    const page = await context.newPage()
    const run = await preparePage(page, surface, { theme })
    await run(surface.steps)
    await settle(page, surface)
    await page.addScriptTag({ content: axe.source })
    const violations = await page.evaluate(
      (tags) => window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] }).then((r) => r.violations),
      TAGS,
    )
    return {
      counts: Object.fromEntries(violations.map((v) => [v.id, v.nodes.length])),
      targets: Object.fromEntries(violations.map((v) => [v.id, v.nodes.map((n) => n.target.join(' '))])),
    }
  } finally {
    await context.close()
  }
}

async function scan() {
  const surfaces = pick(opts('only'))
  const themes = opts('themes').length ? opts('themes') : THEMES
  const viewports = opts('viewports').length ? opts('viewports') : Object.keys(VIEWPORTS)
  const jobs = shots(surfaces, themes, viewports)
  const browser = await launch()
  const results = await pool(jobs, Number(opt('jobs', 4)), async (job) => {
    // A surface that times out on a busy machine gets another go before it counts as missing.
    let error
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      try {
        const result = await scanShot(browser, job)
        console.log(`${String(Object.values(result.counts).reduce((a, b) => a + b, 0)).padStart(4)} ${name(job)}`)
        return result
      } catch (e) {
        error = e.message.split('\n')[0]
      }
    }
    console.log(`FAIL ${name(job)}  ${error}`)
    return { error }
  })
  await browser.close()
  const out = { sha: sha(), axe: axe.version, tags: TAGS, counts: {}, targets: {}, failed: {} }
  jobs.forEach((job, i) => {
    const { counts, targets, error } = results[i]
    if (error) out.failed[name(job)] = error
    else [out.counts[name(job)], out.targets[name(job)]] = [counts, targets]
  })
  fs.mkdirSync(OUT, { recursive: true })
  const file = path.join(OUT, `${opt('run', out.sha)}.json`)
  fs.writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`)
  console.log(`\n${Object.keys(out.counts).length} scanned, ${Object.keys(out.failed).length} failed → ${path.relative(repo, file)}`)
  return { counts: out.counts, expected: jobs.map(name) }
}

function sha() {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: repo }).toString().trim()
  } catch {
    return 'nosha'
  }
}

function check({ counts, expected }) {
  const baseline = fs.existsSync(BASELINE) ? readJson(BASELINE) : {}
  if (args.includes('--update-baseline')) {
    const known = new Set(shots(catalogue.surfaces).map(name))
    const { next, refused } = lower(baseline, counts, { known, force: args.includes('--force') })
    for (const r of refused) console.error(`refusing to raise ${r.shot} ${r.rule} from ${r.was} to ${r.now}; fix the new violations instead`)
    fs.writeFileSync(BASELINE, `${JSON.stringify(next, null, 2)}\n`)
    const { total } = totals(next)
    console.log(`baseline: ${total} failing elements across ${Object.keys(next).length} screenshots`)
    return refused.length ? 1 : 0
  }
  const { worse, better, missing } = compare(baseline, counts, expected)
  for (const w of worse) console.error(`✗ ${w.shot}: ${w.rule} ${w.now}, baseline allows ${w.was}${w.isNew ? ' (a new screenshot)' : ''}`)
  for (const shot of missing) console.error(`✗ ${shot}: not scanned`)
  const { total, rules } = totals(counts)
  console.log(`${total} failing elements in ${Object.keys(counts).length} screenshots: ${rules.map(([rule, n]) => `${rule} ${n}`).join(', ') || 'none'}`)
  if (better.length) console.log(`↓ ${better.length} count(s) fell — run \`node scripts/dev/a11y.mjs … --update-baseline\` to lock them in.`)
  if (!worse.length && !missing.length) console.log('✓ a11y: no screenshot gained a violation')
  return worse.length || missing.length ? 1 : 0
}

if (args.includes('--check')) {
  const files = args.slice(args.indexOf('--check') + 1).filter((a) => !a.startsWith('--'))
  const counts = Object.assign({}, ...files.map((file) => readJson(file).counts))
  process.exitCode = check({ counts, expected: shots(catalogue.surfaces).map(name) })
} else {
  const result = await scan()
  if (!args.includes('--scan-only')) process.exitCode = check(result)
}
