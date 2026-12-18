#!/usr/bin/env node
/**
 * gallery.mjs — rating galleries: the user scores design variants (1–5, notes, a pick)
 * and usability (SEQ per task, SUS) on a private claude-artifacts page with a database.
 *
 *   node scripts/dev/gallery.mjs build <manifest.json> [--out <dir>]
 *   node scripts/dev/gallery.mjs pull <slug> --manifest <manifest.json> --export <db.json> [--into <dir>]
 *
 * Node can't reach the artifacts tools, so the work is split: this script does what is
 * deterministic, and the agent running the round does the publishing and the reading.
 *
 *   1. Capture each variant from the mock: `capture.mjs --only <surface> --variant
 *      <family>:<id>` (or a theme each, `--themes`), and list the PNGs in a manifest
 *      beside the item (format in gallery/build.mjs).
 *   2. `build` writes the page and its shots to design-review/out/gallery/<name>/ and
 *      prints the files to publish.
 *   3. The agent publishes them with publish_files (private; never shared by the agent),
 *      then declare_capabilities with `{ db: {} }`, and records the slug in the manifest.
 *   4. After the user rates, the agent runs db_list on scores, pick, seq and sus and writes
 *      them to one JSON file (format in gallery/ratings.mjs), then `pull`, which writes
 *      ratings.json beside the manifest (or in --into): scores, notes, the pick, SEQ and
 *      the SUS score. gallery/example.json is the manifest of the dry run: two themes of
 *      the editor, as no surface has a variant family yet.
 */
import fs from 'node:fs'
import path from 'node:path'
import { buildGallery } from './gallery/build.mjs'
import { toRatings } from './gallery/ratings.mjs'
import { cli, repo } from './surfaces.mjs'

const { args, opt } = cli()
const [command, target] = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

if (command === 'build' && target) {
  const name = path.basename(target, '.json')
  const out = path.resolve(opt('out', path.join(repo, 'design-review/out/gallery', name)))
  const files = buildGallery(path.resolve(target), out)
  console.log(JSON.stringify(files, null, 2))
} else if (command === 'pull' && target && opt('manifest') && opt('export')) {
  const manifestPath = path.resolve(opt('manifest'))
  const ratings = toRatings(readJson(manifestPath), readJson(path.resolve(opt('export'))), target)
  const file = path.join(path.resolve(opt('into', path.dirname(manifestPath))), 'ratings.json')
  fs.writeFileSync(file, `${JSON.stringify(ratings, null, 2)}\n`)
  console.log(`${file}: pick ${ratings.pick.variant ?? 'none'}, SUS ${ratings.sus.score ?? 'incomplete'}`)
} else {
  console.error('usage: gallery.mjs build <manifest.json> [--out <dir>]\n       gallery.mjs pull <slug> --manifest <manifest.json> --export <db.json> [--into <dir>]')
  process.exit(1)
}
