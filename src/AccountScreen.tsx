import { useLiveQuery } from 'dexie-react-hooks'
import { useState, useSyncExternalStore } from 'react'
import type { Catalog } from './catalog'
import { db, type Line } from './db'
import { download, rebrickableCsv, richCsv } from './export'
import { setLite, useLite, weakDevice, type Lite } from './prefs'
import { clearDevice, getStatus, signIn, signOut, signUp, subscribe, sync } from './sync'

export function useSyncInfo() {
  const s = useSyncExternalStore(subscribe, getStatus)
  const pending = useLiveQuery(() => db.events.where('synced').equals(0).count(), [], 0)
  const time = s.lastSync ? new Date(s.lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''
  const text = !s.session
    ? 'Not signed in, saved on this device'
    : s.error
      ? `Sync error: ${s.error}`
      : s.syncing
        ? 'Syncing…'
        : pending
          ? `${pending} change${pending === 1 ? '' : 's'} waiting to sync`
          : time
            ? `Synced at ${time}`
            : 'Waiting to sync'
  const state = !s.session ? 'off' : s.error ? 'err' : pending || s.syncing ? 'busy' : 'ok'
  return { s, text, state }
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
  const { s, text } = useSyncInfo()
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
        <div className="kvrow"><span>Status</span><b>{online ? text : 'Offline, changes are kept and sync later'}</b></div>
        {s.session ? (
          <div className="pair inset">
            <button className="secondary" onClick={() => sync()}>Sync now</button>
            <button className="secondary" onClick={() => signOut()}>Sign out</button>
          </div>
        ) : (
          <SignIn />
        )}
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
            if (confirm('Delete all parts stored on this device? Parts already synced stay in your account and download again.')) void clearDevice()
          }}
        >
          Clear data on this device
        </button>
      </div>
    </section>
  )
}
