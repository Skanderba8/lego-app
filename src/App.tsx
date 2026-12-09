import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { loadCatalog, search, type Catalog } from './catalog'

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

function useCatalog() {
  const [state, setState] = useState<{ catalog?: Catalog; error?: string }>({})
  useEffect(() => {
    loadCatalog().then(catalog => setState({ catalog }), e => setState({ error: String(e.message ?? e) }))
  }, [])
  return state
}

function LogScreen({ catalog, error }: { catalog?: Catalog; error?: string }) {
  const [query, setQuery] = useState('')
  const deferred = useDeferredValue(query)
  const results = useMemo(() => (catalog ? search(catalog, deferred) : []), [catalog, deferred])

  return (
    <section className="panel" aria-labelledby="log-title">
      <h1 id="log-title">Log a piece</h1>
      <label className="search">
        <span className="sr-only">Search parts</span>
        <input
          type="search"
          placeholder="Search: 2x4 brick, 3001, slope…"
          value={query}
          onChange={e => setQuery(e.target.value)}
          disabled={!catalog}
          autoFocus
        />
      </label>
      {error && <p className="hint">{error}</p>}
      {!catalog && !error && <p className="hint">Loading catalog…</p>}
      {catalog && deferred && results.length === 0 && <p className="hint">No parts match “{deferred}”.</p>}
      <ul className="results">
        {results.map(p => (
          <li key={p.num}>
            <button className="result">
              {p.img ? <img src={p.img} alt="" loading="lazy" /> : <span className="noimg" />}
              <span className="meta">
                <span className="name">{p.name}</span>
                <span className="sub">
                  {p.num} · {catalog!.cats.get(p.cat) ?? 'Other'} · {p.colors.length} colors
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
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

function SettingsScreen({ online, catalog }: { online: boolean; catalog?: Catalog }) {
  return (
    <section className="panel" aria-labelledby="set-title">
      <h1 id="set-title">Settings</h1>
      <dl className="rows">
        <div><dt>Connection</dt><dd>{online ? 'Online' : 'Offline'}</dd></div>
        <div><dt>Account</dt><dd>Not signed in</dd></div>
        <div><dt>Catalog</dt><dd>{catalog ? `${catalog.parts.length.toLocaleString()} parts, ${catalog.version}` : 'Not loaded'}</dd></div>
      </dl>
    </section>
  )
}

export default function App() {
  const [tab, setTab] = useState<Tab>('log')
  const wide = useMedia('(min-width: 960px)')
  const online = useOnline()
  const { catalog, error } = useCatalog()
  const log = <LogScreen catalog={catalog} error={error} />

  const main =
    tab === 'settings' ? (
      <SettingsScreen online={online} catalog={catalog} />
    ) : wide ? (
      <div className="split">
        {log}
        <InventoryScreen />
      </div>
    ) : tab === 'log' ? (
      log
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
