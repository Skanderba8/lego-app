// Tiny hash router: #parts, #account, #add, #add/3001, #part/3001.
// Base views (parts, account) sit behind the sheets (add, part).
import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'

export type View = 'parts' | 'account'
export type Route = { view: View; sheet?: 'add' | 'part'; part?: string; remove?: boolean }

let base: View = 'parts'
let inApp = 0 // sheets opened from inside the app close with history.back()

function parse(): Route {
  const [a, b] = location.hash.slice(1).split('/')
  const part = b ? decodeURIComponent(b) : undefined
  if (a === 'account') base = 'account'
  else if (a === 'parts' || !a) base = 'parts'
  if (a === 'add') return { view: base, sheet: 'add', part }
  if (a === 'remove' && part) return { view: base, sheet: 'add', part, remove: true }
  if (a === 'part' && part) return { view: base, sheet: 'part', part }
  return { view: base }
}

let route = parse()
const listeners = new Set<() => void>()
const reduce = matchMedia('(prefers-reduced-motion: reduce)')

function update() {
  const prev = route
  const apply = () => {
    route = parse()
    listeners.forEach(l => l())
  }
  const vt = (document as Document & { startViewTransition?: (f: () => void) => unknown }).startViewTransition
  const next = parse()
  // Cross-fade only when the main view changes; sheets have their own slide, and both at once feels sluggish.
  if (vt && next.view !== prev.view && !prev.sheet && !next.sheet && !reduce.matches && !document.documentElement.dataset.lite) vt.call(document, () => flushSync(apply))
  else apply()
}
addEventListener('hashchange', update)

export const useRoute = () =>
  useSyncExternalStore(l => (listeners.add(l), () => listeners.delete(l)), () => route)

export function go(hash: string) {
  if (location.hash === hash) return
  if (/^#(add|remove|part)/.test(hash) && !route.sheet) inApp++
  location.hash = hash
}

export function closeSheet() {
  if (!route.sheet) return
  if (inApp > 0) {
    inApp--
    history.back()
  } else {
    history.replaceState(null, '', `#${base}`)
    update()
  }
}
