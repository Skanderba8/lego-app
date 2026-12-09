// Keeps this device and the account's server log in step. No live link is needed:
// it syncs on open, when the app comes back to the screen, after each change, every minute,
// and on "Sync now". Open, sign-in and "Sync now" do a full sync that rebuilds this device from the server.
import { createClient, type Session } from '@supabase/supabase-js'
import { db, onLog, setOwner } from './db'
import { claim, pullAll, pullNew, push, type Client } from './syncCore'

export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY)
const client = supabase as unknown as Client

export type SyncStatus = { session: Session | null; syncing: boolean; lastSync?: number; total?: number; error?: string }
let status: SyncStatus = { session: null, syncing: false }
const listeners = new Set<() => void>()
const set = (patch: Partial<SyncStatus>) => {
  status = { ...status, ...patch }
  listeners.forEach(l => l())
}
export const getStatus = () => status
export const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l))

type Meta = { cursor: number; lastSync?: number; lastFull?: number; total?: number }
const metaKey = (uid: string) => `sync-${uid}`
function meta(uid: string): Meta {
  try {
    return JSON.parse(localStorage.getItem(metaKey(uid)) ?? '') as Meta
  } catch {
    return { cursor: 0 }
  }
}
const saveMeta = (uid: string, m: Meta) => localStorage.setItem(metaKey(uid), JSON.stringify(m))

// One sync at a time; calls made meanwhile share a single follow-up run (full if any asked for full).
let chain: Promise<void> = Promise.resolve()
let queued: Promise<void> | undefined
let wantFull = false

export function sync(full = false): Promise<void> {
  if (!status.session) return Promise.resolve()
  wantFull ||= full
  if (queued) return queued
  const next = chain.then(() => {
    queued = undefined
    const f = wantFull
    wantFull = false
    return run(f)
  })
  queued = next
  chain = next
  return next
}

let retry: ReturnType<typeof setTimeout> | undefined
let failures = 0

async function run(full: boolean) {
  const uid = status.session?.user.id
  if (!uid) return
  clearTimeout(retry)
  set({ syncing: true })
  try {
    if (!navigator.onLine) throw new Error('Offline')
    const m = meta(uid)
    await push(db, client, uid)
    if (full || !m.lastFull) {
      const { cursor, total } = await pullAll(db, client, uid)
      Object.assign(m, { cursor, total, lastFull: Date.now() })
    } else {
      m.cursor = await pullNew(db, client, uid, m.cursor)
    }
    m.lastSync = Date.now()
    if (status.session?.user.id !== uid) return set({ syncing: false }) // signed out or switched meanwhile
    saveMeta(uid, m)
    failures = 0
    set({ syncing: false, lastSync: m.lastSync, total: m.total, error: undefined })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)
    set({ syncing: false, error: msg })
    // Back off: 10 s, 20 s, 40 s ... up to 5 min. Coming online or back to the app retries sooner.
    retry = setTimeout(() => void sync(full), Math.min(300_000, 10_000 * 2 ** failures++))
  }
}

let channel: ReturnType<typeof supabase.channel> | undefined

async function onSession(session: Session | null) {
  const uid = session?.user.id ?? ''
  const changed = uid !== status.session?.user.id
  set({ session })
  if (!changed) return
  clearTimeout(retry)
  failures = 0
  void channel?.unsubscribe()
  channel = undefined
  const m = uid ? meta(uid) : undefined
  set({ lastSync: m?.lastSync, total: m?.total, error: undefined })
  if (uid) await claim(db, uid)
  setOwner(uid)
  if (!session) return
  // Optional live nudge from other devices; sync works without it.
  channel = supabase
    .channel('events')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'events', filter: `user_id=eq.${uid}` }, () => void sync())
    .subscribe()
  void sync(true)
}

let hiddenAt = 0
export function startSync() {
  // Supabase warns against calling it from inside this callback (it can lock up), so step out first.
  supabase.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => void onSession(session), 0)
  })
  addEventListener('online', () => void sync())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now()
    // Back after a while (say, picking the phone up later): full sync. Quick switch: just catch up.
    else void sync(Date.now() - hiddenAt > 5 * 60_000)
  })
  setInterval(() => document.visibilityState === 'visible' && void sync(), 60_000)
  let timer: ReturnType<typeof setTimeout>
  onLog(() => {
    clearTimeout(timer)
    timer = setTimeout(() => void sync(), 800)
  })
}

export const signIn = (email: string, password: string) => supabase.auth.signInWithPassword({ email, password })
export const signUp = (email: string, password: string) =>
  supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } })
export const signOut = () => supabase.auth.signOut()

// Wipes this device's copy of the signed-in account (or the signed-out list). Unsynced changes are lost.
export async function clearDevice() {
  const uid = status.session?.user.id ?? ''
  await db.events.where('owner').equals(uid).delete()
  if (uid) localStorage.removeItem(metaKey(uid))
  Object.keys(localStorage).filter(k => k.startsWith('sync-cursor-')).forEach(k => localStorage.removeItem(k))
}
