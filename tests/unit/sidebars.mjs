/**
 * The sidebars' docking (hooks/useResizableSidebar.js) as the window narrows:
 *
 *   - wide, a pinned sidebar docks, and its button hides it and docks it again
 *   - narrow, a pinned sidebar hides instead of docking, its button brings it up
 *     hovering and puts it away, and the pin is kept
 *   - widened again it docks, and what was hovering is not left over
 *   - the button's label says what it will do
 */
import { JSDOM } from 'jsdom'
import { installGlobals } from './install-globals.mjs'
import { ok } from './assert.mjs'

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true })
installGlobals(dom.window, ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node',
  'requestAnimationFrame', 'cancelAnimationFrame', 'CustomEvent', 'Event'])
globalThis.IS_REACT_ACT_ENVIRONMENT = true

// A window whose width the test sets: only the narrow query is asked.
const listeners = new Set()
let narrow = false
window.matchMedia = (query) => ({
  get matches() { return query.includes('max-width') ? narrow : false },
  addEventListener: (_, fn) => listeners.add(fn),
  removeEventListener: (_, fn) => listeners.delete(fn),
})
const resize = (toNarrow) => act(async () => {
  narrow = toNarrow
  for (const fn of listeners) fn()
})

const React = (await import('react')).default
const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { sidebarToggleLabel, useResizableSidebar } = await import('../../src/hooks/useResizableSidebar.js')
const { getPreference } = await import('../../src/lib/preferences')

let side
function Probe() {
  side = useResizableSidebar(220, 200, 340, 'left')
  return null
}
const root = createRoot(document.getElementById('root'))
await act(async () => { root.render(React.createElement(Probe)) })
const saved = () => JSON.parse(getPreference('inkblot.sidebar.left') || 'null')

ok('wide: a pinned sidebar docks', side.pinned && side.shown && !side.peeked && !side.narrow)
ok('wide: its button offers to hide it', sidebarToggleLabel(side, 'sidebar') === 'Hide sidebar')
await act(async () => side.togglePin())
ok('wide: the button hides it and unpins it', !side.pinned && !side.shown && saved()?.pinned === false)
ok('wide: hidden, its button offers to keep it open', sidebarToggleLabel(side, 'sidebar') === 'Keep sidebar open')
await act(async () => side.togglePin())
ok('wide: the button docks it again', side.pinned && saved()?.pinned === true)

await resize(true)
ok('narrow: a pinned sidebar is not docked and not on screen', side.narrow && !side.pinned && !side.shown)
ok('narrow: the pin is kept', saved()?.pinned === true)
ok('narrow: its button offers to show it', sidebarToggleLabel(side, 'sidebar') === 'Show sidebar')
await act(async () => side.togglePin())
ok('narrow: the button brings it up hovering', side.peeked && side.shown && !side.pinned)
ok('narrow: hovering, its button offers to hide it', sidebarToggleLabel(side, 'sidebar') === 'Hide sidebar')
ok('narrow: hovering leaves the pin as it was', saved()?.pinned === true)
await act(async () => side.collapse())
ok('narrow: putting it away hides the hover and keeps the pin', !side.shown && saved()?.pinned === true)
await act(async () => side.pin())
ok('narrow: pinning it brings it up hovering', side.peeked && !side.pinned)

await resize(false)
ok('widened: it docks again, with nothing left hovering', side.pinned && !side.peeked && side.shown)

await act(async () => side.togglePin())
await resize(true)
await act(async () => side.pin())
ok('narrow: pinning an unpinned sidebar brings it up hovering, and leaves it unpinned',
  side.peeked && saved()?.pinned === false)
await act(async () => side.collapse())
await act(async () => side.togglePin())
await resize(false)
ok('an unpinned sidebar brought up on a narrow window is hidden once the window widens',
  !side.pinned && !side.shown && saved()?.pinned === false)

await act(async () => root.unmount())
