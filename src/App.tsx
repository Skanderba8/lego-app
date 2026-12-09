import { useEffect, useState } from 'react'

type Tab = 'log' | 'inventory' | 'settings'

const TABS: { id: Tab; label: string }[] = [
  { id: 'log', label: 'Log' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'settings', label: 'Settings' },
]

function useMedia(query: string) {
  const [match, setMatch] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const m = matchMedia(query)
    const on = () => setMatch(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [query])
  return match
}

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(navigator.onLine)
    addEventListener('online', on)
    addEventListener('offline', on)
    return () => {
      removeEventListener('online', on)
      removeEventListener('offline', on)
    }
  }, [])
  return online
}

function LogScreen() {
  return (
    <section className="panel" aria-labelledby="log-title">
      <h1 id="log-title">Log a piece</h1>
      <label className="search">
        <span className="sr-only">Search parts</span>
        <input type="search" placeholder="Search: 2x4 brick, 3001, slope…" disabled />
      </label>
      <p className="hint">Part search arrives with the catalog in the next step.</p>
    </section>
  )
}

function InventoryScreen() {
  return (
    <section className="panel" aria-labelledby="inv-title">
      <h1 id="inv-title">Inventory</h1>
      <div className="stats">
        <div><strong>0</strong><span>pieces</span></div>
        <div><strong>0</strong><span>unique parts</span></div>
      </div>
      <p className="empty">Nothing logged yet. Pieces you save will show up here.</p>
    </section>
  )
}

function SettingsScreen({ online }: { online: boolean }) {
  return (
    <section className="panel" aria-labelledby="set-title">
      <h1 id="set-title">Settings</h1>
      <dl className="rows">
        <div><dt>Connection</dt><dd>{online ? 'Online' : 'Offline'}</dd></div>
        <div><dt>Account</dt><dd>Not signed in</dd></div>
        <div><dt>Catalog</dt><dd>Not downloaded</dd></div>
      </dl>
    </section>
  )
}

export default function App() {
  const [tab, setTab] = useState<Tab>('log')
  const wide = useMedia('(min-width: 960px)')
  const online = useOnline()

  const main =
    tab === 'settings' ? (
      <SettingsScreen online={online} />
    ) : wide ? (
      <div className="split">
        <LogScreen />
        <InventoryScreen />
      </div>
    ) : tab === 'log' ? (
      <LogScreen />
    ) : (
      <InventoryScreen />
    )

  return (
    <div className="app">
      <header className="top">
        <span className="brand">Bucket</span>
        <span className={online ? 'dot on' : 'dot'} title={online ? 'Online' : 'Offline'} />
      </header>
      <main>{main}</main>
      <nav className="tabs" aria-label="Main">
        {TABS.filter(t => !(wide && t.id === 'inventory')).map(t => (
          <button
            key={t.id}
            aria-current={tab === t.id || (wide && t.id === 'log' && tab === 'inventory') ? 'page' : undefined}
            onClick={() => setTab(t.id)}
          >
            {wide && t.id === 'log' ? 'Log and inventory' : t.label}
          </button>
        ))}
      </nav>
    </div>
  )
}
