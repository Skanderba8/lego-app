import { useState } from 'react'
import type { Catalog } from './catalog'
import { logPiece, undo } from './db'
import { partColors, type Found } from './photo'
import { Dot, hold, Icon, PartImg, showToast } from './ui'

// Review list for a photo of several parts: every row is editable (part, colour, count) and one tap logs them all.
export function PhotoReview({ found, catalog, onDone }: { found: Found[]; catalog: Catalog; onDone: () => void }) {
  const [rows, setRows] = useState(found)
  const edit = (key: string, f: (r: Found) => Found) => setRows(rs => rs.map(r => (r.key === key ? f(r) : r)))
  const ready = rows.filter(r => r.part && r.color && r.count > 0)
  const total = ready.reduce((n, r) => n + r.count, 0)
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    const evs = await Promise.all(ready.map(r => logPiece(r.part!.num, r.color!.id, r.count)))
    showToast(`Added ${total} piece${total > 1 ? 's' : ''} from the photo`, { label: 'Undo', run: () => evs.forEach(ev => void undo(ev)) })
    onDone()
  }

  return (
    <>
      <ul className="review">
        {rows.map(r => {
          const colors = partColors(catalog, r.part)
          return (
            <li key={r.key} className={r.part ? undefined : 'unknown'}>
              <img className="cut" src={r.img} alt="Your piece" {...hold({ srcs: [r.img, r.part?.img ?? ''].filter(Boolean), title: `Your piece ${r.nums.map(n => `#${n}`).join(', ')}`, sub: r.part ? `Matched: ${r.part.label} · ${r.part.num}` : 'Not recognised' })} />
              {r.part && <span className="ref"><PartImg part={r.part} color={r.color} size={56} /></span>}
              {r.part ? (
                <label className="pick">
                  <span className="sr-only">Part</span>
                  <select
                    value={r.part.num}
                    onChange={e => {
                      const part = catalog.byNum.get(e.target.value)!
                      edit(r.key, x => ({ ...x, part, color: x.color && (!part.colors.length || part.colors.includes(x.color.id)) ? x.color : undefined }))
                    }}
                  >
                    {r.matches.map(m => <option key={m.part!.num} value={m.part!.num}>{m.part!.label} · {m.part!.num}</option>)}
                  </select>
                  <span className="nm">{r.part.label}</span>
                  <span className="sub">{r.nums.map(n => `#${n}`).join(' ')} · <span className="mono">{r.part.num}</span>{r.matches.length > 1 && ' · tap to change'}</span>
                </label>
              ) : (
                <span className="meta">
                  <span className="nm">Not recognised</span>
                  <span className="sub">{r.nums.map(n => `#${n}`).join(' ')} · log it with search</span>
                </span>
              )}
              <button className="iconbtn x" onClick={() => setRows(rs => rs.filter(x => x.key !== r.key))} aria-label="Leave this one out"><Icon name="close" size={16} /></button>
              {r.part && (
                <>
                  <label className="cpick">
                    <Dot color={r.color} size={14} />
                    <span className="sr-only">Colour</span>
                    <select value={r.color?.id ?? ''} onChange={e => edit(r.key, x => ({ ...x, color: catalog.colors.get(Number(e.target.value)) }))}>
                      {!r.color && <option value="">Pick colour</option>}
                      {colors.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </label>
                  <span className="mini-step">
                    <button className="btn" onClick={() => edit(r.key, x => ({ ...x, count: Math.max(0, x.count - 1) }))} aria-label="Minus one"><Icon name="minus" size={16} /></button>
                    <input
                      inputMode="numeric"
                      aria-label="Count"
                      value={r.count}
                      onFocus={e => e.target.select()}
                      onChange={e => edit(r.key, x => ({ ...x, count: Math.min(99999, Number(e.target.value.replace(/\D/g, '')) || 0) }))}
                    />
                    <button className="btn" onClick={() => edit(r.key, x => ({ ...x, count: x.count + 1 }))} aria-label="Plus one"><Icon name="plus" size={16} /></button>
                  </span>
                </>
              )}
            </li>
          )
        })}
      </ul>
      <div className="dock">
        <button className="primary" disabled={!total || saving} onClick={save}>
          {total ? `Add ${total} piece${total > 1 ? 's' : ''} · ${ready.length} kind${ready.length > 1 ? 's' : ''}` : 'Nothing to add'}
        </button>
      </div>
    </>
  )
}
