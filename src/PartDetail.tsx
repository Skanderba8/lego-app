import Dexie from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Catalog } from './catalog'
import { byShade } from './colors'
import { db, logPiece } from './db'
import { when } from './PartsScreen'
import { go } from './route'
import { Dot, Icon, PartImg } from './ui'

export function PartDetail({ catalog, num }: { catalog?: Catalog; num: string }) {
  const events = useLiveQuery(
    () => db.events.where('[part+color]').between([num, Dexie.minKey], [num, Dexie.maxKey]).toArray(),
    [num],
    [],
  )
  const part = catalog?.byNum.get(num)
  const byColor = new Map<number, number>()
  for (const e of events) byColor.set(e.color, (byColor.get(e.color) ?? 0) + e.delta)
  const colors = [...byColor]
    .filter(([, q]) => q > 0)
    .map(([id, q]) => ({ c: catalog?.colors.get(id), id, q }))
    .sort((a, b) => (a.c && b.c ? byShade(a.c, b.c) : a.id - b.id))
  const total = colors.reduce((n, x) => n + x.q, 0)
  const history = [...events].sort((a, b) => b.at - a.at).slice(0, 30)
  const me = localStorage.getItem('device-id')
  const top = colors[0]?.c

  return (
    <div className="detail">
      <div className="hero glass"><PartImg part={part} color={top} size={140} /></div>
      <h2 className="title">{part?.label ?? num}</h2>
      <p className="sub"><span className="mono">{num}</span>{part && ` · ${catalog?.cats.get(part.cat) ?? 'Other'}`}{part && part.uses > 0 && ` · in ${part.uses.toLocaleString()} sets`}</p>
      {part && part.name !== part.label && <p className="fullname">Catalog name: {part.name}</p>}
      <div className="kv">
        <div><b>{total.toLocaleString()}</b><span>pieces</span></div>
        <div><b>{colors.length}</b><span>colour{colors.length === 1 ? '' : 's'}</span></div>
        {history[0] && <div><b>{when(history[0].at)}</b><span>last change</span></div>}
      </div>

      <div className="label row-label">
        <span>Owned colours</span>
        <button className="tlink" onClick={() => go(`#add/${encodeURIComponent(num)}`)}><Icon name="plus" size={16} /> Add colour</button>
      </div>
      {colors.length === 0 ? (
        <p className="hint">None owned right now.</p>
      ) : (
        <ul className="list card">
          {colors.map(({ c, id, q }) => (
            <li key={id} className="row static">
              <Dot color={c} size={20} />
              <span className="meta"><span className="nm">{c?.name ?? `Colour ${id}`}</span></span>
              <span className="mini">
                <button className="btn" aria-label={`One fewer ${c?.name ?? ''}`} onClick={() => logPiece(num, id, -1)}><Icon name="minus" size={16} /></button>
                <span className="q">{q.toLocaleString()}</span>
                <button className="btn" aria-label={`One more ${c?.name ?? ''}`} onClick={() => logPiece(num, id, 1)}><Icon name="plus" size={16} /></button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {history.length > 0 && (
        <>
          <h3 className="label">History</h3>
          <ul className="list card">
            {history.map(e => (
              <li key={e.id} className="row static">
                <Dot color={catalog?.colors.get(e.color)} />
                <span className="meta">
                  <span className="nm">{e.delta > 0 ? '+' : '−'}{Math.abs(e.delta)} {catalog?.colors.get(e.color)?.name}</span>
                  <span className="sub">
                    {when(e.at)}, {new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {e.device === me ? 'this device' : 'other device'}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
