import { useLiveQuery } from 'dexie-react-hooks'
import { useState, useSyncExternalStore } from 'react'
import type { Catalog } from './catalog'
import { db } from './db'
import { clearDevice, getStatus, signIn, signOut, signUp, subscribe, sync } from './sync'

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
      <p className="hint">Sign in to sync your pieces between phone and PC.</p>
      <input type="email" required placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
      <input type="password" required minLength={6} placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" />
      <div className="actions">
        <button className="primary" disabled={busy}>Sign in</button>
        <button type="button" className="secondary" disabled={busy || !email || password.length < 6} onClick={() => submit(true)}>Create account</button>
      </div>
      {msg && <p className="error">{msg}</p>}
    </form>
  )
}

export function SettingsScreen({ online, catalog }: { online: boolean; catalog?: Catalog }) {
  const s = useSyncExternalStore(subscribe, getStatus)
  const pending = useLiveQuery(() => db.events.where('synced').equals(0).count(), [], 0)
  const syncText = !s.session
    ? 'Not signed in'
    : s.error
      ? `Error: ${s.error}`
      : s.syncing
        ? 'Syncing…'
        : pending
          ? `${pending} change${pending === 1 ? '' : 's'} waiting`
          : s.lastSync
            ? `Up to date (${new Date(s.lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
            : 'Waiting'

  return (
    <section className="panel" aria-labelledby="set-title">
      <h1 id="set-title">Settings</h1>
      <dl className="rows">
        <div><dt>Connection</dt><dd>{online ? 'Online' : 'Offline'}</dd></div>
        <div><dt>Account</dt><dd>{s.session?.user.email ?? 'Not signed in'}</dd></div>
        <div><dt>Sync</dt><dd>{syncText}</dd></div>
        <div><dt>Catalog</dt><dd>{catalog ? `${catalog.parts.length.toLocaleString()} parts, ${catalog.version}` : 'Not loaded'}</dd></div>
      </dl>
      {s.session ? (
        <div className="actions">
          <button className="secondary" onClick={() => sync()}>Sync now</button>
          <button className="secondary" onClick={() => signOut()}>Sign out</button>
        </div>
      ) : (
        <SignIn />
      )}
      <button
        className="link danger"
        onClick={() => {
          if (confirm('Delete all pieces stored on this device? Pieces already synced stay in your account and download again.')) void clearDevice()
        }}
      >
        Clear data on this device
      </button>
    </section>
  )
}
