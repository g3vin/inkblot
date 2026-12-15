/**
 * Insert ▸ Citation… and Add Reference…: open the References panel's field, in cite
 * mode or not. The panel may not be mounted yet (a narrow window's sidebar comes up
 * hovering first), so the request is held until the panel takes it, briefly: a panel
 * opened by hand much later must not grab the focus.
 */
export const CITE_SOURCE_EVENT = 'inkblot:cite-source'

const HOLD_MS = 2000
let pending = null

export function requestCiteSource(cite) {
  pending = { cite, at: Date.now() }
  window.dispatchEvent(new CustomEvent(CITE_SOURCE_EVENT, { detail: { cite } }))
}

/** The request the panel has not taken yet, if it is recent; taking it clears it. */
export function takeCiteRequest() {
  const request = pending
  pending = null
  return request && Date.now() - request.at <= HOLD_MS ? request : null
}
