/**
 * The a11y ratchet (scripts/dev/a11y/ratchet.mjs): a scan's axe counts against the
 * baseline. A count may only fall, a shot the scan lacks fails, a new shot starts at zero
 * unless recorded, and recording never raises a count without --force.
 */
import { compare, lower, totals } from '../../scripts/dev/a11y/ratchet.mjs'
import { ok } from './assert.mjs'

const baseline = {
  'editor-light-desktop': { 'button-name': 2, 'color-contrast': 5 },
  'landing-light-desktop': {},
  'gone-light-desktop': { region: 1 },
}
const expected = ['editor-light-desktop', 'landing-light-desktop']

const same = compare(baseline, { 'editor-light-desktop': { 'button-name': 2, 'color-contrast': 5 }, 'landing-light-desktop': {} }, expected)
ok('compare: the same counts neither rise nor fall', !same.worse.length && !same.better.length && !same.missing.length)

const seeded = compare(baseline, { 'editor-light-desktop': { 'button-name': 3, 'color-contrast': 5 }, 'landing-light-desktop': {} }, expected)
ok('compare: one more failing element under a rule the shot already breaks is a rise', seeded.worse.length === 1 && seeded.worse[0].rule === 'button-name' && seeded.worse[0].was === 2 && seeded.worse[0].now === 3)

const fresh = compare(baseline, { 'editor-light-desktop': { 'button-name': 2, 'color-contrast': 5 }, 'landing-light-desktop': { 'link-name': 1 } }, expected)
ok('compare: a rule a clean shot never broke is a rise from zero', fresh.worse.length === 1 && fresh.worse[0].was === 0 && !fresh.worse[0].isNew)

const fell = compare(baseline, { 'editor-light-desktop': { 'color-contrast': 4 }, 'landing-light-desktop': {} }, expected)
ok('compare: a rule gone and a count lowered both fall, and nothing rises', fell.better.length === 2 && !fell.worse.length)

const gap = compare(baseline, { 'editor-light-desktop': { 'button-name': 2, 'color-contrast': 5 } }, expected)
ok('compare: an expected shot the scan lacks is missing, not clean', gap.missing.length === 1 && gap.missing[0] === 'landing-light-desktop')

const added = compare(baseline, { 'new-light-desktop': { region: 1 } }, ['new-light-desktop'])
ok('compare: a shot the baseline never saw starts at zero, flagged as new', added.worse.length === 1 && added.worse[0].isNew)

const known = new Set(['editor-light-desktop', 'landing-light-desktop', 'new-light-desktop'])
const { next, refused } = lower(baseline, { 'editor-light-desktop': { 'button-name': 3, 'color-contrast': 4 }, 'new-light-desktop': { region: 1 } }, { known })
ok('lower: a fallen count is recorded', next['editor-light-desktop']['color-contrast'] === 4)
ok('lower: a risen count keeps the baseline and is refused', next['editor-light-desktop']['button-name'] === 2 && refused.length === 1 && refused[0].rule === 'button-name')
ok('lower: a new shot takes its counts', next['new-light-desktop'].region === 1)
ok('lower: a shot the scan skipped keeps its counts', next['landing-light-desktop'] && !Object.keys(next['landing-light-desktop']).length)
ok('lower: a shot the catalogue no longer has is dropped', !('gone-light-desktop' in next))

const forced = lower(baseline, { 'editor-light-desktop': { 'button-name': 3 } }, { force: true })
ok('lower: --force records a rise and drops the rules that went', forced.next['editor-light-desktop']['button-name'] === 3 && !('color-contrast' in forced.next['editor-light-desktop']) && !forced.refused.length)

const sum = totals(baseline)
ok('totals: elements summed by rule, largest first', sum.total === 8 && sum.rules[0][0] === 'color-contrast' && sum.rules.length === 3)
