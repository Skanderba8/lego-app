// Pushes this device's unsynced events and pulls everyone else's (same account) since the last cursor.
import { createClient, type Session } from '@supabase/supabase-js'
import { db, onLog, type LogEvent } from './db'

export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY)

export type SyncStatus = { session: Session | null; syncing: boolean; lastSync?: number; error?: string }
let status: SyncStatus = { session: null, syncing: false }
const listeners = new Set<() => void>()
const set = (patch: Partial<SyncStatus>) => {
  status = { ...status, ...patch }
  listeners.forEach(l => l())
}
export const getStatus = () => status
export const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l))

const cursorKey = (uid: string) => `sync-cursor-${uid}`
let running: Promise<void> | undefined
let again = false

export function sync(): Promise<void> {
  if (!status.session || !navigator.onLine) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  running = run().finally(() => {
    running = undefined
    if (again) {
      again = false
      void sync()
    }
  })
  return running
}

async function run() {
  const uid = status.session!.user.id
  set({ syncing: true })
  try {
    const pending = await db.events.where('synced').equals(0).toArray()
    for (let i = 0; i < pending.length; i += 500) {
      const batch = pending.slice(i, i + 500)
      const rows = batch.map(({ id, part, color, delta, device, at }) => ({ id, part, color, delta, device, at }))
      const { error } = await supabase.from('events').upsert(rows, { onConflict: 'id', ignoreDuplicates: true })
      if (error) throw error
      await db.events.bulkUpdate(batch.map(e => ({ key: e.id, changes: { synced: 1 as const } })))
    }

    let cursor = Number(localStorage.getItem(cursorKey(uid)) ?? 0)
    for (;;) {
      const { data, error } = await supabase
        .from('events')
        .select('seq, id, part, color, delta, device, at')
        .gt('seq', cursor)
        .order('seq')
        .limit(1000)
      if (error) throw error
      if (!data.length) break
      await db.events.bulkPut(data.map(({ seq: _seq, ...e }) => ({ ...e, synced: 1 }) as LogEvent))
      cursor = data.at(-1)!.seq
      localStorage.setItem(cursorKey(uid), String(cursor))
    }
    set({ syncing: false, lastSync: Date.now(), error: undefined })
  } catch (e) {
    set({ syncing: false, error: e instanceof Error ? e.message : String((e as { message?: string }).message ?? e) })
  }
}

let channel: ReturnType<typeof supabase.channel> | undefined

function onSession(session: Session | null) {
  set({ session })
  void channel?.unsubscribe()
  channel = undefined
  if (!session) return
  channel = supabase
    .channel('events')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'events', filter: `user_id=eq.${session.user.id}` }, () => void sync())
    .subscribe()
  void sync()
}

export function startSync() {
  supabase.auth.getSession().then(({ data }) => onSession(data.session))
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') onSession(session)
    else set({ session })
  })
  addEventListener('online', () => void sync())
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void sync())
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

// Wipes this device's copy (events + pull cursor). Run after clearing the server, or it re-downloads.
export async function clearDevice() {
  await db.events.clear()
  Object.keys(localStorage).filter(k => k.startsWith('sync-cursor-')).forEach(k => localStorage.removeItem(k))
}
