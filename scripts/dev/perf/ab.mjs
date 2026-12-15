/**
 * ab.mjs — `perf.mjs ab`: is this tree slower than a base ref? The regression gate of
 * the core-health plan (.claude/plans/core/PLAN.md → "Regression rule").
 *
 * The base ref is checked out into a temporary git worktree (sharing this node_modules)
 * and both sides are served at once, on --port and the next, trading ports halfway
 * through each pass. Each round runs every scenario once per side, alternating which side
 * goes first. All primaries of all listed scenarios form one family: a one-sided
 * Mann-Whitney U each, Holm-corrected at α = 0.05. A failing pass is rerun once in full,
 * and the gate fails only if the same metric is worse both times.
 *
 * The harness, its seed and (with --prod) the mock come from this tree and drive both
 * sides. The hooks (--inject-delay, --slow-chunk) apply to head only, to prove the gate
 * catches a slowdown.
 *
 * Exits 0 (no regression), 1 (a regression that reproduced), 2 (no browser), 3 (a
 * primary's minimum detectable slowdown is over its limit: add --runs), 4 (bad usage),
 * 5 (a run failed twice in a row: the harness, not a verdict).
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { SCENARIOS } from './scenarios.mjs'
import { launch, startDev, repo, round } from './page.mjs'
import { build, mockSource } from './prod.mjs'
import { mannWhitney, holm, median, minimumDetectable, mdsLimit, DEFAULT_RUNS } from './stats.mjs'

const ALPHA = 0.05

export const USAGE = `perf.mjs ab <scenario,…> --base <git-ref> [--runs N] [--after 0,3000] [--prod] [--throttle 1|4]
       perf.mjs ab bundle --base <git-ref>   (sizes, not timings: fails on any growth; perf/bundle.mjs)
                     [--inject-delay <ms>] [--slow-chunk <url-part>:<ms>] [--port N] [--json <file>]
  --runs          runs per side (default 160: typing's p95 paint needs about that to see a 5% slowdown)
  --after         ms to wait after the project opens, for scenarios that read env.after; each
                  value is its own set of primaries in the family
  --prod          compare production builds (vite build + vite preview) instead of the dev server
  --inject-delay  head only: busy-wait this long on every keydown
  --slow-chunk    head only: hold responses whose URL contains <url-part> for <ms>
  --json          write every pass's samples and verdicts
  Measured cost of one run on one side, --prod --throttle 4 (a pass is 2 × runs × the sum, plus
  ~1 min of builds; a rerun doubles it): load 5 s, project 4 s, docopen 6 s, typing 13 s,
  scroll 9 s, views 20 s, heap 22 s, idle 34 s. So typing,project at 160 runs is about 95 min.`

/** One run on a fresh page, retried once: a page that never settles is the machine, not the code. */
async function once(browser, name, env, side) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await SCENARIOS[name].once(browser, env)
    } catch (error) {
      for (const context of browser.contexts()) await context.close()
      if (attempt === 2) throw Object.assign(error, { harness: `${name} failed twice on ${side}` })
      console.error(`\n${name} failed on ${side}, retrying once: ${error.message.split('\n')[0]}`)
    }
  }
}

/** Resolves once nothing answers at `url`, so its port can be bound again. */
async function closed(url) {
  for (let waited = 0; waited < 20000; waited += 250) {
    try { await fetch(url) } catch { return }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`${url} still answers 20 s after its server was stopped`)
}

const fail = (message) => { console.error(`${message}\n\n${USAGE}`); return 4 }
const time = (ms) => `${Math.floor(ms / 60000)}m${String(Math.round(ms / 1000) % 60).padStart(2, '0')}s`

