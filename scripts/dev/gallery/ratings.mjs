/**
 * ratings.mjs — the pure half of a rating gallery (scripts/dev/gallery.mjs): the SUS
 * score, and the database export turned into the item's ratings.json.
 *
 * The export is what the agent copies out of the gallery's database with the artifacts
 * tools (db_list on each collection), one key per collection, each a list of the
 * documents as db_list returns them, `{ id, data }`:
 *
 *   { "slug": "…", "scores": [{ "id": "<variant>", "data": { "score": 4, "notes": "…" } }],
 *     "pick": [{ "id": "choice", "data": { "variant": "<variant>", "why": "…" } }],
 *     "seq": [{ "id": "<task>", "data": { "score": 6, "notes": "…" } }],
 *     "sus": [{ "id": "answers", "data": { "items": [4, 2, …] } }] }
 */

export const SUS_ITEMS = [
  'I think that I would like to use this feature frequently.',
  'I found it unnecessarily complex.',
  'I thought it was easy to use.',
  'I think that I would need the support of a technical person to be able to use it.',
  'I found the various functions in it were well integrated.',
  'I thought there was too much inconsistency in it.',
  'I would imagine that most people would learn to use it very quickly.',
  'I found it very cumbersome to use.',
  'I felt very confident using it.',
  'I needed to learn a lot of things before I could get going with it.',
]

/**
 * Brooke's System Usability Scale: each answer 1–5; an odd item counts its answer less
 * one, an even item five less its answer, and the sum times 2.5 gives 0–100. An
 * unanswered or out-of-range item makes the score null rather than a misleading number.
 */
export function susScore(items) {
  if (!Array.isArray(items) || items.length !== 10) return null
  if (!items.every((x) => Number.isInteger(x) && x >= 1 && x <= 5)) return null
  const sum = items.reduce((total, x, i) => total + (i % 2 === 0 ? x - 1 : 5 - x), 0)
  return sum * 2.5
}

const byId = (docs = []) => new Map(docs.map((doc) => [doc.id, doc.data ?? {}]))
const inRange = (x, lo, hi) => (Number.isInteger(x) && x >= lo && x <= hi ? x : null)

/** The manifest and one database export → what ratings.json holds. */
export function toRatings(manifest, dump, slug) {
  if (dump.slug && dump.slug !== slug) throw new Error(`the export is of ${dump.slug}, not ${slug}`)
  const scores = byId(dump.scores)
  const seq = byId(dump.seq)
  const pick = byId(dump.pick).get('choice') ?? {}
  const answers = byId(dump.sus).get('answers')?.items ?? []
  const known = new Set(manifest.variants.map((v) => v.id))
  return {
    slug,
    title: manifest.title,
    surface: manifest.surface,
    variants: manifest.variants.map((v) => ({
      id: v.id,
      label: v.label,
      score: inRange(scores.get(v.id)?.score, 1, 5),
      notes: scores.get(v.id)?.notes ?? '',
    })),
    pick: { variant: known.has(pick.variant) ? pick.variant : null, why: pick.why ?? '' },
    seq: (manifest.tasks ?? []).map((t) => ({
      id: t.id,
      task: t.task,
      score: inRange(seq.get(t.id)?.score, 1, 7),
      notes: seq.get(t.id)?.notes ?? '',
    })),
    sus: { items: answers, score: susScore(answers) },
  }
}
