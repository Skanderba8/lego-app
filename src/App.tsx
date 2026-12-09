import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { loadCatalog, type Catalog } from './catalog'
import { db, summarize } from './db'
import { InventoryScreen } from './InventoryScreen'
import { LogScreen } from './LogScreen'
import { SettingsScreen } from './SettingsScreen'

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

export default function App() {
  const [tab, setTab] = useState<Tab>('log')
  const wide = useMedia('(min-width: 960px)')
  const online = useOnline()
  const { catalog, error } = useCatalog()
  const events = useLiveQuery(() => db.events.toArray(), [], [])
  const inv = useMemo(() => summarize(events), [events])
  const log = <LogScreen catalog={catalog} error={error} recent={inv.recent} />
  const inventory = <InventoryScreen catalog={catalog} {...inv} />

  const main =
    tab === 'settings' ? (
      <SettingsScreen online={online} catalog={catalog} />
    ) : wide ? (
      <div className="split">
        {log}
        {inventory}
      </div>
    ) : tab === 'log' ? (
      log
    ) : (
      inventory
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
