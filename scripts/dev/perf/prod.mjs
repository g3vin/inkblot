/**
 * prod.mjs — the production build, for `perf.mjs --prod`, `ab --prod` and `bundle`.
 *
 * The dev build skews what perf measures (React's development mode, StrictMode's double
 * renders), so `--prod` measures `vite build` served by `vite preview` instead. A
 * production build has no `?mock` branch (src/main.jsx keeps it dev only), so the
 * mock's source goes into the page as an init script (page.mjs `openMock`, `mock`).
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { repo, startDev } from './page.mjs'

/** Runs `npm run build` in `cwd` into `outDir`, quietly unless it fails. */
export function build(cwd, outDir) {
  execFileSync('npm', ['run', 'build', '--', '--outDir', outDir, '--emptyOutDir'], { cwd, stdio: ['ignore', 'ignore', 'inherit'] })
}

/** scripts/dev/tauri-mock.js's source, for a production page's init script. */
export const mockSource = () => fs.readFileSync(path.join(repo, 'scripts/dev/tauri-mock.js'), 'utf8')

/** A temporary directory that is removed when the process exits, a signal's included. */
export function tempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  process.once('exit', () => fs.rmSync(dir, { recursive: true, force: true }))
  // Node runs no 'exit' handlers on a signal unless something exits on it.
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) process.once(signal, () => process.exit(code))
  return dir
}

/**
 * This tree built and served on `port`: `{ url, mock, stop }`, `mock` ready for
 * openMock. The build goes to a temporary directory, never to dist/.
 */
export async function serveProd(port) {
  const outDir = path.join(tempDir('inkblot-perf-'), 'dist')
  process.stderr.write('Building…\n')
  build(repo, outDir)
  const server = await startDev(port, repo, outDir)
  return { ...server, mock: mockSource() }
}
