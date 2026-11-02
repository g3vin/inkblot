/**
 * promise.js — where "Free and open source" leads: PROMISE.md in the public repository.
 */
export const PROMISE_URL = 'https://github.com/g3vin/inkblot/blob/main/PROMISE.md'

export const openPromise = () => import('@tauri-apps/plugin-opener')
  .then(({ openUrl }) => openUrl(PROMISE_URL))
  .catch(() => window.open(PROMISE_URL, '_blank'))
