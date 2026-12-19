/**
 * The task runner's API (scripts/dev/tasks/api.mjs) on a stand-in page: steps and errors
 * are counted once each, keyboard mode refuses the pointer, and repeated runs summarise
 * to one row that says whether their counts held.
 */
import { KeyboardOnly, createTask, passed, summarise } from '../../scripts/dev/tasks/api.mjs'
import { ok } from './assert.mjs'

function fakePage({ refused = [] } = {}) {
  const listeners = {}
  const clicks = []
  return {
    clicks,
    emit: (event, value) => listeners[event]?.(value),
    on: (event, fn) => { listeners[event] = fn },
    keyboard: { press: async () => {}, type: async () => {} },
    mouse: { click: async (x, y) => clicks.push([x, y]) },
    evaluate: async () => refused,
  }
}
const box = { scrollIntoViewIfNeeded: async () => {}, boundingBox: async () => ({ x: 10, y: 20, width: 40, height: 10 }) }

{
  const page = fakePage()
  const { t, run } = createTask(page)
  const record = await run(async () => {
    await t.step('one', () => t.press('Tab'))
    await t.step('two', () => t.click(box))
  })
  ok('a pointer run counts each step and clicks the middle of the element', record.steps.length === 2 && page.clicks[0][0] === 30 && page.clicks[0][1] === 25)
  ok('a run with no failed step and no error passes', passed(record))
}

{
  const page = fakePage({ refused: ['pointerdown'] })
  const { t, run } = createTask(page, { keyboard: true })
  const record = await run(async () => {
    await t.step('press', () => t.press('Tab'))
    await t.step('click', () => t.click(box))
    await t.step('never reached', () => {})
  })
  ok('keyboard mode: click throws, and the task stops at that step', record.steps.length === 2 && !record.steps[1].ok && !page.clicks.length)
  ok('keyboard mode: the failed step and the refused pointer input are one error each', record.errors.length === 2 && record.errors.map((e) => e.kind).join() === 'step,pointer')
  let threw = null
  await t.hover(box).catch((e) => { threw = e })
  ok('keyboard mode: hover throws KeyboardOnly', threw instanceof KeyboardOnly)
}

{
  const page = fakePage()
  const { run } = createTask(page)
  const record = await run(async () => {
    page.emit('pageerror', new Error('boom\nstack'))
    page.emit('console', { type: () => 'error', text: () => 'bad' })
    page.emit('console', { type: () => 'warning', text: () => 'fine' })
    throw new Error('outside any step')
  })
  ok('page errors and console errors count, warnings do not, and a throw outside a step is the task\'s', record.errors.map((e) => e.kind).join() === 'page,console,task')
  ok('an error keeps only its first line', record.errors[0].message === 'boom')
  ok('a run with an error but no failed step still fails', !passed(record))
  ok('a run with no steps fails', !passed({ steps: [], errors: [] }))
}

const runOf = (steps, errors, ms, passes = true) => ({ task: 'a', engine: 'webkit', mode: 'pointer', steps: Array(steps).fill({ ok: true }), errors: Array(errors).fill({}), ms, ok: passes })
const [same] = summarise([runOf(5, 0, 300), runOf(5, 0, 100), runOf(5, 0, 200)])
ok('summarise: repeats with the same counts are stable, with the median time', same.stable && same.passed === 3 && same.total === 3 && same.medianMs === 200)
const [varied] = summarise([runOf(5, 0, 100), runOf(4, 1, 100, false)])
ok('summarise: a repeat with other counts is not stable and a failed run is not passed', !varied.stable && varied.passed === 1)
const rows = summarise([runOf(5, 0, 100), { ...runOf(5, 0, 100), engine: 'chromium' }, { ...runOf(6, 0, 100), mode: 'keyboard' }])
ok('summarise: one row per task, engine and mode', rows.length === 3)
