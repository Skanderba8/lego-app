// Sync logic against a fake server: node --experimental-strip-types src/sync.test.mjs
import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import Dexie from 'dexie'
import { claim, pullAll, pullNew, push } from './syncCore.ts'

const mkdb = name => {
  const db = new Dexie(name)
  db.version(2).stores({ events: 'id, at, [part+color], synced, owner' })
  return db
}

// A tiny PostgREST stand-in: one table, rows scoped to `uid`, a row cap, and switchable faults.
function server() {
  const rows = []
  let seq = 0
  const s = {
    rows, cap: 1000, uid: 'A', failNext: false, loseReply: false, hidden: new Set(),
    insert(r, uid) { if (!rows.some(x => x.id === r.id)) rows.push({ ...r, user_id: uid, seq: ++seq }) },
    client(uid) {
      return { from: () => ({
        upsert: async list => {
          if (s.failNext) { s.failNext = false; return { data: null, error: { message: 'network down' } } }
          if (list.some(r => !r.delta)) return { data: null, error: { message: 'check violation' } }
          list.forEach(r => s.insert(r, uid))
          if (s.loseReply) { s.loseReply = false; throw new Error('reply lost') }
          return { data: null, error: null }
        },
        select: () => ({ gt: (_c, after) => ({ order: () => ({ limit: async n => ({
          data: rows.filter(r => r.user_id === uid && r.seq > after && !s.hidden.has(r.seq)).sort((a, b) => a.seq - b.seq).slice(0, Math.min(n, s.cap))
            .map(({ seq, id, part, color, delta, device, at }) => ({ seq, id, part, color, delta, device, at })),
          error: null,
        }) }) }) }),
      }) }
    },
  }
  return s
}

let n = 0
const ev = (owner, delta = 1, part = '3001', color = 5) => ({ id: `e${++n}`, part, color, delta, device: 'd', at: n, synced: 0, owner })
const qty = async (db, owner) => (await db.events.where('owner').equals(owner).toArray()).reduce((t, e) => t + e.delta, 0)

const srv = server()
const phone = mkdb('phone'), pc = mkdb('pc')
const A = srv.client('A'), B = srv.client('B')

// Push: idempotent, retried after a failure and after a lost reply, zero deltas dropped.
await phone.events.bulkAdd([ev('A', 3), ev('A', -1), ev('A', 0)])
srv.failNext = true
await assert.rejects(push(phone, A, 'A'))
assert.equal(srv.rows.length, 0)
srv.loseReply = true
await assert.rejects(push(phone, A, 'A'))
assert.equal(srv.rows.length, 2)
assert.equal(await push(phone, A, 'A'), 2) // resent, not duplicated
assert.equal(srv.rows.length, 2)
assert.equal(await phone.events.where('synced').equals(0).count(), 0)
assert.equal(await phone.events.count(), 2)

// Full pull on the PC rebuilds it to match, with paging past a low row cap.
for (let i = 0; i < 25; i++) srv.insert(ev('A', 1, '3003'), 'A')
srv.cap = 10
await pc.events.add(ev('A', 1, 'stale')) ; await pc.events.update(`e${n}`, { synced: 1 }) // synced but gone from server
const local = ev('A', 4, '3004'); await pc.events.add(local) // made on PC, not pushed yet
await push(pc, A, 'A')
let r = await pullAll(pc, A, 'A')
assert.equal(r.total, 28)
assert.equal(await pc.events.count(), 28)
assert.equal(await qty(pc, 'A'), 2 + 25 + 4)

// Incremental pull, and a late commit (lower seq shown after a higher one) is caught by the next full pull.
srv.insert(ev('A', 1, 'late'), 'A'); const lateSeq = srv.rows.at(-1).seq
srv.hidden.add(lateSeq)
srv.insert(ev('A', 1, 'x'), 'A')
const cur = await pullNew(phone, A, 'A', 0)
srv.hidden.clear()
assert.equal(await pullNew(phone, A, 'A', cur), cur) // incremental misses it
const hasLate = async () => (await phone.events.filter(e => e.part === 'late').count()) > 0
assert.equal(await hasLate(), false)
r = await pullAll(phone, A, 'A')
assert.equal(await hasLate(), true)
assert.equal(await qty(phone, 'A'), 2 + 25 + 4 + 2)
assert.deepEqual(await qty(pc, 'A') + 2, await qty(phone, 'A'))

// Accounts stay apart: B sees nothing of A; signed-out changes join the next account.
await phone.events.add(ev('', 7, '3005'))
await claim(phone, 'B')
await push(phone, B, 'B')
await pullAll(phone, B, 'B')
assert.equal(await qty(phone, 'B'), 7)
assert.equal(srv.rows.filter(x => x.user_id === 'B').length, 1)
assert.equal(await qty(phone, 'A'), 33) // A's copy untouched
await pullAll(pc, B, 'B')
assert.equal(await qty(pc, 'B'), 7)
console.log('sync ok')