export async function ab(args) {
  const flag = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback }
  const names = (args[0] ?? '').split(',').filter(Boolean)
  const ref = flag('base')
  if (!names.length || args[0].startsWith('--')) return fail('Name the scenarios to compare.')
  if (names.length === 1 && names[0] === 'bundle') return ref ? (await import('./bundle.mjs')).abBundle(ref) : fail('--base <git-ref> is required.')
  if (names.some((name) => !SCENARIOS[name])) return fail(`Scenarios: ${Object.keys(SCENARIOS).join(', ')}.`)
  if (!ref) return fail('--base <git-ref> is required.')
  const runs = Number(flag('runs', DEFAULT_RUNS))
  const afterFlag = flag('after')
  const afters = afterFlag === undefined ? [undefined] : afterFlag.split(',').map(Number)
  const throttle = Number(flag('throttle', 1))
  const port = Number(flag('port', 5191))
  const prod = args.includes('--prod')
  const injectDelay = Number(flag('inject-delay', 0))
  const [chunk, chunkMs] = (flag('slow-chunk') ?? '').split(/:(?=\d+$)/)
  const slowChunk = chunk ? { pattern: chunk, ms: Number(chunkMs) } : undefined

  // Every primary of every scenario at every --after: the family Holm corrects across.
  const family = names.flatMap((name) => afters.flatMap((after) => Object.entries(SCENARIOS[name].primary).map(([metric, kind]) => (
    { key: `${name}${after === undefined ? '' : `@${after}`}.${metric}`, name, after, metric, kind }
  ))))

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkblot-ab-'))
  const tree = path.join(dir, 'base')
  // Runs on every exit, a signal's included (startDev's handlers exit the process).
  const cleanup = () => {
    try { execFileSync('git', ['worktree', 'remove', '--force', tree], { cwd: repo, stdio: 'ignore' }) } catch { /* never added */ }
    execFileSync('git', ['worktree', 'prune'], { cwd: repo, stdio: 'ignore' })
    fs.rmSync(dir, { recursive: true, force: true })
  }
  process.once('exit', cleanup)
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) process.once(signal, () => process.exit(code))

  const browser = await launch()
  const servers = []
  try {
    execFileSync('git', ['worktree', 'add', '--detach', tree, ref], { cwd: repo, stdio: 'ignore' })
    fs.symlinkSync(path.join(repo, 'node_modules'), path.join(tree, 'node_modules'))
    if (prod) {
      console.error('Building both sides…')
      build(tree, path.join(dir, 'dist-base'))
      build(repo, path.join(dir, 'dist-head'))
    }
    const mock = prod ? mockSource() : undefined
    // A side that keeps one port, start slot and server cwd measured ~1.4% faster on
    // typing in null runs. So a prod preview always runs from this tree (only outDir
    // differs), and each pass swaps the ports and start order halfway through.
    let envs
    const serveBoth = async (swap) => {
      for (const server of servers.splice(0)) { server.stop(); await closed(server.url) }
      const started = {}
      for (const [i, side] of (swap ? ['head', 'base'] : ['base', 'head']).entries()) {
        const server = await startDev(port + i, prod || side === 'head' ? repo : tree, prod ? path.join(dir, `dist-${side}`) : undefined)
        servers.push(server)
        started[side] = { url: server.url, throttle, mock }
      }
      envs = { base: started.base, head: { ...started.head, injectDelay, slowChunk } }
    }

    const pass = async (label) => {
      const samples = { base: {}, head: {} }
      const started = Date.now()
      for (let run = 0; run < runs; run += 1) {
        if (run === 0 || run === Math.floor(runs / 2)) await serveBoth(run > 0)
        for (const name of names) {
          for (const after of afters) {
            for (const side of run % 2 ? ['head', 'base'] : ['base', 'head']) {
              const { values } = await once(browser, name, { ...envs[side], after }, side)
              for (const member of family) {
                if (member.name === name && member.after === after) (samples[side][member.key] ??= []).push(values[member.metric])
              }
            }
          }
        }
        const left = (Date.now() - started) / (run + 1) * (runs - run - 1)
        process.stderr.write(`\r${label}: round ${run + 1}/${runs}, about ${time(left)} left   `)
      }
      process.stderr.write('\n')
      const ps = family.map(({ key }) => mannWhitney(samples.base[key], samples.head[key]).p)
      const adjusted = holm(ps)
      return { samples, results: family.map((member, i) => ({ ...member, p: ps[i], adjusted: adjusted[i], worse: adjusted[i] < ALPHA })) }
    }

    console.error(`ab: ${names.join(', ')} · base ${ref} · ${runs} runs per side · throttle ${throttle}${prod ? ' · prod' : ' · dev'}`)
    const first = await pass('pass 1')
    const mds = Object.fromEntries(family.map(({ key, kind }) => {
      const base = first.samples.base[key]
      return [key, { value: minimumDetectable(base, { kind, n: runs, alpha: ALPHA / family.length }), limit: mdsLimit(base, kind) }]
    }))
    report(first, mds, 'Pass 1')
    const passes = [first]
    const save = () => flag('json') && fs.writeFileSync(flag('json'), JSON.stringify({ ref, runs, throttle, prod, mds, passes }, null, 1))
    save()
    let reproduced = []
    if (first.results.some((r) => r.worse)) {
      console.log('\nPass 1 found a slowdown; running the whole family once more.')
      const second = await pass('pass 2')
      report(second, mds, 'Pass 2')
      passes.push(second); save()
      reproduced = first.results.filter((r, i) => r.worse && second.results[i].worse).map((r) => r.key)
      console.log(reproduced.length ? `\nFAIL: worse in both passes: ${reproduced.join(', ')}` : '\nPass 2 did not reproduce it: no regression.')
    }
    if (reproduced.length) return 1
    const weak = family.filter(({ key }) => mds[key].value > mds[key].limit).map(({ key }) => key)
    if (weak.length) { console.log(`\nUNDERPOWERED: ${weak.join(', ')} can't see a slowdown at the limit. Add --runs.`); return 3 }
    console.log('\nPASS: no primary is worse.')
    return 0
  } catch (error) {
    if (!error.harness) throw error
    console.error(`\nHARNESS ERROR: ${error.harness}; no verdict.\n${error.message}`)
    return 5
  } finally {
    await browser.close()
    for (const server of servers) server.stop()
  }
}

function report({ samples, results }, mds, title) {
  console.log(`\n${title}  (* = worse after Holm; MDS = the smallest slowdown the protocol catches, ≥0.8 power)`)
  console.log(`  ${'metric'.padEnd(26)}${'base'.padStart(9)}${'head'.padStart(9)}${'Δ%'.padStart(7)}${'p'.padStart(8)}${'Holm p'.padStart(8)}${'MDS'.padStart(9)}${'limit'.padStart(8)}`)
  for (const { key, p, adjusted, worse } of results) {
    const base = median(samples.base[key]), head = median(samples.head[key])
    const change = base ? `${round((head - base) / base * 100)}` : '–'
    console.log(`${worse ? '*' : ' '} ${key.padEnd(26)}${String(round(base)).padStart(9)}${String(round(head)).padStart(9)}${change.padStart(7)}${p.toFixed(3).padStart(8)}${adjusted.toFixed(3).padStart(8)}${String(round(mds[key].value)).padStart(9)}${String(round(mds[key].limit)).padStart(8)}`)
  }
}
