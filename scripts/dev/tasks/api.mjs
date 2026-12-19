/**
 * tasks/api.mjs — what a task script in tests/tasks/ is handed (`t`), so it reads as the
 * writer's steps: `t.step('open the command palette', () => t.press('Meta+k'))`. It
 * counts steps and errors (a failed step, a page error, a console error, pointer input in
 * keyboard mode) for scripts/dev/tasks.mjs, and summarises repeated runs.
 *
 * In keyboard mode `click` and `hover` throw, and the page refuses pointer input
 * (`POINTER_GUARD`): a task that reaches for the mouse through `t.page` fails too.
 */

const TIMEOUT = 5000

export class KeyboardOnly extends Error {}

/** The `t` a task is handed, and `run(script)`, which resolves to its record. `page` is a Playwright page. */
export function createTask(page, { keyboard = false, url } = {}) {
  const record = { steps: [], errors: [] }
  const error = (kind, message) => record.errors.push({ kind, message: String(message).split('\n')[0] })
  page.on('pageerror', (e) => error('page', e.message))
  page.on('console', (m) => m.type() === 'error' && error('console', m.text()))

  const pointer = (what) => {
    if (keyboard) throw new KeyboardOnly(`${what} in keyboard mode`)
  }
  const t = {
    page,
    keyboard,
    /** One user step: counted, timed, and the task stops at the first that fails. */
    async step(name, fn) {
      const started = Date.now()
      const entry = { name, ok: true }
      record.steps.push(entry)
      try {
        await fn()
      } catch (e) {
        entry.ok = false
        error('step', `${name}: ${e.message}`)
        throw e
      } finally {
        entry.ms = Date.now() - started
      }
    },
    /** The app, fresh: `url` is the `/?mock` page. */
    open: () => page.goto(url, { waitUntil: 'networkidle' }),
    role: (role, name, options) => page.getByRole(role, { name, exact: true, ...options }),
    press: (key) => page.keyboard.press(key),
    type: (text) => page.keyboard.type(text, { delay: 10 }),
    /** The pointer at the middle of the element, as a hand lands: whatever is on top there takes it. */
    async click(locator) {
      pointer('click')
      await locator.scrollIntoViewIfNeeded({ timeout: TIMEOUT })
      const box = await locator.boundingBox({ timeout: TIMEOUT })
      if (!box) throw new Error(`${locator} has no box`)
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    },
    async hover(locator) {
      pointer('hover')
      await locator.hover({ timeout: TIMEOUT })
    },
    async expectVisible(locator) {
      await locator.waitFor({ state: 'visible', timeout: TIMEOUT })
    },
    async expectHidden(locator) {
      await locator.waitFor({ state: 'hidden', timeout: TIMEOUT })
    },
    async expectFocused(locator) {
      await locator.waitFor({ state: 'attached', timeout: TIMEOUT })
      const focused = await page.waitForFunction((el) => el === document.activeElement, await locator.elementHandle(), { timeout: TIMEOUT }).catch(() => null)
      if (!focused) throw new Error(`${locator} never took focus (focus is on ${await describeFocus(page)})`)
    },
  }
  /** Run a task's script on `t`, then close the record with the pointer input the page refused. */
  const run = async (script) => {
    try {
      await script(t)
    } catch (e) {
      // A failed step has counted itself; anything else thrown is the task's own error.
      if (record.steps.every((s) => s.ok)) error('task', e.message)
    }
    const refused = keyboard ? await page.evaluate(() => window.__ibTasksPointer ?? []).catch(() => []) : []
    for (const type of refused) error('pointer', `${type} in keyboard mode`)
    return record
  }
  return { t, run }
}

const describeFocus = (page) =>
  page.evaluate(() => {
    const el = document.activeElement
    return el ? `${el.tagName.toLowerCase()}${el.getAttribute('aria-label') ? ` "${el.getAttribute('aria-label')}"` : ''}` : 'nothing'
  })

/** Installed before the page loads in keyboard mode: real pointer input is stopped and noted. */
export const POINTER_GUARD = () => {
  window.__ibTasksPointer = []
  for (const type of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'mousemove', 'wheel', 'touchstart', 'contextmenu']) {
    addEventListener(type, (event) => {
      if (!event.isTrusted) return
      if (!window.__ibTasksPointer.includes(type)) window.__ibTasksPointer.push(type)
      event.preventDefault()
      event.stopImmediatePropagation()
    }, { capture: true })
  }
}

/**
 * One row per task, engine and mode from every run: how many passed, the step and error
 * counts (`stable` when every repeat had the same ones) and the median wall time.
 */
export function summarise(runs) {
  const rows = new Map()
  for (const run of runs) {
    const key = `${run.task}\u0000${run.engine}\u0000${run.mode}`
    if (!rows.has(key)) rows.set(key, { task: run.task, engine: run.engine, mode: run.mode, runs: [] })
    rows.get(key).runs.push(run)
  }
  return [...rows.values()].map(({ runs: group, ...row }) => {
    const steps = group.map((r) => r.steps.length)
    const errors = group.map((r) => r.errors.length)
    const ms = group.map((r) => r.ms).sort((a, b) => a - b)
    return {
      ...row,
      passed: group.filter((r) => r.ok).length,
      total: group.length,
      steps: steps[0],
      errors: errors[0],
      stable: steps.every((n) => n === steps[0]) && errors.every((n) => n === errors[0]),
      medianMs: ms[Math.floor((ms.length - 1) / 2)],
    }
  })
}

/** A run passes with at least one step (none checks nothing), no failed step and no error of any kind. */
export const passed = (record) => record.steps.length > 0 && record.errors.length === 0 && record.steps.every((s) => s.ok)
