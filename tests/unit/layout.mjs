/**
 * The layout probe's rules (scripts/dev/layout/probe.mjs): which overflow is a clip and
 * which a purposeful ellipsis, which intersecting controls overlap, and the largest move
 * per element between two box runs.
 */
import { classify, cut, diffBoxes, distance, findings, overlaps } from '../../scripts/dev/layout/probe.mjs'
import { ok } from './assert.mjs'

const el = (over) => ({ key: 'body>0', box: [0, 0, 10, 10], control: false, text: true, scroll: [false, false], sw: 10, cw: 10, sh: 10, ch: 10, ellipsis: false, clip: null, ...over })

ok('classify: text inside its box is nothing', classify(el()) === null)
ok('classify: a pixel over is sub-pixel rounding, not a clip', classify(el({ sw: 11 })) === null)
ok('classify: text wider than a box that does not scroll is a clip', classify(el({ sw: 40 })) === 'clip')
ok('classify: text taller than its box is a clip', classify(el({ sh: 30 })) === 'clip')
ok('classify: the same overflow ending in an ellipsis is counted apart', classify(el({ sw: 40, ellipsis: true })) === 'ellipsis')
ok('classify: overflow on an axis that scrolls is not a clip', classify(el({ sw: 40, scroll: [true, false] })) === null)
ok('classify: but the other axis still clips', classify(el({ sh: 40, scroll: [true, false] })) === 'clip')
ok('classify: an element with neither text nor a control is not probed', classify(el({ text: false, sw: 40 })) === null)
ok('classify: a control without text of its own is probed', classify(el({ text: false, control: true, sw: 40 })) === 'clip')

const clipper = (box, over) => ({ box, axes: [true, true], ellipsis: false, ...over })
ok('cut: a child running past the edge of an ancestor that clips is a clip', classify(el({ box: [0, 0, 60, 10], clip: clipper([0, 0, 40, 20]) })) === 'clip')
ok('cut: a child that fits inside the ancestor is nothing', classify(el({ box: [5, 5, 30, 10], clip: clipper([0, 0, 40, 20]) })) === null)
ok('cut: a child paged wholly out of a pager is out of sight, not cut', classify(el({ box: [400, 0, 300, 20], clip: clipper([0, 0, 300, 20]) })) === null)
ok('cut: the ancestor ending text in an ellipsis makes it an ellipsis', classify(el({ box: [0, 0, 60, 10], clip: clipper([0, 0, 40, 20], { ellipsis: true }) })) === 'ellipsis')
ok('cut: the child\'s own text-overflow ends nothing the ancestor cuts', classify(el({ box: [0, 0, 60, 10], ellipsis: true, clip: clipper([0, 0, 40, 20]) })) === 'clip')
ok('cut: an axis the ancestor scrolls on is not cut', !cut(el({ box: [0, 0, 10, 60], clip: clipper([0, 0, 40, 20], { axes: [true, false] }) })))
ok('cut: a pixel past the edge is rounding', !cut(el({ box: [0, 0, 41, 10], clip: clipper([0, 0, 40, 20]) })))
ok('cut: a page that breaks a paragraph between lines cuts nothing', classify(el({ box: [0, 80, 40, 60], lines: [[0, 80, 40, 20], [0, 100, 40, 20], [0, 120, 40, 20]], clip: clipper([0, 0, 40, 100]) })) === null)
ok('cut: a page edge through a line is a clip', classify(el({ box: [0, 80, 40, 60], lines: [[0, 90, 40, 20], [0, 110, 40, 20]], clip: clipper([0, 0, 40, 100]) })) === 'clip')
ok('cut: no clipping ancestor, nothing cut', !cut(el({ box: [0, 0, 600, 10] })))

ok('distance: siblings are one level from their parent', distance('body>0>1', 'body>0>2') === 1)
ok('distance: the deeper path counts', distance('body>0>1>0>0', 'body>0>2') === 3)
ok('distance: no common ancestor but body', distance('body>0>1', 'body>1>1') === 2)

const control = (key, box) => el({ key, box, control: true, text: false })
const pair = overlaps([control('body>0>0>0', [0, 0, 20, 20]), control('body>0>1>0', [15, 0, 20, 20])])
ok('overlaps: neighbouring controls that intersect are an overlap', pair.length === 1 && pair[0][0] === 'body>0>0>0')
ok('overlaps: controls that only touch are not', !overlaps([control('body>0>0', [0, 0, 20, 20]), control('body>0>1', [19, 0, 20, 20])]).length)
ok('overlaps: a control inside another is nesting', !overlaps([control('body>0', [0, 0, 20, 20]), control('body>0>0', [2, 2, 10, 10])]).length)
ok('overlaps: a control far off in the tree (a pop-up) is not a neighbour', !overlaps([control('body>0>0>0>0>0>0', [0, 0, 20, 20]), control('body>1', [5, 5, 20, 20])]).length)
ok('overlaps: text that is not a control is not compared', !overlaps([el({ key: 'body>0' }), control('body>1', [0, 0, 10, 10])]).length)

const shot = findings([el({ key: 'body>2', sw: 40 }), el({ key: 'body>1', sw: 40 }), el({ key: 'body>3', sw: 40, ellipsis: true })])
ok('findings: clips sorted, ellipses apart', shot.clips.join() === 'body>1,body>2' && shot.ellipses.join() === 'body>3' && !shot.overlaps.length)

const before = { a: { x: [0, 0, 10, 10], y: [5, 5, 10, 10], gone: [0, 0, 1, 1] }, b: { z: [0, 0, 1, 1] } }
const after = { a: { x: [0, 0, 10, 10], y: [5, 8.5, 10, 7], added: [0, 0, 1, 1] }, c: {} }
const d = diffBoxes(before, after)
ok('diffBoxes: only shots both runs have', Object.keys(d).join() === 'a')
ok('diffBoxes: an element that kept its box did not move', !d.a.moves.some(([key]) => key === 'x'))
ok('diffBoxes: the largest change of any edge or size, in px', d.a.max === 3.5 && d.a.moves[0][0] === 'y')
ok('diffBoxes: elements one run lacks are listed, not moved', d.a.gone.join() === 'gone' && d.a.added.join() === 'added')
ok('diffBoxes: identical runs differ by nothing', diffBoxes(before, before).a.max === 0)
