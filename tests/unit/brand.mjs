/**
 * The brand guard: what the app says keeps the Inkblot promise (PROMISE.md).
 *
 *   - No money words: never "upgrade", "premium", a trial, a "pro" tier, "Plus" or "No
 *     cloud". Words with a writing sense too ("plan", "trial", "unlock", "pro") count
 *     only beside a price, a payment or a tier.
 *   - No rival writing apps named. A file format that carries an app's name (Word's
 *     .docx, Final Draft's .fdx) is interop, and is allowed only as listed below.
 *
 * It reads what a writer can see: the string literals, template text and JSX text of
 * every source file under src/ (help topics included, in lib/help.ts), parsed with the
 * TypeScript compiler, so comments and identifiers never count.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { ok } from './assert.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))

// Generated types and the dev-only design showcase are never shown to a writer.
const SKIPPED = new Set(['src/types', 'src/dev'])

const MONEY = /\b(upgrade|upgrading|premium|paywall|subscription|subscribe now|free trial|pro tier|pro version|go pro|inkblot plus|inkblot pro|buy inkblot|no cloud)\b/i
// A price on its own asks for money too: "Only $5 a month", "$4.99". (A bare "$1" is a
// regex replacement, not a price.)
const PRICE = /[$€£]\s?\d+(?:[.,]\d{2})?\s*(?:a|per|\/)\s*(?:month|year|mo|yr)\b|[$€£]\s?\d+[.,]\d{2}\b/i
const SOFT_MONEY = /\b(trial|plans?|pro|unlock|plus)\b/i
const PRICE_CUE = /\b(pay|paid|price|pricing|purchase|buy|subscription|tier|billing|per month|monthly|annual|yearly)\b|[$€£]\s?\d|\bfor \{\}/i
const RIVALS = /\b(final draft|scrivener|ulysses|obsidian|google docs|microsoft word|ms word|ia writer|typora|plottr|world anvil|novlr|livingwriter|reedsy|celtx|writerduet|storyist|wattpad|evernote|onenote|apple pages)\b/i
// Apps named with an everyday word count only capitalised mid-sentence: "Export to
// Bear", not "bear in mind" or "Bear in mind".
const RIVAL_WORDS = /(?<!^|[.!?:]\s)\b(Notion|Bear|Campfire|Dabble|Atticus|Vellum|Highland)\b/
// Word on its own is a word: only the format's names count.
const WORD_APP = /^Word( \(\.docx\))?…?$|\bWord \(\.docx\)|, Word,/

/**
 * Mentions that keep the promise, by their exact text. Each needs the owner's OK
 * (`approved`); until then it is listed as waiting, and passes.
 */
const ALLOWED = [
  { text: 'Word (.docx)', reason: 'an export format, named by its file type', approved: true },
  { text: 'Word (.docx)…', reason: 'the same, as a menu item', approved: true },
  { text: 'Word', reason: 'the same, as an export format label', approved: true },
  { text: 'Final Draft (.fdx)', reason: "an export format: the file a producer's software opens", approved: true },
  { text: 'Final Draft (.fdx)…', reason: 'the same, as a menu item', approved: true },
  { text: 'Final Draft', reason: 'the same, as an export format label', approved: true },
  { prefix: 'Print sends the typeset pages to a printer or a PDF. Export writes', reason: 'help: the list of export formats', approved: true },
  { prefix: 'Every feature in Inkblot is free, on every device, for everyone', reason: 'help: the promise itself ("nothing to upgrade to")', approved: true },
]

const sourceFiles = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name)
  if (statSync(path).isDirectory()) return SKIPPED.has(relative(root, path)) ? [] : sourceFiles(path)
  return /\.(jsx?|tsx?)$/.test(name) ? [path] : []
})

