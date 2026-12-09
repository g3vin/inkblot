/**
 * The A/B regression gate's statistics (scripts/dev/perf/stats.mjs), checked offline.
 *
 * The gate decides whether a change may merge, so its error rates are tested, not
 * assumed: published reference values for the tests, then simulated families drawn from
 * real harness noise (perfstats-fixture.json, six primaries from 20 runs of
 * `perf.mjs all --throttle 4`) for the false-failure rate and the power at the MDS the
 * gate reports. Every random draw is seeded, so a failure here is a real change.
 */
import fs from 'node:fs'
import { ok } from './assert.mjs'

const { mannWhitney, holm, rng, minimumDetectable, DEFAULT_RUNS } = await import('../../scripts/dev/perf/stats.mjs')
const fixture = JSON.parse(fs.readFileSync(new URL('./perfstats-fixture.json', import.meta.url), 'utf8'))
const close = (a, b, within) => Math.abs(a - b) <= within

/* ---- Mann-Whitney U against published values ---- */

// Hollander & Wolfe (1973), p. 69, the example in R's ?wilcox.test: W = 35, exact p = 0.1272.
const x = [0.80, 0.83, 1.89, 1.04, 1.45, 1.38, 1.91, 1.64, 0.73, 1.46]
const y = [1.15, 0.88, 0.90, 0.74, 1.21]
const textbook = mannWhitney(y, x)
ok('Hollander & Wolfe: U is 35', textbook.u === 35)
ok('Hollander & Wolfe: the exact one-sided p is 0.1272', close(textbook.p, 0.1272, 5e-5))

// The tortoise-and-hare race (finishing order T H H H H H T T T T T H): U_T = 11, U_H = 25,
// U_T counting the pairs where a tortoise finishes first (a later place is "larger").
const order = 'THHHHHTTTTTH'
const finish = (who) => [...order].flatMap((c, place) => (c === who ? [place] : []))
ok('tortoise and hare: U for the tortoises is 11', mannWhitney(finish('T'), finish('H')).u === 11)
ok('tortoise and hare: U for the hares is 25', mannWhitney(finish('H'), finish('T')).u === 25)

// With ties it takes the normal approximation; R's wilcox.test(b, a, "greater") gives 0.006267.
const tied = mannWhitney([1, 2, 2, 3, 3, 3, 4, 5, 6, 7, 7, 8], [3, 4, 5, 5, 6, 7, 8, 8, 9, 9, 10, 12])
ok('with ties, U and p match R (115.5, 0.006267)', tied.u === 115.5 && close(tied.p, 0.006267, 5e-6))
ok('identical samples are never worse', mannWhitney([5, 5, 5], [5, 5, 5]).p === 1)

/* ---- Holm ---- */

const adjusted = holm([0.01, 0.04, 0.03, 0.005])
ok('Holm adjusts a known vector as R\'s p.adjust does', [0.03, 0.06, 0.06, 0.02].every((p, i) => close(adjusted[i], p, 1e-12)))

/* ---- the whole gate on simulated families ---- */

const ALPHA = 0.05, RUNS = DEFAULT_RUNS
const metrics = Object.values(fixture.metrics)
const random = rng(42)
const draw = (values) => Array.from({ length: RUNS }, () => values[Math.floor(random() * values.length)])
/** One pass of a six-metric family, `shifts[i]` added to head's metric i: which fail. */
const pass = (shifts = []) => holm(metrics.map(({ values }, i) => mannWhitney(draw(values), draw(values).map((v) => v + (shifts[i] ?? 0))).p)).map((p) => p < ALPHA)

let failedOnce = 0, failedTwice = 0
for (let family = 0; family < 2000; family += 1) {
  const first = pass()
  if (!first.some(Boolean)) continue
  failedOnce += 1
  const second = pass()
  if (first.some((worse, i) => worse && second[i])) failedTwice += 1
}
ok(`null families fail one pass 3.5–6.5% of the time (${failedOnce / 20}%)`, failedOnce / 2000 >= 0.035 && failedOnce / 2000 <= 0.065)
ok(`null families fail the rerun protocol ≤1% of the time (${failedTwice / 20}%)`, failedTwice / 2000 <= 0.01)

for (const [i, [name, { kind, values }]] of Object.entries(fixture.metrics).entries()) {
  const mds = minimumDetectable(values, { kind, n: RUNS, alpha: ALPHA / metrics.length })
  const power = (shift) => {
    let caught = 0
    for (let rep = 0; rep < 1000; rep += 1) {
      const shifts = []
      shifts[i] = shift
      if (pass(shifts)[i] && pass(shifts)[i]) caught += 1
    }
    return caught / 1000
  }
  const atMds = power(mds), atDouble = power(2 * mds)
  ok(`${name}: the protocol catches its MDS (${mds.toFixed(1)}) with power ≥0.8 (${atMds})`, atMds >= 0.8)
  ok(`${name}: and twice its MDS with power ≥0.99 (${atDouble})`, atDouble >= 0.99)
}
