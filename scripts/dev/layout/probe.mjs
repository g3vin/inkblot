/**
 * layout/probe.mjs — layout.mjs's pure half: what counts as a clip, a purposeful ellipsis
 * or an overlap among the elements a page reported, and how far each box moved between
 * two runs. No browser here, so tests/unit/layout.mjs can check it.
 *
 * An element record (collected in the page by layout.mjs) is
 * `{ key, box: [x, y, w, h], control, text, scroll: [x, y], sw, cw, sh, ch, ellipsis }`:
 * its child-index path from <body> (`body>0>3>1`), whether it scrolls on each axis, its
 * scroll and client sizes, and whether it ends text in an ellipsis or a line clamp.
 */

// Sub-pixel rounding makes scroll sizes exceed client sizes by a pixel on clean layouts.
const SLACK = 1

/** 'clip', 'ellipsis' or null: text overflowing a box that doesn't scroll. */
export function classify(el) {
  if (!(el.text || el.control)) return null
  const over = (!el.scroll[0] && el.sw > el.cw + SLACK) || (!el.scroll[1] && el.sh > el.ch + SLACK)
  if (!over) return null
  return el.ellipsis ? 'ellipsis' : 'clip'
}

const intersection = (a, b) => [
  Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]),
  Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]),
]

// Controls this close in the tree are one group's (a toolbar button sits three frames
// below its group); further apart, one is usually a pop-up drawn over the other on purpose.
const NEAR = 4

/** How many levels below their nearest common ancestor two paths end, the deeper one. */
export function distance(a, b) {
  const [x, y] = [a.split('>'), b.split('>')]
  let common = 0
  while (common < x.length && x[common] === y[common]) common++
  return Math.max(x.length, y.length) - common
}

/** Pairs of neighbouring controls (within NEAR levels of a common ancestor) whose boxes intersect. */
export function overlaps(elements) {
  const controls = elements.filter((el) => el.control)
  const found = []
  for (let i = 0; i < controls.length; i++) {
    for (let j = i + 1; j < controls.length; j++) {
      const [a, b] = [controls[i], controls[j]]
      // One inside the other (a button in a menu item) is nesting, not overlap.
      if (b.key.startsWith(`${a.key}>`) || a.key.startsWith(`${b.key}>`)) continue
      if (distance(a.key, b.key) > NEAR) continue
      const [w, h] = intersection(a.box, b.box)
      if (w > SLACK && h > SLACK) found.push([a.key, b.key])
    }
  }
  return found
}

/** A shot's findings: clips, ellipses and overlaps, each sorted, so two runs compare equal. */
export function findings(elements) {
  const by = (kind) => elements.filter((el) => classify(el) === kind).map((el) => el.key).sort()
  return { clips: by('clip'), ellipses: by('ellipsis'), overlaps: overlaps(elements).sort() }
}

/**
 * Two box runs (`{ shot: { key: [x, y, w, h] } }`) compared: per element in both, the
 * largest change of any edge or size in px; per shot, its largest move and the elements
 * only one run has.
 */
export function diffBoxes(before, after) {
  const shots = {}
  for (const shot of Object.keys(before).filter((s) => s in after).sort()) {
    const [a, b] = [before[shot], after[shot]]
    const moves = Object.keys(a)
      .filter((key) => key in b)
      .map((key) => [key, Math.round(Math.max(...a[key].map((v, i) => Math.abs(v - b[key][i]))) * 100) / 100])
      .filter(([, px]) => px > 0)
      .sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))
    shots[shot] = {
      max: moves[0]?.[1] ?? 0,
      moves,
      gone: Object.keys(a).filter((key) => !(key in b)).sort(),
      added: Object.keys(b).filter((key) => !(key in a)).sort(),
    }
  }
  return shots
}
