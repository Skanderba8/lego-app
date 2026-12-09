import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Catalog } from './catalog'
import { db, useOwner, type Line } from './db'
import { go } from './route'
import { Icon } from './ui'
import { download, rebrickableCsv, richCsv } from './export'
import { setLite, useLite, weakDevice, type Lite } from './prefs'
import { clearDevice, getStatus, signIn, signOut, signUp, subscribe, sync } from './sync'

const ago = (t: number, now: number) => {
  const m = Math.round((now - t) / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  if (m < 24 * 60) return `${Math.round(m / 60)} h ago`
  return new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export function useSyncInfo(online: boolean) {
  const s = useSyncExternalStore(subscribe, getStatus)
  const owner = useOwner()
  const pending = useLiveQuery(() => db.events.where('owner').equals(owner).filter(e => e.synced === 0).count(), [owner], 0)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  const waiting = `${pending} change${pending === 1 ? '' : 's'} waiting`
  const last = s.lastSync ? `Synced ${ago(s.lastSync, Math.max(now, s.lastSync))}` : 'Not synced yet'
  const text = !s.session
    ? 'Not signed in, saved on this device'
    : !online
      ? pending ? `Offline, ${waiting}` : 'Offline'
      : s.syncing
        ? 'Syncing…'
        : s.error
          ? 'Sync failed, retrying'
          : pending
            ? waiting
            : last
  const state = !s.session ? 'off' : s.error && online ? 'err' : pending || s.syncing ? 'busy' : 'ok'
  return { s, text, state, pending, last }
}

// Tap to sync everything now. Shows the same state as the Account screen.
export function SyncButton({ online, label }: { online: boolean; label?: boolean }) {
  const { s, text, state } = useSyncInfo(online)
  return (
    <button
      className={`sync ${state}${s.syncing ? ' spin' : ''}`}
      title={s.session ? `${text}. Tap to sync now.` : text}
      aria-label={s.session ? `${text}. Sync now` : text}
      onClick={() => (s.session ? void sync(true) : go('#account'))}
    >
      <Icon name="sync" size={15} />
      {label && <span>{text}</span>}
    </button>
  )
}

function SignIn() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const submit = async (create: boolean) => {
    setBusy(true)
    setMsg('')
    const { data, error } = create ? await signUp(email.trim(), password) : await signIn(email.trim(), password)
    setBusy(false)
    if (error) setMsg(error.message)
    else if (create && !data.session) setMsg('Account created. Confirm it from the email we sent, then sign in.')
  }

  return (
    <form className="signin" onSubmit={e => { e.preventDefault(); submit(false) }}>
      <p className="hint">Sign in to sync your parts between phone and PC.</p>
      <input className="input" type="email" required placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
      <input className="input" type="password" required minLength={6} placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" />
      <div className="pair">
        <button className="primary" disabled={busy}>Sign in</button>
        <button type="button" className="secondary" disabled={busy || !email || password.length < 6} onClick={() => submit(true)}>Create account</button>
      </div>
      {msg && <p className="error">{msg}</p>}
    </form>
  )
}

const LITE: [Lite, string][] = [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']]

export function AccountScreen({ online, catalog, owned }: { online: boolean; catalog?: Catalog; owned: Line[] }) {
  const { s, text, pending, last } = useSyncInfo(online)
  const owner = useOwner()
  const logged = useLiveQuery(() => db.events.where('owner').equals(owner).count(), [owner], 0)
  const lite = useLite()
  const [exporting, setExporting] = useState(false)
  const day = new Date().toISOString().slice(0, 10)
  const exportRich = async () => {
    setExporting(true)
    try { download(`bucket-parts-${day}.csv`, await richCsv(owned, catalog)) } finally { setExporting(false) }
  }

  return (
    <section className="screen" aria-labelledby="acc-title">
      <header className="head"><h1 id="acc-title">Account</h1></header>

      <h3 className="label pad">Sync</h3>
      <div className="card group">
        <div className="kvrow"><span>Account</span><b>{s.session?.user.email ?? 'Not signed in'}</b></div>
        <div className="kvrow"><span>Status</span><b>{text}</b></div>
        {s.session && (
          <>
            <div className="kvrow"><span>Last sync</span><b>{last}</b></div>
            <div className="kvrow"><span>Waiting to upload</span><b>{pending ? `${pending} change${pending === 1 ? '' : 's'}` : 'Nothing'}</b></div>
            <div className="kvrow"><span>Logged changes<small>Every add, remove and undo, from all your devices.</small></span><b>{logged.toLocaleString()}</b></div>
            {s.error && online && <p className="error inset">{s.error}</p>}
            <p className="hint inset">Sync now uploads this device's changes, then downloads everything in your account so this device matches it exactly. It also runs on its own when you open the app.</p>
            <div className="pair inset">
              <button className="primary" disabled={s.syncing || !online} onClick={() => void sync(true)}>{s.syncing ? 'Syncing…' : 'Sync now'}</button>
              <button
                className="secondary"
                onClick={() => {
                  if (!pending || confirm(`${pending} change${pending === 1 ? ' is' : 's are'} not uploaded yet. They stay on this device and upload when you sign in again. Sign out?`)) void signOut()
                }}
              >
                Sign out
              </button>
            </div>
          </>
        )}
        {!s.session && <SignIn />}
      </div>

      <h3 className="label pad">Display</h3>
      <div className="card group">
        <div className="kvrow">
          <span>Lite mode<small>Solid surfaces and fewer animations, for older phones.{lite === 'auto' && ` Auto is ${weakDevice ? 'on' : 'off'} here.`}</small></span>
          <div className="seg" role="radiogroup" aria-label="Lite mode">
            {LITE.map(([v, l]) => <button key={v} role="radio" aria-checked={lite === v} onClick={() => setLite(v)}>{l}</button>)}
          </div>
        </div>
      </div>

      <h3 className="label pad">Export</h3>
      <div className="card group">
        <button className="kvrow act" disabled={!owned.length || exporting} onClick={exportRich}>
          <span>Full parts list<small>Every part and colour with names, sizes, colour values, element ids and images. For spreadsheets and build ideas.</small></span>
          <b>{exporting ? 'Preparing…' : 'CSV'}</b>
        </button>
        <button className="kvrow act" disabled={!owned.length} onClick={() => download(`bucket-rebrickable-${day}.csv`, rebrickableCsv(owned))}>
          <span>Rebrickable parts list<small>Import it in Rebrickable to see which sets and MOCs you can build.</small></span>
          <b>CSV</b>
        </button>
      </div>

      <h3 className="label pad">This device</h3>
      <div className="card group">
        <div className="kvrow"><span>Catalog</span><b>{catalog ? `${catalog.parts.length.toLocaleString()} parts, ${catalog.version}` : 'Loading'}</b></div>
        <button
          className="kvrow danger"
          onClick={() => {
            if (confirm(`Delete all parts stored on this device? Parts already synced stay in your account and download again.${pending ? ` ${pending} change${pending === 1 ? '' : 's'} not uploaded yet will be lost.` : ''}`)) void clearDevice()
          }}
        >
          Clear data on this device
        </button>
      </div>
    </section>
  )
}
