#!/usr/bin/env node
/**
 * generate.mjs — projects made for tests, never anyone's writing: the same bytes from
 * the same seed, with no clock and no network.
 *
 *   scale    "Scale": 25 parts of 20 chapters, 500 documents and exactly 1,000,000
 *            words (versionHistory.countWords), drawn from the public-domain passages
 *            in showcase/fixtures/books/texts.json
 *   scripts  "Scripts": the same short passage written in Chinese, Japanese, Korean,
 *            Arabic, Hindi and Thai (written for these fixtures; no rights attached)
 *   kinds    "Kinds": one of every document kind (prose with notes, a screenplay, a
 *            canvas, a map, a timeline) and "Long draft", 10,000 words with 200 versions
 *
 * In the browser: `/?mock&fixture=scale` puts the project beside the mock's own
 * (src/main.jsx). On disk, for tests that need real files:
 *
 *   npm run fixtures -- kinds --out <dir>
 *
 * writes <dir>/Kinds/… and prints the content hash; without --out it only prints the
 * hash, the files and the words. Documents are built with the app's own models (src/lib),
 * as showcase/fixtures/books.mjs builds its books, so a fixture is a file the app writes.
 */
import texts from '../../../showcase/fixtures/books/texts.json' with { type: 'json' }
import { makeEdge, makeTextNode, normalizeCanvas, serializeCanvas } from '../../../src/lib/canvasModel.js'
import { daysFromCivil, normalizeCalendar } from '../../../src/lib/map/calendar.js'
import { createEmptyMap, makePin, normalizeMap, serializeMap } from '../../../src/lib/map/mapModel.js'
import { addEvent, createEmptyTimelineView, normalizeTimeline } from '../../../src/lib/timeline/timelineModel.js'
import { countWords } from '../../../src/lib/versionHistory.js'

export const FIXTURES = ['scale', 'scripts', 'kinds']
const ROOT = '/mock'
const SCALE_WORDS = 1_000_000

