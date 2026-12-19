/**
 * layout/probe.mjs — layout.mjs's pure half: what counts as a clip, a purposeful ellipsis
 * or an overlap among the elements a page reported, and how far each box moved between
 * two runs. No browser here, so tests/unit/layout.mjs can check it.
 *
 * An element record (collected in the page by layout.mjs) is
 * `{ key, box: [x, y, w, h], control, text, scroll: [x, y], sw, cw, sh, ch, ellipsis, clip, lines }`:
 * its child-index path from <body> (`body>0>3>1`), whether it scrolls on each axis, its
 * scroll and client sizes, whether it ends text in an ellipsis or a line clamp, and its
 * nearest ancestor that clips overflow, if any: `clip: { box, axes: [x, y], ellipsis }`,
 * the axes it cuts on (not those it scrolls on) and whether it ends text in an ellipsis;
 * `lines` holds the boxes of the element's own lines of text.
 *
 * Blind spots, none used by the app's surfaces when this was written: only the nearest
 * clipping ancestor is checked (a scroller inside an outer cutting box hides the cut,
 * and `overflow-y: auto` scrolls x too, so text running past a vertical list's side is
 * not a clip); `contain: paint` and `clip-path` aren't seen; a block child under an
 * ellipsis ancestor counts as an ellipsis; an absolute child that escapes a
 * non-positioned ancestor is wrongly counted as cut.
 */

// Sub-pixel rounding makes scroll sizes exceed client sizes by a pixel on clean layouts.
const SLACK = 1

const intersection = (a, b) => [
  Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]),
  Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]),
]

/**
 * Whether the clipping ancestor cuts part of the element off: one of its lines of text
 * (its box, for a control with no text of its own) crosses the ancestor's edge on an
 * axis the ancestor clips. A line wholly outside is out of sight, not cut: a pager's
 * other pages, or the rest of a paragraph a page breaks between lines.
 */
export function cut(el) {
  if (!el.clip) return false
  const c = el.clip.box
  const crosses = (a) => {
    const [w, h] = intersection(a, c)
    if (w <= 0 || h <= 0) return false
    const past = (axis) => c[axis] - a[axis] > SLACK || a[axis] + a[axis + 2] - (c[axis] + c[axis + 2]) > SLACK
    return (el.clip.axes[0] && past(0)) || (el.clip.axes[1] && past(1))
  }
  return el.lines?.length ? el.lines.some(crosses) : crosses(el.box)
}

/** 'clip', 'ellipsis' or null: text overflowing its own box, or cut off by an ancestor's. */
export function classify(el) {
  if (!(el.text || el.control)) return null
  const over = (!el.scroll[0] && el.sw > el.cw + SLACK) || (!el.scroll[1] && el.sh > el.ch + SLACK)
  if (over) return el.ellipsis ? 'ellipsis' : 'clip'
  if (cut(el)) return el.clip.ellipsis ? 'ellipsis' : 'clip'
  return null
}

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
