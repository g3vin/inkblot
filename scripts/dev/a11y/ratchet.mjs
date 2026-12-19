/**
 * a11y/ratchet.mjs — the comparison behind scripts/dev/a11y.mjs: a scan's axe violations
 * against scripts/a11y-baseline.json, whose counts may only fall.
 *
 * Counts are of failing elements (axe's nodes) per rule, per screenshot
 * (`<surface>-<theme>-<viewport>`), so a second unlabelled button on a surface that
 * already has one still counts. The baseline lists every screenshot it has seen, `{}` when
 * clean: one it lacks is a new surface, which may start above zero only through
 * --update-baseline, as a new file may in lint-design.mjs.
 */

/** Every (shot, rule) whose count rose or fell, and the expected shots the scan lacks. */
export function compare(baseline, current, expected) {
  const worse = []
  const better = []
  const missing = []
  for (const shot of expected) {
    const now = current[shot]
    if (!now) {
      missing.push(shot)
      continue
    }
    const was = baseline[shot] ?? {}
    for (const rule of new Set([...Object.keys(was), ...Object.keys(now)])) {
      const entry = { shot, rule, was: was[rule] ?? 0, now: now[rule] ?? 0, isNew: !baseline[shot] }
      if (entry.now > entry.was) worse.push(entry)
      else if (entry.now < entry.was) better.push(entry)
    }
  }
  return { worse, better, missing }
}

/**
 * The baseline after a scan: each scanned shot's counts, never above what it had unless
 * `force` (a new shot takes its counts). Shots the scan skipped keep theirs; shots
 * `known` no longer lists are dropped. `refused` names the rises left out.
 */
export function lower(baseline, current, { known, force = false } = {}) {
  const next = {}
  const refused = []
  for (const shot of [...new Set([...Object.keys(baseline), ...Object.keys(current)])].sort()) {
    if (known && !known.has(shot)) continue
    const was = baseline[shot]
    const now = current[shot]
    if (!now) {
      next[shot] = was
      continue
    }
    next[shot] = {}
    for (const rule of Object.keys(now).sort()) {
      const allowed = !was || force ? now[rule] : Math.min(now[rule], was[rule] ?? 0)
      if (now[rule] > allowed) refused.push({ shot, rule, was: was[rule] ?? 0, now: now[rule] })
      if (allowed) next[shot][rule] = allowed
    }
  }
  return { next, refused }
}

/** Failing elements by rule across every shot, largest first. */
export function totals(counts) {
  const byRule = {}
  for (const rules of Object.values(counts)) {
    for (const [rule, n] of Object.entries(rules)) byRule[rule] = (byRule[rule] ?? 0) + n
  }
  const rules = Object.entries(byRule).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  return { total: rules.reduce((sum, [, n]) => sum + n, 0), rules }
}
