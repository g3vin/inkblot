/**
 * docrefs — the docs agents read first still point at real things:
 *
 *   - every backticked path in CLAUDE.md, ARCHITECTURE.md, CONTRIBUTING.md,
 *     .claude/rules/*.md, .claude/skills/<skill>/SKILL.md and scripts/README.md exists:
 *     from the repo root, from the doc's own folder, or as the end of a tracked file's
 *     path (the docs write `print/compile.ts` and `Editor.jsx` for short)
 *   - every `npm run <script>` they name is in package.json
 *   - every suite in run.mjs's SUITES is described in its header
 *
 * A doc that names a deleted file sends the next session looking for it.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ok } from './assert.mjs'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (file) => fs.readFileSync(path.join(repo, file), 'utf8')
const inDir = (dir) => fs.readdirSync(path.join(repo, dir))

const DOCS = [
  'CLAUDE.md', 'ARCHITECTURE.md', 'CONTRIBUTING.md', 'scripts/README.md',
  ...inDir('.claude/rules').filter((file) => file.endsWith('.md')).map((file) => `.claude/rules/${file}`),
  ...inDir('.claude/skills').map((skill) => `.claude/skills/${skill}/SKILL.md`).filter((file) => fs.existsSync(path.join(repo, file))),
]

// Named on purpose though absent: made at run time, or an example name.
const ABSENT = new Set(['src-tauri/permissions/', 'useX.js', 'src/hooks/useX.js', 'x/mod.rs'])
const ABSENT_UNDER = ['.claude/audit/', 'design-review/out/']
const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: repo, encoding: 'utf8' }).split('\n').filter(Boolean)
const endsTracked = (ref) => {
  const tail = `/${ref.replace(/^\.\//, '')}`
  return tracked.some((file) => `/${file}`.endsWith(tail) || (ref.endsWith('/') && `/${file}`.includes(tail)))
}

// A path: folders and a file name with an extension, or a folder ending in /. It is
// the repo's when it starts in one of the repo's folders or names source code; a bare
// `session.json` or `.story/calendar.json` is a file the app writes, not one in here.
const PATH = /^(?:\.\/)?[\w.@-]+(?:\/[\w.@-]+)*(?:\.(?:mjs|cjs|js|jsx|ts|tsx|json|md|css|rs|toml|yml|yaml|py|sh|html)|\/)$/
const ROOTS = /^(?:\.\/)?(?:src|src-tauri|scripts|tests|docs|showcase|design-review|\.claude|\.github|public)\//
const CODE = /\.(?:mjs|cjs|js|jsx|ts|tsx|rs|css|py|sh)$/

/** Backticked spans of `text` that are repo paths. */
export function pathsIn(text) {
  return [...text.matchAll(/`([^`\n]+)`/g)].map((match) => match[1].replace(/:\d+(?:-\d+)?$/, ''))
    .filter((span) => PATH.test(span) && (ROOTS.test(span) || CODE.test(span)))
}

const exists = (doc, ref) => ABSENT.has(ref) || ABSENT_UNDER.some((dir) => ref.startsWith(dir)) || [repo, path.join(repo, path.dirname(doc))].some((root) => fs.existsSync(path.join(root, ref))) || endsTracked(ref)

const missing = DOCS.flatMap((doc) => pathsIn(read(doc)).filter((ref) => !exists(doc, ref)).map((ref) => `${doc}: ${ref}`))
ok(`every backticked path in ${DOCS.length} docs exists${missing.length ? ` (missing: ${missing.join('; ')})` : ''}`, missing.length === 0)

const scripts = new Set(Object.keys(JSON.parse(read('package.json')).scripts))
const unknownScripts = DOCS.flatMap((doc) => [...read(doc).matchAll(/npm run ([\w:.-]+)/g)].filter((match) => !scripts.has(match[1])).map((match) => `${doc}: npm run ${match[1]}`))
ok(`every npm run the docs name is a script${unknownScripts.length ? ` (unknown: ${unknownScripts.join('; ')})` : ''}`, unknownScripts.length === 0)

const runner = read('tests/unit/run.mjs')
const header = runner.slice(0, runner.indexOf('*/'))
const suites = [...runner.match(/const SUITES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((match) => match[1])
const undescribed = suites.filter((suite) => !new RegExp(`^ \\*\\s+${suite}\\b`, 'm').test(header))
ok(`every suite is described in run.mjs's header${undescribed.length ? ` (not: ${undescribed.join(', ')})` : ''}`, undescribed.length === 0)

// The check itself: a path that is gone is caught, a real one is not.
ok('a backticked path is found', pathsIn('see `src/lib/docKind.js:12` and `npm`').join() === 'src/lib/docKind.js')
ok('a missing path is reported', !exists('CLAUDE.md', 'src/lib/noSuchModule.js') && exists('CLAUDE.md', 'src/lib/docKind.js'))
ok('a path beside the doc counts', exists('scripts/README.md', 'affected.mjs'))
ok('the end of a tracked path counts, and only a whole name', exists('ARCHITECTURE.md', 'print/compile.ts') && !exists('ARCHITECTURE.md', 'rint/compile.ts'))
