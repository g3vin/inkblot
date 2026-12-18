/**
 * The rating gallery (scripts/dev/gallery.mjs):
 *
 *   - SUS scores by Brooke's formula, checked on answer sets with known scores, and an
 *     incomplete set scores null rather than a number
 *   - a database export becomes ratings.json: scores, notes, the pick, SEQ and SUS, with
 *     out-of-range answers and unknown picks dropped
 *   - the page inlines its data so no `<` can close the script early, and a manifest
 *     that opens anything but the mock is refused
 */
import { readFileSync } from 'node:fs'
import { captureSource, checkManifest, renderPage } from '../../scripts/dev/gallery/build.mjs'
import { susScore, toRatings } from '../../scripts/dev/gallery/ratings.mjs'
import { ok } from './assert.mjs'

// Odd items count (answer − 1), even items (5 − answer); the sum × 2.5.
const SETS = [
  { name: 'best possible', items: [5, 1, 5, 1, 5, 1, 5, 1, 5, 1], score: 100 },
  { name: 'worst possible', items: [1, 5, 1, 5, 1, 5, 1, 5, 1, 5], score: 0 },
  { name: 'mixed', items: [4, 2, 4, 1, 5, 2, 4, 1, 4, 2], score: 82.5 },
  { name: 'all neutral', items: Array(10).fill(3), score: 50 },
]
for (const { name, items, score } of SETS) ok(susScore(items) === score, `SUS ${name}: ${score} (${susScore(items)})`)
ok(susScore([4, 2, 4, 1, 5, 2, 4, 1, 4, null]) === null, 'SUS: an unanswered item gives no score')
ok(susScore([4, 2, 4, 1, 5, 2, 4, 1, 4, 6]) === null, 'SUS: an answer outside 1–5 gives no score')
ok(susScore([4, 2, 4]) === null, 'SUS: fewer than ten items give no score')

const manifest = {
  title: 'Editor: light or midnight',
  surface: 'editor-text',
  variants: [
    { id: 'light', label: 'Light', open: '/?mock', captures: [{ file: 'a.png' }] },
    { id: 'midnight', label: 'Midnight', open: '/?mock', captures: [{ file: 'b.png' }] },
  ],
  tasks: [{ id: 'find-word', task: 'Find a word' }],
}
const dump = {
  slug: 'abc',
  scores: [{ id: 'light', data: { score: 4, notes: 'calm' } }, { id: 'midnight', data: { score: 9 } }, { id: 'gone', data: { score: 2 } }],
  pick: [{ id: 'choice', data: { variant: 'light', why: 'reads longer' } }],
  seq: [{ id: 'find-word', data: { score: 6, notes: '' } }],
  sus: [{ id: 'answers', data: { items: SETS[2].items } }],
}
const ratings = toRatings(manifest, dump, 'abc')
ok(ratings.variants.length === 2 && ratings.variants[0].score === 4 && ratings.variants[0].notes === 'calm', 'ratings: a variant keeps its score and notes')
ok(ratings.variants[1].score === null, 'ratings: a score outside 1–5 is dropped')
ok(ratings.pick.variant === 'light' && ratings.pick.why === 'reads longer', 'ratings: the pick and why')
ok(ratings.seq[0].score === 6, 'ratings: SEQ per task')
ok(ratings.sus.score === 82.5, 'ratings: the SUS score')
ok(toRatings(manifest, { ...dump, pick: [{ id: 'choice', data: { variant: 'gone' } }] }, 'abc').pick.variant === null, 'ratings: a pick of no listed variant is dropped')
const empty = toRatings(manifest, {}, 'abc')
ok(empty.variants.every((v) => v.score === null) && empty.sus.score === null, 'ratings: an empty database gives empty ratings')
let threw = false
try { toRatings(manifest, dump, 'other') } catch { threw = true }
ok(threw, 'ratings: an export of another gallery is refused')

const hostile = { ...manifest, title: 'A </script><b>', variants: manifest.variants.map((v) => ({ ...v, about: '</script><img src=x onerror=alert(1)>' })) }
const page = renderPage(hostile, (v, c, i) => `shots/${v.id}-${i + 1}.png`)
const data = page.slice(page.indexOf('id="gallery">'), page.indexOf('</script>', page.indexOf('id="gallery">')))
ok(!data.includes('<'), 'page: the inlined data holds no literal <')
ok(page.includes('<title>A &#60;/script&#62;&#60;b&#62;</title>'), 'page: the title is escaped')
ok(page.includes('"src":"shots/light-1.png"') && page.includes('"url":"http://localhost:5173/?mock"'), 'page: captures and the mock URL are inlined')

const refuses = (m) => { try { checkManifest(m); return false } catch { return true } }
ok(!refuses(manifest), 'manifest: the example passes')
ok(refuses({ ...manifest, variants: [manifest.variants[0], { ...manifest.variants[1], open: '/' }] }), 'manifest: a variant that opens the real app is refused')
ok(refuses({ ...manifest, variants: [manifest.variants[0], { ...manifest.variants[1], id: 'light' }] }), 'manifest: two variants with one id are refused')
ok(refuses({ ...manifest, variants: [manifest.variants[0]] }), 'manifest: one variant is no comparison')
ok(!refuses(JSON.parse(readFileSync(new URL('../../scripts/dev/gallery/example.json', import.meta.url), 'utf8'))), 'manifest: gallery/example.json passes')

// A published gallery may carry only screenshots from design-review/out/.
const outside = (from, file) => { try { captureSource(from, file); return false } catch { return true } }
const repoRoot = new URL('../../', import.meta.url).pathname
ok(!outside(repoRoot, 'design-review/out/gallery-dry/editor-text-light-desktop.png'), 'a capture under design-review/out/ is read')
ok(outside(repoRoot, 'package.json'), 'a file outside design-review/out/ is refused')
ok(outside(repoRoot + 'design-review/out', '../../../../.ssh/id_ed25519'), 'a path that climbs out of design-review/out/ is refused')
ok(outside(repoRoot, 'design-review/outside.png'), 'a sibling that only shares the prefix is refused')
