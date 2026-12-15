/**
 * The generated fixtures (scripts/dev/fixtures/generate.mjs):
 *
 *   - each is the same on every run: the same files, the same hash
 *   - `scale` is a million words, `scripts` holds the six scripts, `kinds` one of each
 *     kind and the long draft with its 200 versions
 *   - every path is under /mock, and every file's folder is listed, as the mock needs
 *   - the page only seeds the mock with a fixture when `fixture=` names one
 */
import { readFileSync } from 'node:fs'
import { FIXTURES, fixture, hashOf, wordsIn, wordsOf } from '../../scripts/dev/fixtures/generate.mjs'
import { ok } from './assert.mjs'

for (const name of FIXTURES) {
  const made = fixture(name)
  ok(await hashOf(made) === await hashOf(fixture(name)), `${name}: two runs give the same hash`)
  const paths = Object.keys(made.files)
  ok(paths.every((path) => path.startsWith('/mock/')), `${name}: every file is under /mock`)
  const dirs = new Set(made.dirs)
  ok(paths.every((path) => dirs.has(path.slice(0, path.lastIndexOf('/')))), `${name}: every file's folder is listed`)
}

const scale = fixture('scale')
const scaleDocs = Object.keys(scale.files).filter((path) => path.endsWith('.json'))
ok(scaleDocs.length === 500, `scale: 500 documents (${scaleDocs.length})`)
const words = wordsIn(scale)
ok(Math.abs(words - 1_000_000) <= 5_000, `scale: a million words, ±0.5% (${words})`)

const scripts = Object.keys(fixture('scripts').files).map((path) => path.split('/').pop())
ok(['Chinese', 'Japanese', 'Korean', 'Arabic', 'Hindi', 'Thai'].every((script) => scripts.includes(`${script}.json`)), 'scripts: one document per script')

const kinds = fixture('kinds').files
const kindPaths = Object.keys(kinds)
ok(['.canvas.json', '.map.json', '.timeline.json'].every((ext) => kindPaths.some((path) => path.endsWith(ext))), 'kinds: a canvas, a map and a timeline')
const long = JSON.parse(kinds['/mock/Kinds/Long draft.json'])
ok(wordsOf(long.content) === 10_000, `kinds: the long draft is 10,000 words (${wordsOf(long.content)})`)
ok(long.versions?.length === 200, `kinds: the long draft keeps 200 versions (${long.versions?.length})`)

const main = readFileSync(new URL('../../src/main.jsx', import.meta.url), 'utf8')
const seeds = main.match(/window\.__ibMockSeed\s*=/g) || []
ok(seeds.length === 1 && /if \(params\.has\('mock'\) && params\.has\('fixture'\)\) \{\s*window\.__ibMockSeed =/.test(main),
  'the page seeds the mock only when a fixture is named')
