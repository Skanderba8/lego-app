import { useLiveQuery } from 'dexie-react-hooks'
import { useState, useSyncExternalStore } from 'react'
import type { Catalog } from './catalog'
import { db } from './db'
import { getStatus, sendCode, signOut, subscribe, sync, verifyCode } from './sync'

function SignIn() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const run = async (fn: () => Promise<{ error: { message: string } | null }>, ok?: () => void) => {
    setBusy(true)
    setMsg('')
    const { error } = await fn()
    setBusy(false)
    if (error) setMsg(error.message)
    else ok?.()
  }

  return (
    <form
      className="signin"
      onSubmit={e => {
        e.preventDefault()
        if (!sent) run(() => sendCode(email.trim()), () => setSent(true))
        else run(() => verifyCode(email.trim(), code.trim()))
      }}
    >
      <p className="hint">Sign in to sync your pieces between phone and PC.</p>
      <input type="email" required placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} disabled={sent} autoComplete="email" />
      {sent && (
        <>
          <p className="hint">Check your email. Tap the link, or type the 6-digit code here (best for the installed app).</p>
          <input inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} maxLength={10} />
        </>
      )}
      <button className="primary" disabled={busy}>{sent ? 'Sign in' : 'Email me a sign-in code'}</button>
      {sent && <button type="button" className="link" onClick={() => { setSent(false); setCode('') }}>Use a different email</button>}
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
    </section>
  )
}
