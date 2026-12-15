/**
 * The generated fixtures (scripts/dev/fixtures/generate.mjs) counted by both sides:
 * every document's words, the million-word `scale` project's included, so the JS and
 * Rust counters agree on the corpus the scale tests measure, not only on short strings.
 */
import { fixture, htmlOf } from '../../../scripts/dev/fixtures/generate.mjs'
import { countWords } from '../../../src/lib/versionHistory.js'

export default {
  name: 'fixtures',
  *cases() {
    for (const name of ['scale', 'scripts', 'kinds']) {
      for (const content of Object.values(fixture(name).files)) {
        const doc = JSON.parse(content).content
        if (doc?.type !== 'doc') continue
        const html = htmlOf(doc)
        yield { fn: 'countWords', args: [html, true], expected: countWords(html, true) }
      }
    }
  },
}
