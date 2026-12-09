import { useDeferredValue, useMemo, useState } from 'react'
import { search, type Catalog, type Part } from './catalog'
import { logPiece, undo, type LogEvent } from './db'

function PartRow({ p, catalog, onPick }: { p: Part; catalog: Catalog; onPick: (p: Part) => void }) {
  return (
    <li>
      <button className="result" onClick={() => onPick(p)}>
        {p.img ? <img src={p.img} alt="" loading="lazy" /> : <span className="noimg" />}
        <span className="meta">
          <span className="name">{p.name}</span>
          <span className="sub">
            {p.num} · {catalog.cats.get(p.cat) ?? 'Other'} · {p.colors.length} colors
          </span>
        </span>
      </button>
    </li>
  )
}

function Picker({ part, catalog, onDone, onClose }: {
  part: Part
  catalog: Catalog
  onDone: (ev: LogEvent, again: boolean) => void
  onClose: () => void
}) {
  const [color, setColor] = useState<number>()
  const [count, setCount] = useState(1)
  // The default 1 is a placeholder: the first +5 / +10 sets the count rather than adding to it.
  const [touched, setTouched] = useState(false)
  const change = (next: (c: number) => number) => {
    setCount(next)
    setTouched(true)
  }
  const [all, setAll] = useState(part.colors.length === 0)
  const ids = all ? [...catalog.colors.keys()] : part.colors
  const colors = ids.map(id => catalog.colors.get(id)!).filter(Boolean)

  const save = async (again: boolean) => {
    if (color === undefined || count < 1) return
    onDone(await logPiece(part.num, color, count), again)
    setColor(undefined)
    setCount(1)
    setTouched(false)
  }

  return (
    <div className="picker">
      <div className="picked">
        {part.img ? <img src={part.img} alt="" /> : <span className="noimg" />}
        <span className="meta">
          <span className="name">{part.name}</span>
          <span className="sub">{part.num}</span>
        </span>
        <button className="ghost" onClick={onClose} aria-label="Change part">Change</button>
      </div>

      <h2>Color {color !== undefined && <span className="sub">· {catalog.colors.get(color)?.name}</span>}</h2>
      <div className="swatches" role="radiogroup" aria-label="Color">
        {colors.map(c => (
          <button
            key={c.id}
            role="radio"
            aria-checked={color === c.id}
            title={c.name}
            aria-label={c.name}
            className={c.trans ? 'swatch trans' : 'swatch'}
            style={{ background: `#${c.rgb}` }}
            onClick={() => setColor(c.id)}
          />
        ))}
      </div>
      {!all && <button className="link" onClick={() => setAll(true)}>Color not listed? Show all colors</button>}

      <h2>Count</h2>
      <div className="stepper">
        <button onClick={() => change(n => Math.max(1, n - 1))} aria-label="Minus one">−</button>
        <input
          inputMode="numeric"
          value={count}
          onChange={e => change(() => Math.max(0, Number(e.target.value.replace(/\D/g, '')) || 0))}
          aria-label="Count"
        />
        {[1, 5, 10].map(n => (
          <button key={n} onClick={() => change(c => (touched ? c + n : n))}>+{n}</button>
        ))}
      </div>

      <div className="actions">
        <button className="primary" disabled={color === undefined || count < 1} onClick={() => save(false)}>
          Save
        </button>
        <button className="secondary" disabled={color === undefined || count < 1} onClick={() => save(true)}>
          Save + same part
        </button>
      </div>
    </div>
  )
}

export function LogScreen({ catalog, error, recent }: { catalog?: Catalog; error?: string; recent: string[] }) {
  const [query, setQuery] = useState('')
  const [part, setPart] = useState<Part>()
  const [last, setLast] = useState<LogEvent>()
  const deferred = useDeferredValue(query)
  const results = useMemo(
    () => (catalog ? search(catalog, deferred, 40, recent) : []),
    [catalog, deferred, recent],
  )
  const recentParts = catalog && !deferred ? recent.map(n => catalog.byNum.get(n)).filter(p => !!p) : []

  const done = (ev: LogEvent, again: boolean) => {
    setLast(ev)
    if (!again) {
      setPart(undefined)
      setQuery('')
    }
  }

  return (
    <section className="panel" aria-labelledby="log-title">
      <h1 id="log-title">Log a piece</h1>

      {last && catalog && (
        <div className="toast" role="status">
          <span>
            Added {last.delta} × {catalog.byNum.get(last.part)?.name} in {catalog.colors.get(last.color)?.name}
          </span>
          <button className="link" onClick={() => { undo(last); setLast(undefined) }}>Undo</button>
        </div>
      )}

      {part && catalog ? (
        <Picker key={part.num} part={part} catalog={catalog} onDone={done} onClose={() => setPart(undefined)} />
      ) : (
        <>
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
          {recentParts.length > 0 && <h2>Recent</h2>}
          <ul className="results">
            {(deferred ? results : recentParts).map(p => (
              <PartRow key={p.num} p={p} catalog={catalog!} onPick={setPart} />
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
