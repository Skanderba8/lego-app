import type { Catalog } from './catalog'
import type { Line } from './db'

export function InventoryScreen({ catalog, owned, pieces, uniqueParts }: {
  catalog?: Catalog
  owned: Line[]
  pieces: number
  uniqueParts: number
}) {
  return (
    <section className="panel" aria-labelledby="inv-title">
      <h1 id="inv-title">Inventory</h1>
      <div className="stats">
        <div><strong>{pieces.toLocaleString()}</strong><span>pieces</span></div>
        <div><strong>{uniqueParts.toLocaleString()}</strong><span>unique parts</span></div>
      </div>
      {owned.length === 0 ? (
        <p className="empty">Nothing logged yet. Pieces you save will show up here.</p>
      ) : (
        <ul className="results">
          {owned.map(l => {
            const p = catalog?.byNum.get(l.part)
            const c = catalog?.colors.get(l.color)
            return (
              <li key={`${l.part}|${l.color}`} className="line">
                {p?.img ? <img src={p.img} alt="" loading="lazy" /> : <span className="noimg" />}
                <span className="meta">
                  <span className="name">{p?.name ?? l.part}</span>
                  <span className="sub">
                    <i className="chip" style={{ background: c ? `#${c.rgb}` : 'transparent' }} />
                    {c?.name ?? `Color ${l.color}`} · {l.part}
                  </span>
                </span>
                <strong className="qty">{l.qty}</strong>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
