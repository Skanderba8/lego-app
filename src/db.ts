// Every change is an append-only log event. Counts are sums of deltas, so edits from
// several devices add up instead of overwriting each other.
import Dexie, { type EntityTable } from 'dexie'
import { useSyncExternalStore } from 'react'

export type LogEvent = {
  id: string
  part: string
  color: number
  delta: number
  device: string
  at: number
  synced: 0 | 1
  owner: string // account id, '' when logged while signed out (claimed by the next sign-in)
}

export const db = new Dexie('bucket') as Dexie & { events: EntityTable<LogEvent, 'id'> }
db.version(1).stores({ events: 'id, at, [part+color], synced' })
db.version(2)
  .stores({ events: 'id, at, [part+color], synced, owner' })
  .upgrade(tx => {
    // Before accounts were kept apart, a device only had one cursor per account it synced with.
    const uids = Object.keys(localStorage).filter(k => k.startsWith('sync-cursor-')).map(k => k.slice(12))
    const uid = uids.length === 1 ? uids[0] : ''
    return tx.table('events').toCollection().modify((e: LogEvent) => { e.owner = uid })
  })

function deviceId() {
  let id = localStorage.getItem('device-id')
  if (!id) localStorage.setItem('device-id', (id = crypto.randomUUID()))
  return id
}

// Whose parts this device shows and logs to. Remembered so the list doesn't flash empty on open.
let owner = globalThis.localStorage?.getItem('owner') ?? ''
const ownerListeners = new Set<() => void>()
export const getOwner = () => owner
export function setOwner(uid: string) {
  if (uid === owner) return
  owner = uid
  localStorage.setItem('owner', uid)
  ownerListeners.forEach(l => l())
}
export const useOwner = () => useSyncExternalStore(l => (ownerListeners.add(l), () => ownerListeners.delete(l)), getOwner)

let afterLog = () => {}
export const onLog = (fn: () => void) => (afterLog = fn)

export async function logPiece(part: string, color: number, delta: number) {
  if (!part || !Number.isInteger(color) || !Number.isInteger(delta) || delta === 0) return undefined
  const ev: LogEvent = { id: crypto.randomUUID(), part, color, delta, device: deviceId(), at: Date.now(), synced: 0, owner }
  await db.events.add(ev)
  afterLog()
  return ev
}

// Undo appends the opposite delta rather than deleting, so it stays correct once synced.
export const undo = (ev?: LogEvent) => (ev ? logPiece(ev.part, ev.color, -ev.delta) : undefined)

export type Line = { part: string; color: number; qty: number; last: number }

export function summarize(events: LogEvent[]) {
  const lines = new Map<string, Line>()
  for (const e of events) {
    const k = `${e.part}|${e.color}`
    const l = lines.get(k) ?? { part: e.part, color: e.color, qty: 0, last: 0 }
    l.qty += e.delta
    l.last = Math.max(l.last, e.at)
    lines.set(k, l)
  }
  const owned = [...lines.values()].filter(l => l.qty > 0).sort((a, b) => b.last - a.last)
  const recent: string[] = []
  for (const e of [...events].sort((a, b) => b.at - a.at)) {
    if (e.delta > 0 && !recent.includes(e.part)) recent.push(e.part)
    if (recent.length === 12) break
  }
  return {
    owned,
    recent,
    pieces: owned.reduce((n, l) => n + l.qty, 0),
    uniqueParts: new Set(owned.map(l => l.part)).size,
  }
}
