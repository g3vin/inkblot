// node analyze.mjs prof.json [k] — self and inclusive time by function, /src/ lines mapped through Vite's inline source maps.
import fs from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire('/Users/gavin/programming-projects/inkblot/package.json')
const { SourceMapConsumer } = require('source-map-js')

const [file, kArg = '18'] = process.argv.slice(2)
const k = Number(kArg)
const prof = JSON.parse(fs.readFileSync(file, 'utf8'))
const byId = new Map(prof.nodes.map((n) => [n.id, n]))
const parent = new Map()
for (const n of prof.nodes) for (const c of n.children || []) parent.set(c, n.id)
const dt = new Map()
prof.samples.forEach((id, i) => dt.set(i, (prof.timeDeltas[i + 1] ?? prof.timeDeltas[i]) / 1000))
const self = new Map(), incl = new Map()
const key = (cf) => `${cf.functionName || '(anon)'}|${cf.url}|${cf.lineNumber}|${cf.columnNumber}`
let total = 0
prof.samples.forEach((id, i) => {
  const d = dt.get(i); total += d
  const n = byId.get(id); const cf = n.callFrame
  if (!['(idle)', '(program)', '(garbage collector)'].includes(cf.functionName) || true) self.set(key(cf), (self.get(key(cf)) || 0) + d)
  const seen = new Set()
  for (let x = id; x != null; x = parent.get(x)) { const kk = key(byId.get(x).callFrame); if (!seen.has(kk)) { seen.add(kk); incl.set(kk, (incl.get(kk) || 0) + d) } }
})
const maps = new Map()
async function mapLoc(url, line, col) {
  if (!url.includes('/src/')) return null
  if (!maps.has(url)) {
    try {
      const txt = await (await fetch(url)).text()
      const m = txt.match(/sourceMappingURL=data:application\/json;(?:charset=utf-8;)?base64,([A-Za-z0-9+/=]+)/)
      maps.set(url, m ? new SourceMapConsumer(JSON.parse(Buffer.from(m[1], 'base64').toString())) : null)
    } catch { maps.set(url, null) }
  }
  const c = maps.get(url)
  if (!c) return null
  const p = c.originalPositionFor({ line: line + 1, column: col })
  return p.line ? `${p.source?.replace(/^.*\/src\//, 'src/')}:${p.line}` : null
}
const fmt = async (kk, v) => {
  const [fn, url, line, col] = kk.split('|')
  const short = url.replace(/^https?:\/\/localhost:5173/, '').replace(/\?.*$/, '').replace(/^.*node_modules\/(\.vite\/deps\/)?/, 'dep:')
  const mapped = await mapLoc(url, Number(line), Number(col))
  return `${v.toFixed(0).padStart(6)}ms ${fn} ${mapped || `${short}:${Number(line) + 1}`}`
}
console.log(`total ${total.toFixed(0)}ms`)
console.log('SELF')
for (const [kk, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, k)) console.log(await fmt(kk, v))
console.log('INCLUSIVE (src only)')
for (const [kk, v] of [...incl].filter(([kk]) => kk.includes('/src/')).sort((a, b) => b[1] - a[1]).slice(0, k)) console.log(await fmt(kk, v))