/** mulberry32: a small seeded generator, the same numbers on every engine. */
function random(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Every id the models mint, counted, so the ids are the same each run. */
const sequence = (prefix) => {
  let n = 0
  return () => `${prefix}-${(++n).toString(36).padStart(4, '0')}`
}

/** One fixed afternoon, `minutes` on from it: every timestamp a fixture holds. */
const at = (minutes) => new Date(Date.UTC(2026, 9, 1, 9) + minutes * 60_000).toISOString()

const textNode = (text) => ({ type: 'text', text })
const block = (type, text, attrs) => ({ type, ...(attrs ? { attrs } : {}), content: text ? [textNode(text)] : [] })
const prose = (title, paragraphs) => ({ type: 'doc', content: [block('heading', title, { level: 1 }), ...paragraphs.map((p) => block('paragraph', p))] })
const plain = (node) => (node.content || []).map((run) => run.text || '').join('')
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export const htmlOf = (doc) => doc.content.map((n) => (n.type === 'heading' ? `<h1>${escape(plain(n))}</h1>` : `<p>${escape(plain(n))}</p>`)).join('')
/** The words in a document, as the version history counts them. */
export const wordsOf = (doc) => countWords(htmlOf(doc), true)

const documentFile = (doc, { notes = [], versions = [] } = {}) =>
  JSON.stringify({ content: doc, notes, ...(versions.length ? { versions } : {}) })

/** The passages every prose fixture draws from, Gutenberg's _italics_ left plain. */
const PASSAGES = [
  ...texts.littleWomen.chapters.flatMap((chapter) => chapter.paragraphs),
  ...texts.lighthouse.parts.flatMap((part) => part.paragraphs),
].map((p) => p.replace(/_([^_]+)_/g, '$1'))

/** The first `count` words of a paragraph. */
const firstWords = (paragraph, count) => paragraph.split(/\s+/).filter(Boolean).slice(0, count).join(' ')

/** Paragraphs drawn by `next` until `words` are reached, the last one cut to fit exactly. */
function paragraphsOf(words, next, title) {
  const doc = prose(title, [])
  let have = wordsOf(doc)
  const paragraphs = []
  while (have < words) {
    const paragraph = PASSAGES[Math.floor(next() * PASSAGES.length)]
    const count = countWords(paragraph, false)
    paragraphs.push(have + count <= words ? paragraph : firstWords(paragraph, words - have))
    have += Math.min(count, words - have)
  }
  return paragraphs
}

/* ---------------- scale ---------------- */

function scale() {
  const next = random(1_000_000)
  const project = `${ROOT}/Scale`
  const parts = 25
  const chapters = 20
  const each = SCALE_WORDS / (parts * chapters)
  const files = {}
  const dirs = [project]
  let swing = 0
  for (let part = 1; part <= parts; part += 1) {
    const dir = `${project}/Part ${String(part).padStart(2, '0')}`
    dirs.push(dir)
    for (let chapter = 1; chapter <= chapters; chapter += 1) {
      const n = (part - 1) * chapters + chapter
      const title = `Chapter ${n}`
      // Lengths vary as chapters do, in pairs that sum to two chapters' share.
      if (chapter % 2) swing = Math.round((next() - 0.5) * each * 0.8)
      const words = chapter % 2 ? each + swing : each - swing
      files[`${dir}/${title}.json`] = documentFile(prose(title, paragraphsOf(words, next, title)))
    }
  }
  return { files, dirs }
}

/* ---------------- scripts ---------------- */

// One passage, written in each script for these fixtures: a writer at a window, rain,
// and a word that will not come. Several paragraphs, so search and counting meet more
// than one block.
const SCRIPTS = {
  Chinese: ['雨从早上一直下到傍晚。她坐在窗前，看着街上的灯一盏一盏亮起来。', '桌上的稿纸已经写满了三页，可是那个最重要的词还是想不起来。', '她放下笔，泡了一壶茶，决定等雨停了再写。'],
  Japanese: ['雨は朝から夕方まで降り続いた。彼女は窓辺に座り、通りの灯りがひとつずつともるのを眺めていた。', '机の上の原稿用紙はもう三枚目まで埋まっていたが、いちばん大事な言葉がどうしても出てこなかった。', '彼女はペンを置き、お茶をいれて、雨がやんだらまた書こうと決めた。'],
  Korean: ['비는 아침부터 저녁까지 그치지 않았다. 그녀는 창가에 앉아 거리의 불빛이 하나둘 켜지는 것을 바라보았다.', '책상 위의 원고지는 벌써 세 장째 채워졌지만, 가장 중요한 단어는 끝내 떠오르지 않았다.', '그녀는 펜을 내려놓고 차를 끓이며, 비가 그치면 다시 쓰기로 했다.'],
  Arabic: ['استمر المطر من الصباح حتى المساء. جلست قرب النافذة تراقب أضواء الشارع وهي تضاء واحدًا تلو الآخر.', 'امتلأت ثلاث صفحات على المكتب، لكن الكلمة الأهم لم تأتِ بعد.', 'وضعت القلم جانبًا، وأعدّت إبريق شاي، وقررت أن تكتب حين يتوقف المطر.'],
  Hindi: ['सुबह से शाम तक बारिश होती रही। वह खिड़की के पास बैठी सड़क की बत्तियों को एक-एक करके जलते देखती रही।', 'मेज़ पर तीन पन्ने भर चुके थे, पर सबसे ज़रूरी शब्द अब भी याद नहीं आ रहा था।', 'उसने क़लम रख दी, चाय बनाई, और तय किया कि बारिश रुकने पर फिर लिखेगी।'],
  Thai: ['ฝนตกตั้งแต่เช้าจนถึงเย็น เธอนั่งอยู่ริมหน้าต่าง มองดูไฟบนถนนค่อย ๆ สว่างขึ้นทีละดวง', 'กระดาษบนโต๊ะเขียนเต็มไปแล้วสามหน้า แต่คำที่สำคัญที่สุดก็ยังนึกไม่ออก', 'เธอวางปากกาลง ชงชาหนึ่งกา แล้วตัดสินใจว่าจะเขียนต่อเมื่อฝนหยุด'],
}

function scripts() {
  const project = `${ROOT}/Scripts`
  const files = {}
  for (const [language, paragraphs] of Object.entries(SCRIPTS)) {
    files[`${project}/${language}.json`] = documentFile(prose(language, paragraphs))
  }
  return { files, dirs: [project] }
}

/* ---------------- kinds ---------------- */

/** A note anchored on the first time `anchor` appears in the document. */
function noteOn(doc, anchor, id, content) {
  let pos = 0
  for (const node of doc.content) {
    const offset = plain(node).indexOf(anchor)
    if (offset >= 0) {
      const from = pos + 1 + offset
      return { id, type: 'quote', from, to: from + anchor.length, anchor, content, color: 'amber' }
    }
    pos += plain(node).length + 2
  }
  throw new Error(`no "${anchor}" in the document`)
}

/** A version of a text document, as versionStore writes one. */
const version = (doc, minutes, name = null) => ({
  id: `v-${minutes.toString(36)}`,
  timestamp: at(minutes),
  kind: 'text',
  name,
  auto: !name,
  sessionId: 'fixture',
  words: wordsOf(doc),
  contentHtml: htmlOf(doc),
  contentJson: doc,
})

/** "Long draft": 10,000 words, and the 200 versions it grew through, newest first. */
function longDraft() {
  const next = random(10_000)
  const title = 'Long draft'
  const paragraphs = paragraphsOf(10_000, next, title)
  const versions = []
  for (let i = 199; i >= 0; i -= 1) {
    const shown = Math.max(1, Math.round((paragraphs.length * (i + 1)) / 200))
    versions.push(version(prose(title, paragraphs.slice(0, shown)), i * 30, i % 50 === 49 ? `Draft ${(i + 1) / 50}` : null))
  }
  return documentFile(prose(title, paragraphs), { versions })
}

function kinds() {
  const project = `${ROOT}/Kinds`
  const chapter = prose('A chapter', PASSAGES.slice(0, 12))
  const notes = [
    noteOn(chapter, 'Christmas won’t be Christmas', 'n1', 'An opening line to keep.'),
    { id: 'n2', type: 'free', content: 'Check the weather in every scene.', color: 'teal' },
  ]
  const act = texts.earnest.act.slice(0, 24)
  const screenplay = { type: 'doc', content: act.map(([element, text]) => ({ type: 'scriptElement', attrs: { element }, content: text ? [textNode(text.replace(/_([^_]+)_/g, '$1'))] : [] })) }

  const nextCard = sequence('card')
  const cards = ['Meg', 'Jo', 'Beth', 'Amy'].map((name, i) => makeTextNode({ id: nextCard(), x: i * 300, y: 0, width: 260, height: 120, text: `## ${name}` }))
  const nextEdge = sequence('string')
  const canvas = serializeCanvas(normalizeCanvas({ nodes: cards, edges: cards.slice(1).map((card) => makeEdge({ id: nextEdge(), fromNode: cards[0].id, toNode: card.id })) }), { x: 0, y: 0, zoom: 1 })

  const nextPlace = sequence('place')
  const map = createEmptyMap('blank', {
    pins: [makePin({ id: nextPlace(), name: 'The house', at: [1000, 1000], icon: 'home' }), makePin({ id: nextPlace(), name: 'The river', at: [1800, 1400] })],
    viewport: { x: 0, y: 0, zoom: 0.5 },
  })

  const epoch = daysFromCivil(1861, 12, 24)
  let timeline = normalizeTimeline({ lanes: [{ id: 'family', name: 'The family', color: 'violet' }] }, sequence('lane'))
  const nextEvent = sequence('event')
  for (const [title, y, m, d] of [['Christmas Eve', 1861, 12, 24], ['New Year’s Eve', 1861, 12, 31], ['Spring', 1862, 4, 7]]) {
    timeline = addEvent(timeline, { id: nextEvent(), title, laneId: 'family', start: daysFromCivil(y, m, d) - epoch }, { nextId: nextEvent }).timeline
  }

  return {
    files: {
      [`${project}/A chapter.json`]: documentFile(chapter, { notes }),
      [`${project}/A screenplay.json`]: documentFile(screenplay),
      [`${project}/The cast.canvas.json`]: JSON.stringify(canvas),
      [`${project}/A place.map.json`]: JSON.stringify(serializeMap(normalizeMap(map, sequence('m')))),
      [`${project}/The year.timeline.json`]: JSON.stringify(createEmptyTimelineView()),
      [`${project}/.story/timeline.json`]: JSON.stringify(timeline),
      [`${project}/.story/calendar.json`]: JSON.stringify(normalizeCalendar({ mode: 'gregorian', gregorianEpoch: '1861-12-24' })),
      [`${project}/Long draft.json`]: longDraft(),
    },
    dirs: [project, `${project}/.story`],
  }
}

/**
 * The fixture `name` as the mock takes it (`window.__ibMockSeed`): `{ files, dirs }`,
 * every path under /mock.
 */
export function fixture(name) {
  if (name === 'scale') return scale()
  if (name === 'scripts') return scripts()
  if (name === 'kinds') return kinds()
  throw new Error(`No fixture "${name}". The fixtures: ${FIXTURES.join(', ')}`)
}

/** sha-256 of every path and its content, in path order: the same fixture, the same hash. */
export async function hashOf({ files }) {
  const { createHash } = await import('node:crypto')
  const hash = createHash('sha256')
  for (const path of Object.keys(files).sort()) hash.update(`${path}\0${files[path]}\0`)
  return hash.digest('hex')
}

/** The words in every text document of a fixture. */
export const wordsIn = ({ files }) => Object.values(files).reduce((sum, content) => {
  const doc = JSON.parse(content).content
  return doc?.type === 'doc' ? sum + wordsOf(doc) : sum
}, 0)

async function main(args) {
  const [name] = args
  const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : null
  const made = fixture(name)
  if (out) {
    const fs = await import('node:fs')
    const path = await import('node:path')
    for (const dir of made.dirs) fs.mkdirSync(path.join(out, dir.slice(ROOT.length)), { recursive: true })
    for (const [file, content] of Object.entries(made.files)) fs.writeFileSync(path.join(out, file.slice(ROOT.length)), content)
  }
  console.log(`${name}: ${Object.keys(made.files).length} files, ${wordsIn(made)} words, sha256 ${await hashOf(made)}${out ? ` → ${out}` : ''}`)
}

if (typeof process !== 'undefined' && process.argv[1]?.endsWith('generate.mjs')) await main(process.argv.slice(2))
