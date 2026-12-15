/**
 * bundle.mjs — `perf.mjs bundle`: what the production build ships, and what loads first.
 *
 *   perf.mjs bundle [--find <string>] [--json <file>]
 *   perf.mjs ab bundle --base <git-ref>
 *
 * The eager set is what index.html loads before the app can start: its entry script,
 * every `modulepreload` and every stylesheet. Sizes are raw and gzipped (level 9), and a
 * build is deterministic, so `ab bundle` needs no statistics: it fails (exit 1) when
 * head's eager set, its code or anything else it ships (fonts, media) grows at all.
 * `--find` names the chunks whose code contains a string, eager or lazy: where a
 * library ended up.
 *
 * It builds into a temporary directory and reads only that, never dist/.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { repo } from './page.mjs'
import { build, tempDir } from './prod.mjs'

const gz = (bytes) => zlib.gzipSync(bytes, { level: 9 }).length
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`

/** Every file under `dir`, as paths relative to `root`. */
const filesUnder = (dir, root = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name)
  return entry.isDirectory() ? filesUnder(full, root) : [path.relative(root, full)]
})

/**
 * The build in `outDir`: every code chunk's raw and gzipped size, the eager ones marked,
 * and everything else it ships (fonts, media, icons) as raw bytes.
 */
export function measureBuild(outDir) {
  const html = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8')
  const eager = new Set([...html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="\/?(assets\/[^"]+\.(?:js|css))"/g)].map((match) => match[1]))
  const chunks = fs.readdirSync(path.join(outDir, 'assets')).filter((file) => /\.(js|css)$/.test(file)).map((file) => {
    const bytes = fs.readFileSync(path.join(outDir, 'assets', file))
    return { file: `assets/${file}`, raw: bytes.length, gz: gz(bytes), eager: eager.has(`assets/${file}`), bytes }
  })
  const sum = (list, key) => list.reduce((total, chunk) => total + chunk[key], 0)
  const eagerChunks = chunks.filter((chunk) => chunk.eager)
  const code = new Set(chunks.map((chunk) => chunk.file))
  const others = filesUnder(outDir).filter((file) => !code.has(file))
  return {
    eager: { files: eagerChunks.map((chunk) => chunk.file), raw: sum(eagerChunks, 'raw'), gz: sum(eagerChunks, 'gz') },
    total: { raw: sum(chunks, 'raw'), gz: sum(chunks, 'gz') },
    other: { files: others.length, raw: others.reduce((total, file) => total + fs.statSync(path.join(outDir, file)).size, 0) },
    chunks: chunks.sort((a, b) => b.gz - a.gz),
  }
}

function buildIn(cwd) {
  const outDir = path.join(tempDir('inkblot-bundle-'), 'dist')
  build(cwd, outDir)
  return measureBuild(outDir)
}

export async function bundle(args) {
  const flag = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined }
  process.stderr.write('Building…\n')
  const sizes = buildIn(repo)
  console.log(`Eager: ${kb(sizes.eager.raw)} raw, ${kb(sizes.eager.gz)} gz, in ${sizes.eager.files.length} files`)
  for (const file of sizes.eager.files) console.log(`  ${file}`)
  console.log(`All code: ${kb(sizes.total.raw)} raw, ${kb(sizes.total.gz)} gz, ${sizes.chunks.length} files`)
  console.log(`Everything else (fonts, media, icons, index.html): ${kb(sizes.other.raw)} raw, ${sizes.other.files} files`)
  console.log('Largest (gz):')
  for (const chunk of sizes.chunks.slice(0, 15)) console.log(`  ${kb(chunk.gz).padStart(10)} ${kb(chunk.raw).padStart(10)}  ${chunk.eager ? 'eager' : 'lazy '}  ${chunk.file}`)
  const find = flag('find')
  if (find) {
    const hits = sizes.chunks.filter((chunk) => chunk.bytes.includes(find))
    console.log(`\n"${find}" is in ${hits.length ? '' : 'no chunk'}`)
    for (const chunk of hits) console.log(`  ${chunk.eager ? 'eager' : 'lazy '}  ${chunk.file}`)
  }
  const json = flag('json')
  if (json) fs.writeFileSync(json, JSON.stringify({ eager: sizes.eager, total: sizes.total, other: sizes.other, chunks: sizes.chunks.map(({ file, raw, gz, eager }) => ({ file, raw, gz, eager })) }, null, 1))
  return 0
}

/** `ab bundle`: head against `ref`, built the same way; any growth fails. */
export async function abBundle(ref) {
  const tree = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'inkblot-bundle-base-')), 'base')
  // The worktree goes before its folder, so git can remove it rather than prune it.
  process.once('exit', () => {
    try { execFileSync('git', ['worktree', 'remove', '--force', tree], { cwd: repo, stdio: 'ignore' }) } catch { /* never added */ }
    execFileSync('git', ['worktree', 'prune'], { cwd: repo, stdio: 'ignore' })
    fs.rmSync(path.dirname(tree), { recursive: true, force: true })
  })
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) process.once(signal, () => process.exit(code))
  execFileSync('git', ['worktree', 'add', '--detach', tree, ref], { cwd: repo, stdio: 'ignore' })
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(tree, 'node_modules'))
  process.stderr.write('Building both sides…\n')
  const base = buildIn(tree)
  const head = buildIn(repo)
  const rows = [['eager raw', base.eager.raw, head.eager.raw], ['eager gz', base.eager.gz, head.eager.gz], ['code raw', base.total.raw, head.total.raw], ['code gz', base.total.gz, head.total.gz], ['other raw', base.other.raw, head.other.raw]]
  console.log(`ab bundle · base ${ref}\n  ${'size'.padEnd(10)}${'base'.padStart(12)}${'head'.padStart(12)}${'Δ bytes'.padStart(10)}`)
  for (const [name, a, b] of rows) console.log(`${b > a ? '*' : ' '} ${name.padEnd(10)}${String(a).padStart(12)}${String(b).padStart(12)}${String(b - a).padStart(10)}`)
  const grew = rows.filter(([, a, b]) => b > a).map(([name]) => name)
  console.log(grew.length ? `\nFAIL: grew: ${grew.join(', ')}` : '\nPASS: nothing grew.')
  return grew.length ? 1 : 0
}
