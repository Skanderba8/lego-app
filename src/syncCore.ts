// The sync steps, kept free of app globals so they can be tested with a fake server.
// Push: send this account's unsynced events. Ids are made on the device and the insert
// ignores ids already there, so a retry after a dropped reply never duplicates.
// Pull: incremental by server seq, or full, which makes this device match the server exactly.
import type Dexie from 'dexie'
import type { EntityTable } from 'dexie'
import type { LogEvent } from './db'

type Db = Dexie & { events: EntityTable<LogEvent, 'id'> }
type Row = { seq: number; id: string; part: string; color: number; delta: number; device: string; at: number }
type Res<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>
// The slice of the Supabase client used here.
export type Client = {
  from(t: 'events'): {
    upsert(rows: object[], o: { onConflict: string; ignoreDuplicates: boolean }): Res<unknown>
    select(cols: string): { gt(c: 'seq', v: number): { order(c: 'seq'): { limit(n: number): Res<Row[]> } } }
  }
}

// Pages until an empty page, so a server row cap lower than this can't cut a pull short.
const PAGE = 1000

export async function push(db: Db, client: Client, uid: string) {
  const pending = await db.events.where('owner').equals(uid).filter(e => e.synced === 0).toArray()
  // A zero or broken event would be refused by the server and block everything after it.
  const bad = pending.filter(e => !e.delta || !Number.isInteger(e.delta) || !e.part)
  if (bad.length) await db.events.bulkDelete(bad.map(e => e.id))
  const good = pending.filter(e => !bad.includes(e)).sort((a, b) => a.at - b.at)
  for (let i = 0; i < good.length; i += 500) {
    const batch = good.slice(i, i + 500)
    const rows = batch.map(({ id, part, color, delta, device, at }) => ({ id, part, color, delta, device, at }))
    const { error } = await client.from('events').upsert(rows, { onConflict: 'id', ignoreDuplicates: true })
    if (error) throw new Error(error.message)
    await db.events.bulkUpdate(batch.map(e => ({ key: e.id, changes: { synced: 1 as const } })))
  }
  return good.length
}

async function page(client: Client, after: number) {
  const { data, error } = await client.from('events').select('seq, id, part, color, delta, device, at').gt('seq', after).order('seq').limit(PAGE)
  if (error) throw new Error(error.message)
  return data ?? []
}

const local = (uid: string) => ({ seq: _seq, ...e }: Row): LogEvent => ({ ...e, synced: 1, owner: uid })

// Returns the new cursor.
export async function pullNew(db: Db, client: Client, uid: string, cursor: number) {
  for (;;) {
    const rows = await page(client, cursor)
    if (!rows.length) return cursor
    await db.events.bulkPut(rows.map(local(uid)))
    cursor = rows.at(-1)!.seq
  }
}

// Downloads every event of the account, then replaces this device's synced copy with it.
// Unsynced local events are kept (push runs first, so these are only ones made meanwhile).
export async function pullAll(db: Db, client: Client, uid: string) {
  const all: Row[] = []
  for (let cursor = 0; ; ) {
    const rows = await page(client, cursor)
    if (!rows.length) break
    all.push(...rows)
    cursor = rows.at(-1)!.seq
  }
  const ids = new Set(all.map(r => r.id))
  await db.transaction('rw', db.events, async () => {
    const stale = await db.events.where('owner').equals(uid).filter(e => e.synced === 1 && !ids.has(e.id)).primaryKeys()
    if (stale.length) await db.events.bulkDelete(stale)
    await db.events.bulkPut(all.map(local(uid)))
  })
  return { cursor: all.at(-1)?.seq ?? 0, total: all.length }
}

// Events logged while signed out join the account that signs in; anything else unowned is a
// leftover copy and is dropped (a full pull brings back whatever belongs to this account).
export async function claim(db: Db, uid: string) {
  await db.transaction('rw', db.events, async () => {
    const loose = await db.events.where('owner').equals('').toArray()
    const mine = loose.filter(e => e.synced === 0).map(e => ({ key: e.id, changes: { owner: uid } }))
    if (mine.length) await db.events.bulkUpdate(mine)
    const stale = loose.filter(e => e.synced === 1).map(e => e.id)
    if (stale.length) await db.events.bulkDelete(stale)
  })
}
