/**
 * stats.mjs — the A/B gate's statistics (perf.mjs ab): a one-sided Mann-Whitney U per
 * metric, Holm's correction across the family, and the minimum detectable slowdown
 * (MDS) of the two-run protocol, estimated by resampling the base side.
 *
 * Every metric is "larger is worse", so each test asks only whether head is larger.
 * Pure functions with a seeded random source, so tests/unit/perfstats.mjs can check them
 * offline and the same samples always give the same verdict.
 */

/** Runs per side when `ab` isn't given --runs: typing's p95 paint needs about this many to see 5%. */
export const DEFAULT_RUNS = 120

/** A seeded uniform [0, 1) source (mulberry32). */
export function rng(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Upper tail of the standard normal (Abramowitz & Stegun 7.1.26, error < 1.5e-7). */
function normalUpper(z) {
  const x = Math.abs(z) / Math.SQRT2
  const t = 1 / (1 + 0.3275911 * x)
  const erfc = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x)
  return z >= 0 ? erfc / 2 : 1 - erfc / 2
}

const exactTables = new Map()

/** P(U ≥ u) under the null for sizes m, n with no ties, from the exact distribution. */
function exactUpper(m, n, u) {
  const key = `${m},${n}`
  let tail = exactTables.get(key)
  if (!tail) {
    // counts[i][j][k]: orderings of i base and j head values whose U (head over base) is k.
    let previous = Array.from({ length: n + 1 }, () => [1])
    for (let i = 1; i <= m; i += 1) {
      const row = [[1]]
      for (let j = 1; j <= n; j += 1) {
        // The largest value is a head one (it beats all i base values) or a base one.
        const withHead = row[j - 1], withBase = previous[j]
        const counts = new Array(i * j + 1).fill(0)
        withHead.forEach((c, k) => { counts[k + i] += c })
        withBase.forEach((c, k) => { counts[k] += c })
        row.push(counts)
      }
      previous = row
    }
    const counts = previous[n]
    const total = counts.reduce((a, b) => a + b, 0)
    tail = new Array(counts.length + 1).fill(0)
    for (let k = counts.length - 1; k >= 0; k -= 1) tail[k] = tail[k + 1] + counts[k] / total
    exactTables.set(key, tail)
  }
  return tail[Math.max(0, Math.ceil(u))] ?? 0
}

/**
 * One-sided Mann-Whitney U: is `head` stochastically larger than `base`? Exact without
 * ties when both sides have at most 50 values; otherwise the normal approximation with
 * the tie correction and a continuity correction, as R's wilcox.test does.
 */
export function mannWhitney(base, head) {
  const m = base.length, n = head.length
  const all = [...base.map((v) => [v, 0]), ...head.map((v) => [v, 1])].sort((a, b) => a[0] - b[0])
  let headRanks = 0, tieTerm = 0
  for (let i = 0; i < all.length;) {
    let j = i
    while (j < all.length && all[j][0] === all[i][0]) j += 1
    const rank = (i + j + 1) / 2, t = j - i
    tieTerm += t ** 3 - t
    for (let k = i; k < j; k += 1) if (all[k][1]) headRanks += rank
    i = j
  }
  const u = headRanks - n * (n + 1) / 2
  if (tieTerm === 0 && m <= 50 && n <= 50) return { u, p: exactUpper(m, n, u) }
  const N = m + n
  const sd = Math.sqrt(m * n / 12 * (N + 1 - tieTerm / (N * (N - 1))))
  return { u, p: sd === 0 ? 1 : normalUpper((u - m * n / 2 - 0.5) / sd) }
}

/** Holm's step-down adjusted p-values, in the input's order. */
export function holm(ps) {
  const order = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0])
  const adjusted = new Array(ps.length)
  let running = 0
  order.forEach(([p, i], rank) => { running = Math.max(running, Math.min(1, (ps.length - rank) * p)); adjusted[i] = running })
  return adjusted
}

export const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b), mid = sorted.length / 2
  return sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2
}

const resample = (values, n, random) => Array.from({ length: n }, () => values[Math.floor(random() * values.length)])

/** How often one run's test at `alpha` catches `shift`, both sides resampled from `base`. */
export function runPower(base, { n, shift, alpha, reps, random }) {
  let caught = 0
  for (let r = 0; r < reps; r += 1) {
    const head = resample(base, n, random).map((v) => v + shift)
    if (mannWhitney(resample(base, n, random), head).p < alpha) caught += 1
  }
  return caught / reps
}

/**
 * The smallest added slowdown the two-run protocol catches with power ≥ 0.8 (the same
 * metric failing in both runs, so per-run power ≥ √0.8), at `alpha`, the worst-case
 * Holm level α/m. Latency metrics step in 0.5% of the base median, counts in whole
 * units. The search aims at 0.82 so Monte Carlo error doesn't report one step too low.
 */
export function minimumDetectable(base, { kind, n, alpha, reps = 300, seed = 1 }) {
  const step = kind === 'count' ? 1 : Math.max(median(base) * 0.005, 1e-3)
  const caught = (steps) => runPower(base, { n, shift: steps * step, alpha, reps, random: rng(seed) }) ** 2 >= 0.82
  let high = 1
  while (!caught(high)) { if (high >= 4096) return Infinity; high *= 2 }
  if (high === 1) return step
  let low = high / 2
  while (high - low > 1) { const mid = Math.floor((low + high) / 2); if (caught(mid)) high = mid; else low = mid }
  return high * step
}

/** The largest MDS the gate accepts: 5% of the base median, or one for a count. */
export const mdsLimit = (base, kind) => (kind === 'count' ? 1 : 0.05 * median(base))
