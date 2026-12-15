/**
 * useResizableSidebar.js — width/visibility state machine for the two
 * sidebars.
 *
 * Two states, as in Arc and Dia: pinned (docked on the window's tray, pushing the
 * document card over) and hidden. While hidden a sidebar can be peeked: it hovers
 * over the card, triggered by the pointer reaching the window edge or by something
 * asking for it (`open`, a note clicked with the inspector hidden). The sidebar
 * component itself decides when a peek ends (see onAutoCollapse usage).
 *
 * On a window narrower than NARROW_WINDOW a pinned sidebar is not docked: docked, the two
 * leave the card and its toolbar too little room (an iPad upright). It hides, as if
 * unpinned, and its button and command bring it up hovering instead. The pin itself
 * is kept, so widening the window docks it again.
 *
 * Dragging the resizer adjusts width within [min, max]; pulled past either, it gives
 * as a rubber band (stiffer for a mouse than a finger) and springs back when let go,
 * and caught as it springs back it is held where it is drawn. Dragging past the
 * collapse threshold hides the sidebar, and so does letting go of it thrown toward its
 * edge hard enough to coast there.
 */
import { useState, useCallback, useEffect, useRef } from 'react'
import { getPreference, setPreference } from '../lib/preferences'
import {
  DECELERATION, SPRINGS, project, rubberClamp, rubberCoefficient, rubberSlope, rubberUnclamp, trackSample, velocityFrom,
} from '../ui/physics.js'
import { SpringValue } from '../ui/useSpring.js'

/** How close to its window edge a drag must come to hide the sidebar. */
const COLLAPSE_THRESHOLD = 40
/** How far past min or max the rubber band could ever stretch, in px. */
const RESIZE_GIVE = 60

/** Narrower than this, pinned sidebars hover rather than dock (docs/DESIGN.md §6). */
const NARROW_WINDOW = '(max-width: 999px)'

function useNarrowWindow() {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.(NARROW_WINDOW).matches))
  useEffect(() => {
    const query = window.matchMedia?.(NARROW_WINDOW)
    if (!query) return undefined
    const update = () => setNarrow(query.matches)
    update()
    query.addEventListener?.('change', update)
    return () => query.removeEventListener?.('change', update)
  }, [])
  return narrow
}

/**
 * The label of the button or command that toggles a sidebar (`noun`: 'sidebar' or
 * 'inspector'), from what it would do: hide it, show it hovering, or dock it.
 */
export function sidebarToggleLabel(sidebar, noun) {
  if (sidebar.held) return `Hide ${noun}`
  return sidebar.narrow ? `Show ${noun}` : `Keep ${noun} open`
}

/** Where a sidebar's width and whether it is pinned are kept: inkblot.sidebar.left / right. */
const sidebarKey = (side) => `inkblot.sidebar.${side}`

/** The saved width and pin, within [min, max]; the defaults for anything unreadable. */
function readSidebar(side, initial, min, max) {
  try {
    const saved = JSON.parse(getPreference(sidebarKey(side)) || 'null')
    const width = Number.isFinite(saved?.width) ? Math.min(max, Math.max(min, saved.width)) : initial
    return { width, pinned: saved?.pinned !== false }
  } catch {
    return { width: initial, pinned: true }
  }
}

