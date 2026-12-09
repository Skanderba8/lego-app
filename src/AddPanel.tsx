import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { search, type Catalog, type Part } from './catalog'
import { byShade, FAMILIES, info, type Family } from './colors'
import { logPiece, undo, type Line } from './db'
import { Dot, Icon, PartImg, showToast } from './ui'

type Props = { catalog?: Catalog; error?: string; recent: string[]; owned: Line[]; initial?: string; focus?: boolean }

export function AddPanel({ catalog, error, recent, owned, initial, focus }: Props) {
  const [query, setQuery] = useState('')
  const [part, setPart] = useState<Part | undefined>(() => (initial ? catalog?.byNum.get(initial) : undefined))
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (initial && catalog) setPart(catalog.byNum.get(initial))
  }, [initial, catalog])
  useEffect(() => {
    if (focus && !part) input.current?.focus({ preventScroll: true })
  }, [focus, part])

  const deferred = useDeferredValue(query)
  const results = useMemo(() => (catalog ? search(catalog, deferred, 40, recent) : []), [catalog, deferred, recent])
  const list = !catalog ? [] : deferred ? results : recent.map(n => catalog.byNum.get(n)).filter(p => !!p)
  const qty = useMemo(() => {
    const m = new Map<string, number>()
    for (const l of owned) m.set(l.part, (m.get(l.part) ?? 0) + l.qty)
    return m
  }, [owned])

  if (part && catalog)
    return (
      <Picker
        key={part.num}
        part={part}
        catalog={catalog}
        owned={owned.filter(l => l.part === part.num)}
        onBack={() => {
          setPart(undefined)
          requestAnimationFrame(() => input.current?.focus({ preventScroll: true }))
        }}
      />
    )

  return (
    <div className="add">
      <label className="field">
        <Icon name="search" size={18} />
        <span className="sr-only">Search the catalog</span>
        <input
          ref={input}
          type="search"
          enterKeyHint="go"
          placeholder={catalog ? 'Part name or number, like 2x4 brick or 3001' : 'Loading catalog…'}
          value={query}
          disabled={!catalog}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && list[0] && setPart(list[0])}
        />
      </label>
      {error && <p className="hint">{error}</p>}
      {catalog && deferred && results.length === 0 && <p className="hint">No parts match “{deferred}”.</p>}
      {list.length > 0 && <h3 className="label">{deferred ? 'Catalog' : 'Recent'}</h3>}
      <ul className="list">
        {list.map(p => (
          <li key={p.num}>
            <button className="row" onClick={() => setPart(p)}>
              <PartImg part={p} />
              <span className="meta">
                <span className="nm">{p.name}</span>
                <span className="sub"><span className="mono">{p.num}</span> · {catalog!.cats.get(p.cat) ?? 'Other'}</span>
              </span>
              {qty.get(p.num) ? <span className="q mute">{qty.get(p.num)}</span> : null}
            </button>
          </li>
        ))}
      </ul>
      {catalog && !deferred && list.length === 0 && <p className="hint">Search by name or number. Parts you add show up here for quick repeats.</p>}
    </div>
  )
}

