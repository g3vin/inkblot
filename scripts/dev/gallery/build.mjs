/**
 * build.mjs — a rating gallery's page from its manifest (scripts/dev/gallery.mjs build).
 *
 * Writes <out>/index.html (page.html with the gallery's data inlined) and copies each
 * capture to <out>/shots/, ready for the artifacts publish_files tool. The manifest:
 *
 *   { "title": "Editor: light or midnight", "surface": "editor-text",
 *     "question": "Which reads as the calmer room?",
 *     "variants": [{ "id": "light", "label": "Light", "about": "…",
 *                    "open": "/?mock&variant=modals:B", "how": "…",
 *                    "captures": [{ "file": "<path>", "caption": "Desktop" }] }],
 *     "tasks": [{ "id": "open-doc", "task": "Open Chapter two" }] }
 *
 * Capture paths are relative to the manifest. Galleries show only captures of the mock
 * (`capture.mjs` against `/?mock`), so every `open` must start with `/?mock`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SUS_ITEMS } from './ratings.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const ID = /^[a-z0-9-]+$/
const CAPTURES = path.resolve(here, '../../../design-review/out')
const DEV_URL = 'http://localhost:5173'

/** Throws on the first thing a page would render wrongly or a pull couldn't match. */
export function checkManifest(manifest) {
  const fail = (why) => { throw new Error(`manifest: ${why}`) }
  if (!manifest.title) fail('needs a title')
  if (!Array.isArray(manifest.variants) || manifest.variants.length < 2) fail('needs two or more variants')
  for (const [kind, list] of [['variant', manifest.variants], ['task', manifest.tasks ?? []]]) {
    const ids = list.map((x) => x.id)
    for (const id of ids) if (!ID.test(id ?? '')) fail(`${kind} id ${JSON.stringify(id)} is not lower-case letters, digits and hyphens`)
    if (new Set(ids).size !== ids.length) fail(`two ${kind}s share an id`)
  }
  for (const v of manifest.variants) {
    if (!String(v.open ?? '').startsWith('/?mock')) fail(`${v.id}: open must start with /?mock`)
    if (!v.captures?.length) fail(`${v.id}: no captures`)
  }
}

/** The page for a manifest, given where each capture will be served. */
export function renderPage(manifest, srcOf) {
  const data = {
    title: manifest.title,
    question: manifest.question ?? '',
    variants: manifest.variants.map((v) => ({
      id: v.id,
      label: v.label ?? v.id,
      about: v.about ?? '',
      how: v.how ?? '',
      url: DEV_URL + v.open,
      captures: v.captures.map((c, i) => ({ src: srcOf(v, c, i), caption: c.caption ?? '' })),
    })),
    tasks: manifest.tasks ?? [],
    sus: SUS_ITEMS,
  }
  // JSON inside a <script> ends at the first `</`, so no `<` may stay literal.
  const json = JSON.stringify(data).replace(/</g, '\\u003c')
  const page = fs.readFileSync(path.join(here, 'page.html'), 'utf8')
  return page.replace('__GALLERY__', () => json).replace('__TITLE__', () => data.title.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`))
}

/**
 * Where a capture is read from. A gallery is published, so it may hold only screenshots
 * capture.mjs wrote of the mock: a path outside design-review/out/ is refused.
 */
export function captureSource(from, file) {
  const source = path.resolve(from, file)
  if (!source.startsWith(CAPTURES + path.sep)) throw new Error(`manifest: ${file} is not under design-review/out/`)
  return source
}

/** Writes the page and its captures; returns the files to publish, `{ as, path }`. */
export function buildGallery(manifestPath, outDir) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  checkManifest(manifest)
  const from = path.dirname(manifestPath)
  fs.mkdirSync(path.join(outDir, 'shots'), { recursive: true })
  const files = []
  const srcOf = (v, c, i) => {
    const as = `shots/${v.id}-${i + 1}${path.extname(c.file)}`
    const target = path.join(outDir, as)
    fs.copyFileSync(captureSource(from, c.file), target)
    files.push({ as, path: target })
    return as
  }
  const index = path.join(outDir, 'index.html')
  fs.writeFileSync(index, renderPage(manifest, srcOf))
  return [{ as: 'index.html', path: index }, ...files]
}
