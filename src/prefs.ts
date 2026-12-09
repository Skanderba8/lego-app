// Lite mode: solid surfaces instead of glass, no view transitions. Auto turns it on for weak devices.
import { useSyncExternalStore } from 'react'

export type Lite = 'auto' | 'on' | 'off'

const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
export const weakDevice =
  (nav.deviceMemory !== undefined && nav.deviceMemory < 4) || nav.hardwareConcurrency < 4 || !!nav.connection?.saveData

let lite = (localStorage.getItem('lite') as Lite) || 'auto'
const listeners = new Set<() => void>()

function apply() {
  const on = lite === 'on' || (lite === 'auto' && weakDevice)
  if (on) document.documentElement.dataset.lite = '1'
  else delete document.documentElement.dataset.lite
}
apply()

export function setLite(v: Lite) {
  lite = v
  localStorage.setItem('lite', v)
  apply()
  listeners.forEach(l => l())
}

export const useLite = () => useSyncExternalStore(l => (listeners.add(l), () => listeners.delete(l)), () => lite)