const kindOf = (path) => (path.endsWith('x') ? ts.ScriptKind.TSX : path.endsWith('.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS)
const isModuleName = (node) => ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent)
  || (ts.isCallExpression(node.parent) && node.parent.expression.kind === ts.SyntaxKind.ImportKeyword)

/** Every piece of text in a source file a writer could see, with its line. */
function textsOf(path, source = readFileSync(path, 'utf8')) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, kindOf(path))
  const texts = []
  const visit = (node) => {
    let text = null
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && !isModuleName(node)) text = node.text
    // A template as one text, each interpolation standing in as {}: so that
    // `Unlock everything for ${price}` is read whole.
    else if (ts.isTemplateExpression(node)) text = [node.head.text, ...node.templateSpans.map((span) => `{}${span.literal.text}`)].join('')
    else if (ts.isJsxText(node)) text = node.text.trim()
    if (text) texts.push({ text, line: file.getLineAndCharacterOfPosition(node.getStart()).line + 1 })
    ts.forEachChild(node, visit)
  }
  visit(file)
  return texts
}

/** What breaks the promise in one piece of text, or null. */
function breach(text) {
  if (MONEY.test(text) || PRICE.test(text) || (SOFT_MONEY.test(text) && PRICE_CUE.test(text))) return 'money'
  if (RIVALS.test(text) || RIVAL_WORDS.test(text) || WORD_APP.test(text)) return 'rival app'
  return null
}

// A template's {} stand-ins aren't part of what was approved.
const allowance = (text, plain = text.replaceAll('{}', '')) => ALLOWED.find((entry) => (entry.text !== undefined ? entry.text === plain : plain.startsWith(entry.prefix)))

const hits = sourceFiles(join(root, 'src')).flatMap((path) => textsOf(path)
  .map(({ text, line }) => ({ text, at: `${relative(root, path)}:${line}`, why: breach(text) }))
  .filter((hit) => hit.why))

const unlisted = hits.filter((hit) => !allowance(hit.text))
for (const hit of unlisted) console.log(`      ${hit.why}: ${hit.at} ${JSON.stringify(hit.text.slice(0, 100))}`)
ok('nothing a writer sees asks for money or names a rival app, beyond the allowed list', unlisted.length === 0)

const used = new Set(hits.map((hit) => allowance(hit.text)).filter(Boolean))
const stale = ALLOWED.filter((entry) => !used.has(entry))
for (const entry of stale) console.log(`      allowed but no longer found: ${JSON.stringify(entry.text ?? entry.prefix)}`)
ok('every allowed mention is still in the app', stale.length === 0)

const waiting = ALLOWED.filter((entry) => !entry.approved)
if (waiting.length) console.log(`      ${waiting.length} allowed mentions wait for the owner's OK (tests/unit/brand.mjs → ALLOWED)`)

// The guard itself catches what it is for.
const seeded = (source) => textsOf('seed.jsx', source).map(({ text }) => breach(text)).filter(Boolean)
ok('a seeded "Upgrade" label fails it', seeded('const b = <Button label="Upgrade" />').includes('money'))
ok('a trial beside a price fails it', seeded("toast('Start your 14-day trial, then $4 a month')").includes('money'))
ok('a rival app in JSX text fails it', seeded('const p = <p>Import from Scrivener</p>').includes('rival app'))
ok('a writing plan, a locked document and a word count pass it',
  seeded("const a = ['Plan your chapters', 'Unlock document', 'Word count', 'Plot twist']").length === 0)
ok('a price in an interpolation, or a bare price, fails it', seeded('const t = `Unlock everything for ${price}`; const u = "Only $5 a month"').filter((why) => why === 'money').length === 2)
ok('selling Inkblot itself fails it', seeded("const a = ['Buy Inkblot', 'Inkblot Pro']").filter((why) => why === 'money').length === 2)
ok('an everyday word is not an app unless capitalised', seeded("const a = 'Bear in mind the notion'").length === 0 && seeded("const b = 'Export to Bear'").includes('rival app'))
ok('comments and names never count', seeded('// Upgrade path for Scrivener\nconst upgradeScrivener = 1').length === 0)