function Picker({ part, catalog, owned, onBack }: { part: Part; catalog: Catalog; owned: Line[]; onBack: () => void }) {
  const ownedQty = new Map(owned.map(l => [l.color, l.qty]))
  const all = useMemo(() => [...catalog.colors.values()].sort(byShade), [catalog])
  const known = useMemo(() => part.colors.map(id => catalog.colors.get(id)!).filter(Boolean).sort(byShade), [part, catalog])
  const families = useMemo(() => FAMILIES.filter(f => all.some(c => info(c).family === f)), [all])
  const [tab, setTab] = useState<'part' | Family>(known.length ? 'part' : 'Reds')
  const [color, setColor] = useState<number | undefined>(owned.length === 1 ? owned[0].color : undefined)
  const [count, setCount] = useState(1)
  const [touched, setTouched] = useState(false) // the first +5 sets the count instead of adding to 1
  const [keep, setKeep] = useState(false)
  const change = (f: (c: number) => number) => (setCount(c => Math.max(0, Math.min(99999, f(c)))), setTouched(true))
  const shown = tab === 'part' ? known : all.filter(c => info(c).family === tab)
  const picked = color === undefined ? undefined : catalog.colors.get(color)
  const ready = picked && count > 0

  const save = async () => {
    if (!ready) return
    const ev = await logPiece(part.num, picked.id, count)
    showToast(`Added ${count} × ${part.name}, ${picked.name}`, { label: 'Undo', run: () => void undo(ev) })
    if (keep) {
      setColor(undefined)
      setCount(1)
      setTouched(false)
    } else onBack()
  }

  // Keyboard: arrows move through colours, digits type the count, Enter saves.
  const keys = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement
    if (t.tagName === 'INPUT' && e.key !== 'Enter') return
    if (/^\d$/.test(e.key)) {
      e.preventDefault()
      setCount(c => (touched && c < 9999 ? c * 10 + Number(e.key) : Number(e.key)))
      setTouched(true)
    } else if (e.key === 'Backspace' && t.tagName !== 'INPUT') setCount(c => Math.floor(c / 10))
    else if (e.key === 'Enter' && (t.tagName !== 'BUTTON' || t.getAttribute('role') === 'radio')) {
      e.preventDefault()
      save()
    }
    else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && t.getAttribute('role') === 'radio') {
      e.preventDefault()
      const i = shown.findIndex(c => c.id === color)
      const next = shown[Math.max(0, Math.min(shown.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)))]
      if (next) {
        setColor(next.id)
        requestAnimationFrame(() => (document.querySelector(`[data-cid="${next.id}"]`) as HTMLElement | null)?.focus())
      }
    }
  }

  const swatch = (c: (typeof shown)[number], named: boolean) => (
    <button
      key={c.id}
      data-cid={c.id}
      role="radio"
      aria-checked={color === c.id}
      aria-label={c.name}
      title={c.name}
      tabIndex={color === c.id || (color === undefined && c === shown[0]) ? 0 : -1}
      className={named ? 'tile' : 'sw'}
      onClick={() => setColor(c.id)}
    >
      <i className={c.trans ? 'swc trans' : 'swc'} style={{ background: `#${c.rgb}` }}>{ownedQty.has(c.id) && <b className="own" />}</i>
      {named && (
        <span className="meta">
          <span className="nm">{c.name}</span>
          {ownedQty.has(c.id) && <span className="sub">{ownedQty.get(c.id)} owned</span>}
        </span>
      )}
    </button>
  )

  return (
    <div className="picker" onKeyDown={keys}>
      <div className="picked">
        <PartImg part={part} color={picked} size={56} />
        <span className="meta">
          <span className="nm big">{part.name}</span>
          <span className="sub"><span className="mono">{part.num}</span> · {catalog.cats.get(part.cat) ?? 'Other'}{owned.length ? ` · you own ${owned.length} colour${owned.length > 1 ? 's' : ''}` : ''}</span>
        </span>
        <button className="tlink" onClick={onBack}>Change</button>
      </div>

      <div className="label row-label">
        <span>Colour</span>
        <b>{picked ? <><Dot color={picked} /> {picked.name}</> : 'Pick one'}</b>
      </div>
      <div className="chips scroll-x" role="tablist" aria-label="Colour group">
        {known.length > 0 && (
          <button role="tab" aria-selected={tab === 'part'} className="chip" onClick={() => setTab('part')}>This part · {known.length}</button>
        )}
        {families.map(f => (
          <button key={f} role="tab" aria-selected={tab === f} className="chip" onClick={() => setTab(f)}>{f}</button>
        ))}
      </div>
      <div className={tab === 'part' ? 'swatches' : 'tiles'} role="radiogroup" aria-label="Colour">
        {shown.map(c => swatch(c, tab !== 'part'))}
      </div>
      {tab === 'part' && <p className="hint">Colours this part was made in, shades side by side. Pick a group above for every shade.</p>}

      <div className="label row-label">
        <span>Count</span>
        {picked && <span>{ownedQty.get(picked.id) ?? 0} owned</span>}
      </div>
      <div className="stepper">
        <button className="btn" onClick={() => change(n => n - 1)} aria-label="Minus one"><Icon name="minus" size={20} /></button>
        <input
          inputMode="numeric"
          aria-label="Count"
          value={count}
          onFocus={e => e.target.select()}
          onChange={e => change(() => Number(e.target.value.replace(/\D/g, '')) || 0)}
        />
        <button className="btn" onClick={() => change(n => n + 1)} aria-label="Plus one"><Icon name="plus" size={20} /></button>
      </div>
      <div className="quick">
        {[5, 10, 25].map(n => <button key={n} className="btn" onClick={() => change(c => (touched ? c + n : n))}>+{n}</button>)}
      </div>

      <button className="primary" disabled={!ready} onClick={save}>
        {ready ? `Add ${count} piece${count > 1 ? 's' : ''}` : picked ? 'Set a count' : 'Pick a colour'}
      </button>
      <label className="check">
        <input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} />
        Keep this part after saving, for more colours
      </label>
    </div>
  )
}
