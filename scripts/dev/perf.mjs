/**
 * perf.mjs — the page's speed on `/?mock`, measured the same way every time.
 *
 *   node scripts/dev/perf.mjs <scenario|all> [--prod] [--throttle 1|4] [--runs N] [--json <file>] [--port N]
 *   node scripts/dev/perf.mjs ab <scenario,…|bundle> --base <git-ref> …   (the A/B gate: perf/ab.mjs)
 *   node scripts/dev/perf.mjs bundle [--find <string>] [--json <file>]   (sizes: perf/bundle.mjs)
 *
 *   scenarios  load, project, docopen, typing, scroll, views, heap, idle (scenarios.mjs)
 *   --prod     the production build (vite build + vite preview, perf/prod.mjs), not the dev server
 *   --throttle CPU slowdown through DevTools (default 1)
 *   --runs     runs per scenario, each on a fresh page (default 20; heap and idle 3)
 *   --json     write every run's values, the primaries and the top LoAF scripts
 *   --port     where it starts `npm run dev` (default 5191), stopped when it ends
 *
 * Prints, per scenario, each metric's median and p95 across runs (primaries starred:
 * the A/B gate tests those) and the scripts that took longest in long animation
 * frames. It needs playwright-core (`npm i --no-save playwright-core`) and its Chromium,
 * or CHROMIUM pointing at one; without them it exits 2.
 *
 * Without --prod the numbers are the Vite dev build's: React in development mode, under
 * StrictMode. Compare runs with each other, not with what a writer sees in the app.
 */
import fs from 'node:fs'
import { SCENARIOS } from './perf/scenarios.mjs'
import { launch, startDev, quantile, round, topScripts } from './perf/page.mjs'

const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const [which] = args
if (which === 'ab') process.exit(await (await import('./perf/ab.mjs')).ab(args.slice(1)))
if (which === 'bundle') process.exit(await (await import('./perf/bundle.mjs')).bundle(args.slice(1)))
const names = which === 'all' ? Object.keys(SCENARIOS) : [which]
if (!which || names.some((name) => !SCENARIOS[name])) {
  console.error(`Usage: perf.mjs <${Object.keys(SCENARIOS).join('|')}|all|bundle> [--prod] [--throttle 1|4] [--runs N] [--json <file>] [--port N]`)
  process.exit(1)
}
const throttle = Number(flag('throttle', 1))
const port = Number(flag('port', 5191))
const json = flag('json')
const prod = args.includes('--prod')

/** Runs one scenario `runs` times: every metric's values, in run order, and their LoAFs. */
async function measure(browser, name, env, runs) {
  const scenario = SCENARIOS[name]
  const samples = {}
  const loaf = []
  for (let run = 0; run < runs; run += 1) {
    const result = await scenario.once(browser, env)
    for (const [metric, value] of Object.entries(result.values)) (samples[metric] ??= []).push(value)
    loaf.push(...result.loaf)
    process.stderr.write(`\r${name} ${run + 1}/${runs}`)
  }
  process.stderr.write('\n')
  return { primary: scenario.primary, samples, loaf: topScripts(loaf, 8) }
}

function report(name, { primary, samples, loaf }) {
  console.log(`\n${name} (${prod ? 'prod' : 'dev'}, throttle ${throttle}, n=${samples[Object.keys(samples)[0]].length})`)
  for (const [metric, values] of Object.entries(samples)) {
    const star = primary[metric] ? '*' : ' '
    console.log(`  ${star} ${metric.padEnd(18)} median ${String(round(quantile(values, 0.5))).padStart(8)}   p95 ${String(round(quantile(values, 0.95))).padStart(8)}`)
  }
  if (loaf.length) console.log(`  LoAF scripts:\n    ${loaf.join('\n    ')}`)
}

const browser = await launch()
const server = prod ? await (await import('./perf/prod.mjs')).serveProd(port) : await startDev(port)
const results = {}
try {
  for (const name of names) {
    const runs = Number(flag('runs', SCENARIOS[name].runs ?? 20))
    results[name] = await measure(browser, name, { url: server.url, throttle, mock: server.mock }, runs)
    report(name, results[name])
  }
} finally {
  await browser.close()
  server.stop()
}
if (json) fs.writeFileSync(json, JSON.stringify({ throttle, prod, at: new Date().toISOString(), scenarios: results }, null, 2))
