import { useDeferredValue, useMemo, useState } from 'react'
import { normalize, search, type Catalog } from './catalog'
import { FAMILIES, info } from './colors'
import type { Line } from './db'
import { go } from './route'
import { SyncButton } from './AccountScreen'
import { Dot, Icon, PartImg, useMedia, useOnline } from './ui'

const SORTS = { recent: 'Recent', qty: 'Most pieces', name: 'Name' } as const

export function when(t: number) {
  const d = Math.floor((Date.now() - t) / 864e5)
  if (d < 1 && new Date(t).getDate() === new Date().getDate()) return 'Today'
  if (d < 2) return 'Yesterday'
  if (d < 7) return `${d} days ago`
  return new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' })
}

type Props = { catalog?: Catalog; owned: Line[]; pieces: number; uniqueParts: number; selected?: string }

export function PartsScreen({ catalog, owned, pieces, uniqueParts, selected }: Props) {
  const mid = useMedia('(min-width: 600px)')
  const online = useOnline()
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState<number>()
  const [family, setFamily] = useState('')
  const [sort, setSort] = useState<keyof typeof SORTS>('recent')
  const q = useDeferredValue(normalize(query))

  const cats = useMemo(() => {
    const n = new Map<number, number>()
    for (const l of owned) {
      const c = catalog?.byNum.get(l.part)?.cat
      if (c !== undefined) n.set(c, (n.get(c) ?? 0) + l.qty)
    }
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id]) => id)
  }, [owned, catalog])

  const lines = useMemo(() => {
    const words = q ? q.split(' ') : []
    const out = owned.filter(l => {
      const p = catalog?.byNum.get(l.part)
      const c = catalog?.colors.get(l.color)
      if (cat !== undefined && p?.cat !== cat) return false
      if (family && (!c || info(c).family !== family)) return false
      if (!words.length) return true
      const key = `${p?.key ?? l.part} ${c ? normalize(c.name) : ''}`
      return words.every(w => key.includes(w))
    })
    if (sort === 'qty') out.sort((a, b) => b.qty - a.qty)
    if (sort === 'name') out.sort((a, b) => (catalog?.byNum.get(a.part)?.label ?? a.part).localeCompare(catalog?.byNum.get(b.part)?.label ?? b.part))
    return out
  }, [owned, catalog, q, cat, family, sort])

  const ownedNums = useMemo(() => new Set(owned.map(l => l.part)), [owned])
  const more = useMemo(
    () => (catalog && q ? search(catalog, q, 30).filter(p => !ownedNums.has(p.num)).slice(0, 8) : []),
    [catalog, q, ownedNums],
  )

  return (
    <section className="screen" aria-labelledby="parts-title">
      <header className="head">
        <div className="headrow"><h1 id="parts-title">Parts</h1>{!mid && <SyncButton online={online} label />}</div>
        <p className="sub">{pieces.toLocaleString()} pieces · {uniqueParts.toLocaleString()} parts · {owned.length.toLocaleString()} part and colour pairs</p>
      </header>
      <div className="tools">
        <label className="field">
          <Icon name="search" size={18} />
          <span className="sr-only">Search your parts</span>
          <input id="parts-search" type="search" placeholder="Search your parts" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <div className="chips scroll-x">
          <button className="chip" aria-pressed={cat === undefined} onClick={() => setCat(undefined)}>All</button>
          {cats.map(id => (
            <button key={id} className="chip" aria-pressed={cat === id} onClick={() => setCat(cat === id ? undefined : id)}>
              {catalog?.cats.get(id) ?? 'Other'}
            </button>
          ))}
          <label className="chip sel">
            <span className="sr-only">Colour group</span>
            <select value={family} onChange={e => setFamily(e.target.value)}>
              <option value="">Any colour</option>
              {FAMILIES.map(f => <option key={f}>{f}</option>)}
            </select>
          </label>
          <label className="chip sel">
            <span className="sr-only">Sort</span>
            <select value={sort} onChange={e => setSort(e.target.value as keyof typeof SORTS)}>
              {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
      </div>

      {owned.length === 0 && !q ? (
        <div className="empty">
          <p>Your bucket is empty. Add the first part you pick up.</p>
          <button className="primary" onClick={() => go('#add')}><Icon name="plus" size={20} /> Add a part</button>
        </div>
      ) : (
        <>
          {lines.length > 0 ? (
            <ul className="list card lines">
              {lines.map(l => {
                const p = catalog?.byNum.get(l.part)
                const c = catalog?.colors.get(l.color)
                return (
                  <li key={`${l.part}|${l.color}`}>
                    <button className={selected === l.part ? 'row line on' : 'row line'} onClick={() => go(`#part/${encodeURIComponent(l.part)}`)}>
                      <PartImg part={p} color={c} />
                      <span className="meta">
                        <span className="nm">{p?.label ?? l.part}</span>
                        <span className="sub"><Dot color={c} /> {c?.name ?? `Colour ${l.color}`} · <span className="mono">{l.part}</span></span>
                      </span>
                      <span className="c-num mono">{l.part}</span>
                      <span className="c-col"><Dot color={c} /> {c?.name}</span>
                      <span className="q">{l.qty.toLocaleString()}</span>
                      <span className="c-when">{when(l.last)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            (owned.length > 0 || more.length === 0) && <p className="hint pad">{owned.length ? 'Nothing you own matches.' : 'No parts match.'}</p>
          )}
          {more.length > 0 && (
            <>
              <h3 className="label pad">Not in your bucket yet</h3>
              <ul className="list card">
                {more.map(p => (
                  <li key={p.num}>
                    <button className="row" onClick={() => go(`#add/${encodeURIComponent(p.num)}`)}>
                      <PartImg part={p} />
                      <span className="meta">
                        <span className="nm">{p.label}</span>
                        <span className="sub"><span className="mono">{p.num}</span> · {catalog!.cats.get(p.cat) ?? 'Other'}</span>
                      </span>
                      <span className="tlink">Add</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}
