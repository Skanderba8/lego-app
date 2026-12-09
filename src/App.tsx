import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { AccountScreen, useSyncInfo } from './AccountScreen'
import { AddPanel } from './AddPanel'
import { loadCatalog, type Catalog } from './catalog'
import { loadExtra } from './extra'
import { info } from './colors'
import { db, summarize } from './db'
import { PartDetail } from './PartDetail'
import { PartsScreen } from './PartsScreen'
import { closeSheet, go, useRoute } from './route'
import { Dot, Icon, Sheet, Toasts, useMedia, useOnline, Zoom } from './ui'

function useCatalog() {
  const [state, setState] = useState<{ catalog?: Catalog; error?: string; bytes: number }>({ bytes: 0 })
  useEffect(() => {
    loadCatalog(bytes => setState(s => ({ ...s, bytes }))).then(
      catalog => (setState({ catalog, bytes: 0 }), void loadExtra()),
      e => setState({ error: String(e.message ?? e), bytes: 0 }),
    )
  }, [])
  return state
}

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

export default function App() {
  const route = useRoute()
  const wide = useMedia('(min-width: 1024px)')
  const mid = useMedia('(min-width: 600px)')
  const online = useOnline()
  const sync = useSyncInfo()
  const { catalog, error, bytes } = useCatalog()
  const events = useLiveQuery(() => db.events.toArray(), [], [])
  const inv = useMemo(() => summarize(events), [events])

  // The three most-owned colours tint the glass: a static wash, never animated.
  const topColors = useMemo(() => {
    const n = new Map<number, number>()
    for (const l of inv.owned) n.set(l.color, (n.get(l.color) ?? 0) + l.qty)
    return [...n].sort((a, b) => b[1] - a[1]).map(([id, q]) => ({ c: catalog?.colors.get(id), q }))
  }, [inv.owned, catalog])
  // Greys and black only muddy the wash, so it uses the top real hues.
  const hues = topColors.filter(x => x.c && !['Neutrals', 'Trans'].includes(info(x.c).family))
  const wash = Object.fromEntries(
    ['#C91A09', '#F2CD37', '#0055BF'].map((d, i) => [`--w${i + 1}`, hues[i] ? `#${hues[i].c!.rgb}` : d]),
  ) as CSSProperties

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase()
      if ((k === 'k' && (e.metaKey || e.ctrlKey)) || (k === '/' && !typing(e.target))) {
        e.preventDefault()
        go('#parts')
        requestAnimationFrame(() => document.getElementById('parts-search')?.focus())
      } else if (k === 'n' && !e.metaKey && !e.ctrlKey && !typing(e.target)) {
        e.preventDefault()
        go('#add')
      }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  // While a sheet slides out after Back or close, keep showing what it showed.
  const last = useRef(route)
  if (route.sheet) last.current = route
  const sr = wide ? route : last.current
  const [sheetUp, setSheetUp] = useState(!!route.sheet)
  if (route.sheet && !sheetUp) setSheetUp(true)
  const closed = useCallback(() => setSheetUp(false), [])

  const add = (
    <AddPanel
      key={sr.sheet === 'add' ? `${sr.remove ? 'r' : 'a'}${sr.part ?? ''}` : 'idle'}
      catalog={catalog}
      error={error}
      recent={inv.recent}
      owned={inv.owned}
      initial={sr.sheet === 'add' ? sr.part : undefined}
      remove={sr.remove}
      focus={route.sheet === 'add'}
    />
  )
  const detail = sr.sheet === 'part' && sr.part ? <PartDetail catalog={catalog} num={sr.part} /> : null

  // Each main view keeps its own scroll position, like tabs in a native app.
  const scrolls = useRef<Record<string, number>>({})
  const view = useRef(route.view)
  useLayoutEffect(() => {
    if (view.current === route.view) return
    const box = wide ? document.querySelector('.main') : document.scrollingElement
    if (!box) return
    scrolls.current[view.current] = box.scrollTop
    box.scrollTop = scrolls.current[route.view] ?? 0
    view.current = route.view
  }, [route.view, wide])

  // The PC inspector starts at the top when it shows something new.
  const insp = useRef<HTMLElement>(null)
  useEffect(() => { insp.current?.scrollTo({ top: 0 }) }, [route.sheet, route.part])

  const nav = (id: 'parts' | 'account', label: string, count?: number) => (
    <a href={`#${id}`} className="nav" aria-current={route.view === id && !(wide && route.sheet) ? 'page' : undefined}>
      <Icon name={id} />
      <span>{label}</span>
      {count !== undefined && <kbd>{count.toLocaleString()}</kbd>}
    </a>
  )

  return (
    <div className="app" style={wash}>
      <div className="wash" aria-hidden="true" />
      {mid && (
        <nav className="side" aria-label="Main">
          <div className="logo"><i />Bucket</div>
          <button className="addbtn" onClick={() => go('#add')}>
            <Icon name="plus" size={20} /><span>Add part</span>{wide && <kbd>N</kbd>}
          </button>
          {nav('parts', 'Parts', wide ? inv.uniqueParts : undefined)}
          {nav('account', 'Account')}
          {wide && topColors.length > 0 && (
            <>
              <h3 className="label">Top colours</h3>
              {topColors.slice(0, 3).map(({ c, q }, i) => (
                <div className="nav static" key={i}><Dot color={c} /><span>{c?.name}</span><kbd>{q.toLocaleString()}</kbd></div>
              ))}
            </>
          )}
          <div className={`sync ${sync.state}`} title={sync.text}><i />{wide && <span>{online ? sync.text : 'Offline'}</span>}</div>
        </nav>
      )}

      <main className="main">
        {!catalog && !error && <div className="loading glass">Loading catalog{bytes ? ` · ${(bytes / 1048576).toFixed(1)} MB` : '…'}</div>}
        {route.view === 'account' ? (
          <AccountScreen online={online} catalog={catalog} owned={inv.owned} />
        ) : (
          <PartsScreen catalog={catalog} {...inv} selected={wide && route.sheet === 'part' ? route.part : undefined} />
        )}
      </main>

      {wide ? (
        <aside ref={insp} className="insp" aria-label={detail ? 'Part detail' : 'Add a part'}>
          {detail ? (
            <>
              <button className="tlink back" onClick={closeSheet}><Icon name="back" size={16} /> Add a part</button>
              {detail}
            </>
          ) : (
            <>
              <h2 className="insp-title">Add a part</h2>
              {add}
            </>
          )}
        </aside>
      ) : (
        sheetUp && (
          <Sheet open={!!route.sheet} id={`${sr.sheet}${sr.part ?? ''}${sr.remove ? 'r' : ''}`} label={sr.sheet === 'add' ? 'Add a part' : 'Part detail'} onClose={closeSheet} onClosed={closed}>
            {sr.sheet === 'add' ? add : detail}
          </Sheet>
        )
      )}

      {!mid && (
        <>
          <nav className="tabbar glass" aria-label="Main">
            {nav('parts', 'Parts')}
            {nav('account', 'Account')}
          </nav>
          <button className="fab" onClick={() => go('#add')} aria-label="Add a part"><Icon name="plus" size={26} /></button>
        </>
      )}
      <Toasts />
      <Zoom />
    </div>
  )
}
