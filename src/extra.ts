// catalog-extra.json: per part+colour element ids and photos, plus part relationships.
// Loaded once in the background (it is precached), so part pictures can show the colour you own.
import { useSyncExternalStore } from 'react'

export type Extra = {
  pc: Record<string, string | [string, string]>
  base: Record<string, string>
  similar: Record<string, string[]>
  material: Record<string, string>
}

const CDN = 'https://cdn.rebrickable.com/media/'
let extra: Extra | undefined
let loading: Promise<Extra | undefined> | undefined
const listeners = new Set<() => void>()

export function loadExtra(): Promise<Extra | undefined> {
  loading ??= fetch('/catalog-extra.json')
    .then(r => (r.ok ? r.json() : undefined))
    .catch(() => undefined)
    .then(x => {
      extra = x
      if (!x) loading = undefined
      listeners.forEach(l => l())
      return x
    })
  return loading
}

export const useExtra = () => useSyncExternalStore(l => (listeners.add(l), () => listeners.delete(l)), () => extra)

// [elementId, photo url] for one part in one colour; url '' when no photo of that colour is known.
export function colorInfo(x: Extra | undefined, part: string, color: number): [string, string] {
  const pc = x?.pc[`${part}|${color}`]
  const [el, img] = typeof pc === 'string' ? [pc, ''] : (pc ?? ['', '-'])
  const url = img === '' ? `${CDN}parts/elements/${el}.jpg` : img === 'L' ? `${CDN}parts/ldraw/${color}/${part}.png` : img !== '-' ? CDN + img : ''
  return [el, url]
}
