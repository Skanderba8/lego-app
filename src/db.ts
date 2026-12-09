// Every change is an append-only log event. Counts are sums of deltas, so edits from
// several devices add up instead of overwriting each other (sync comes in slice 4).
import Dexie, { type EntityTable } from 'dexie'

export type LogEvent = {
  id: string
  part: string
  color: number
  delta: number
  device: string
  at: number
  synced: 0 | 1
}

export const db = new Dexie('bucket') as Dexie & { events: EntityTable<LogEvent, 'id'> }
db.version(1).stores({ events: 'id, at, [part+color], synced' })

function deviceId() {
  let id = localStorage.getItem('device-id')
  if (!id) localStorage.setItem('device-id', (id = crypto.randomUUID()))
  return id
}

let afterLog = () => {}
export const onLog = (fn: () => void) => (afterLog = fn)

export async function logPiece(part: string, color: number, delta: number) {
  const ev: LogEvent = { id: crypto.randomUUID(), part, color, delta, device: deviceId(), at: Date.now(), synced: 0 }
  await db.events.add(ev)
  afterLog()
  return ev
}

// Undo appends the opposite delta rather than deleting, so it stays correct once synced.
export const undo = (ev: LogEvent) => logPiece(ev.part, ev.color, -ev.delta)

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