export function useResizableSidebar(initial, min, max, side = 'left') {
  const [saved] = useState(() => readSidebar(side, initial, min, max))
  const [width, setWidth] = useState(saved.width)
  const [resizing, setResizing] = useState(false)
  const [pinned, setPinned] = useState(saved.pinned)
  const [peeked, setPeeked] = useState(false)
  const narrow = useNarrowWindow()
  const docked = pinned && !narrow
  // Hovering belongs to the width it was brought up at: docked or hidden from then on.
  useEffect(() => { setPeeked(false) }, [narrow])
  // Pinned from hidden, it glides in as it glides out; pinned from a peek it is
  // already on screen, so it settles onto the tray at once.
  const [gliding, setGliding] = useState(false)
  // Put away for a while (focus mode): whether it was docked before, which is what stays
  // saved meanwhile, so quitting mid-way still reopens the writer's own layout.
  const [stowed, setStowed] = useState(null)
  const draggingRef = useRef(false)
  // The drag under way: how far the hand is from the edge it holds, and what it is.
  const grabRef = useRef({ offset: 0, band: rubberCoefficient('mouse') })
  // The width as drawn, which a hand that catches it mid-spring takes over from.
  const shownRef = useRef(saved.width)

  /** Hide it: unpinned and not hovering. On a narrow window only the hover goes. */
  const collapse = useCallback(() => {
    setGliding(false)
    if (!narrow) setPinned(false)
    setPeeked(false)
  }, [narrow])

  /** Dock it on the tray, or on a narrow window bring it up hovering, the pin as it was. */
  const pin = useCallback(() => {
    setGliding(false)
    if (!narrow) setPinned(true)
    setPeeked(narrow)
  }, [narrow])

  /** Show it without changing the pin: a hidden sidebar hovers over the card. */
  const open = useCallback(() => {
    setPeeked(true)
  }, [])

  /** Put it away until `unstow`, keeping whether it was docked. */
  const stow = useCallback(() => {
    setStowed((current) => current ?? pinned)
    setGliding(false)
    setPinned(false)
    setPeeked(false)
  }, [pinned])

  /** Give it back as it was before `stow`: docked again, gliding in, if it was. */
  const unstow = useCallback(() => {
    if (stowed === null) return
    setStowed(null)
    if (stowed && !pinned) {
      setGliding(true)
      setPeeked(false)
      setPinned(true)
    }
  }, [stowed, pinned])

  /** The card-corner button: docked ↔ hidden; on a narrow window, hovering ↔ hidden. */
  const togglePin = useCallback(() => {
    if (narrow) {
      setPeeked(!peeked)
      return
    }
    setGliding(!pinned && !peeked)
    setPeeked(false)
    setPinned(!pinned)
  }, [narrow, pinned, peeked])

  useEffect(() => {
    if (!resizing) return undefined
    let samples = []
    let hand = null
    // While it moves, the width is written to the sidebar itself: through React it
    // would render the whole editor under the layout on every frame.
    const element = document.querySelector(side === 'left' ? '.left-sidebar' : '.right-sidebar')
    const show = (value) => {
      shownRef.current = value
      if (!element) return
      element.style.width = `${value}px`
      element.style.setProperty('--sidebar-w', `${value}px`)
    }
    // Kept once, when the drag and any spring back are over.
    const keep = (value) => {
      setWidth(value)
      setResizing(false)
    }
    const within = (value) => Math.min(max, Math.max(min, value))
    // Still resizing until the spring back has landed, so the width is kept once.
    const back = new SpringValue(0, {
      spring: SPRINGS.smooth,
      onChange: show,
      onRest: keep,
    })
    const handAt = (e) => (side === 'left' ? e.clientX : window.innerWidth - e.clientX) + grabRef.current.offset
    const onPointerMove = (e) => {
      if (!draggingRef.current) return
      if (back.moving) {
        // Caught mid-spring: held where it is drawn, the hand taking over from there.
        back.stop()
        samples = []
        grabRef.current.offset += rubberUnclamp(shownRef.current, min, max, RESIZE_GIVE, grabRef.current.band) - handAt(e)
      }
      const value = handAt(e)
      if (value <= COLLAPSE_THRESHOLD) {
        draggingRef.current = false
        keep(within(shownRef.current))
        collapse()
        return
      }
      hand = value
      trackSample(samples, { t: e.timeStamp, x: value })
      show(rubberClamp(value, min, max, RESIZE_GIVE, grabRef.current.band))
    }
    const onPointerUp = (e) => {
      if (!draggingRef.current) return
      draggingRef.current = false
      const shown = shownRef.current
      const speed = e.type === 'pointercancel' ? 0 : velocityFrom(samples, undefined, e.timeStamp).x
      // Thrown toward its edge: where it would coast to decides, not where it was let go.
      if (hand !== null && speed < 0 && hand + project(speed, DECELERATION.fast) <= COLLAPSE_THRESHOLD) {
        keep(within(shown))
        collapse()
        return
      }
      const resting = within(shown)
      if (hand === null || resting === shown) {
        keep(shown)
        return
      }
      back.jump(shown)
      // Past the edge it was drawn moving slower than the hand: that is its speed.
      back.set(resting, { velocity: speed * rubberSlope(hand, min, max, RESIZE_GIVE, grabRef.current.band) })
      if (!back.moving) keep(resting)
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
    return () => {
      back.stop()
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
    }
  }, [resizing, min, max, side, collapse])

  // Hovering within 4px of the window edge peeks a hidden sidebar open over the card.
  useEffect(() => {
    if (docked || peeked) return undefined
    const onEdgeHover = (e) => {
      if (draggingRef.current) return
      const nearEdge = side === 'left' ? e.clientX <= 4 : e.clientX >= window.innerWidth - 4
      if (nearEdge) setPeeked(true)
    }
    window.addEventListener('mousemove', onEdgeHover)
    return () => window.removeEventListener('mousemove', onEdgeHover)
  }, [docked, peeked, side])

  // Kept once a drag ends or the pin changes, not on every pixel of a drag.
  useEffect(() => {
    if (resizing) return
    const next = JSON.stringify({ width: Math.round(width || initial), pinned: stowed ?? pinned })
    if (getPreference(sidebarKey(side)) !== next) setPreference(sidebarKey(side), next)
  }, [resizing, pinned, stowed, side, initial, width])

  return {
    /** The panel's width whether docked or hovering; the layout hides it otherwise. */
    width,
    resizing,
    /** The resizer pressed: the drag holds the edge where it was grabbed. */
    start: (event) => {
      if (event && event.button !== undefined && event.button !== 0) return
      event?.preventDefault?.()
      const at = event ? (side === 'left' ? event.clientX : window.innerWidth - event.clientX) : shownRef.current
      grabRef.current = { offset: shownRef.current - at, band: rubberCoefficient(event?.pointerType ?? 'mouse') }
      draggingRef.current = true
      setResizing(true)
    },
    /** Docked on the tray: pinned, on a window wide enough. */
    pinned: docked,
    /** The window is narrower than NARROW_WINDOW: a pinned sidebar hovers instead. */
    narrow,
    /** What its button turns off: docked, or on a narrow window, hovering. */
    held: narrow ? peeked : docked,
    /** Docking from hidden: the layout lets it glide onto the tray. */
    gliding: docked && gliding,
    /** Hovering over the card (hidden, but peeked). */
    peeked: !docked && peeked,
    /** On screen at all: docked or hovering. */
    shown: docked || peeked,
    collapsed: !docked && !peeked,
    pin,
    open,
    togglePin,
    collapse,
    stow,
    unstow,
  }
}
