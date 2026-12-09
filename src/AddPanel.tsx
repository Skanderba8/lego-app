import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { popular, search, type Catalog, type Color, type Part } from './catalog'
import { byShade, FAMILIES, info, type Family } from './colors'
import { logPiece, undo, type Line } from './db'
import { closeSheet } from './route'
import { findPieces, identify, identifyMany, readPhoto, type Found, type PhotoResult } from './photo'
import { PhotoReview } from './PhotoReview'
import { Dot, hold, Icon, PartImg, showToast, useOnline } from './ui'

type Props = { catalog?: Catalog; error?: string; recent: string[]; owned: Line[]; initial?: string; remove?: boolean; focus?: boolean }

// Only desktops get the search box focused for them; on phones the keyboard would cover the list.
const finePointer = matchMedia('(pointer: fine)')

export function AddPanel({ catalog, error, recent, owned, initial, remove, focus }: Props) {
  const [query, setQuery] = useState('')
  const [part, setPart] = useState<Part | undefined>(() => (initial ? catalog?.byNum.get(initial) : undefined))
  const [photo, setPhoto] = useState<Photo>()
  const online = useOnline()
  const input = useRef<HTMLInputElement>(null)
  const cam = useRef<HTMLInputElement>(null)
  const photoUrl = photo?.url
  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl) }, [photoUrl])
  // Picking a part, going back, or a new photo: start the panel at the top instead of mid-list.
  const partNum = part?.num
  useEffect(() => { document.querySelectorAll('.sheet-body, .insp').forEach(el => void el.scrollTo({ top: 0 })) }, [partNum, photoUrl])

  const lookup = async (file?: File) => {
    if (!file || !catalog) return
    const url = URL.createObjectURL(file)
    setPhoto({ url, busy: true })
    setQuery('')
    const set = (next: Photo) => setPhoto(p => (p?.url === url ? next : p))
    try {
      const bmp = await readPhoto(file)
      const { pieces, marked } = findPieces(bmp)
      if (pieces.length > 1) {
        set({ url, marked, busy: true, progress: [0, pieces.length] })
        const found = await identifyMany(pieces, catalog, n => set({ url, marked, busy: true, progress: [n, pieces.length] }))
        set({ url, marked, found })
      } else set({ url, marked, result: await identify(bmp, catalog) })
      bmp.close()
    } catch (e) {
      setPhoto(p => (p?.url === url ? { url, error: (e as Error).message } : p))
    }
  }
  useEffect(() => {
    if (initial && catalog) setPart(catalog.byNum.get(initial))
  }, [initial, catalog])
  useEffect(() => {
    if (focus && !part && finePointer.matches) input.current?.focus({ preventScroll: true })
  }, [focus, part])

  const deferred = useDeferredValue(query)
  const top = useMemo(() => (catalog ? popular(catalog, 40) : []), [catalog])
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
        hint={photo?.result?.color}
        owned={owned.filter(l => l.part === part.num)}
        remove={remove}
        onDone={() => (initial ? closeSheet() : setPart(undefined))}
        onBack={() => {
          setPart(undefined)
          if (finePointer.matches) requestAnimationFrame(() => input.current?.focus({ preventScroll: true }))
        }}
      />
    )

  const common = deferred || photo ? [] : top.filter(p => !recent.includes(p.num))
  const row = (p: Part) => (
    <li key={p.num}>
      <button className="row" onClick={() => setPart(p)}>
        <PartImg part={p} />
        <span className="meta">
          <span className="nm">{p.label}</span>
          <span className="sub"><span className="mono">{p.num}</span> · {catalog!.cats.get(p.cat) ?? 'Other'}{p.uses > 0 && ` · ${p.uses.toLocaleString()} sets`}</span>
        </span>
        {qty.get(p.num) ? <span className="q mute">{qty.get(p.num)}</span> : null}
      </button>
    </li>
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
        <button className="iconbtn cam" disabled={!catalog || !online} onClick={() => cam.current?.click()} aria-label="Find parts from a photo" title={online ? 'Find parts from a photo' : 'Photo lookup needs a connection'}>
          <Icon name="camera" size={18} />
        </button>
        <input ref={cam} type="file" accept="image/*" hidden onChange={e => (lookup(e.target.files?.[0]), (e.target.value = ''))} />
      </label>
      {photo && !deferred && <PhotoMatches photo={photo} catalog={catalog!} qty={qty} onPick={setPart} onClose={() => setPhoto(undefined)} onRetry={() => cam.current?.click()} />}
      {photo?.found && !deferred && <PhotoReview key={photo.url} found={photo.found} catalog={catalog!} onDone={() => setPhoto(undefined)} />}
      {error && <p className="hint">{error}</p>}
      {catalog && deferred && results.length === 0 && <p className="hint">No parts match “{deferred}”.</p>}
      {list.length > 0 && !(photo && !deferred) && <h3 className="label">{deferred ? 'Catalog' : 'Recent'}</h3>}
      <ul className="list" hidden={!!photo && !deferred}>{list.map(row)}</ul>
      {common.length > 0 && (
        <>
          <h3 className="label">Most used in sets</h3>
          <ul className="list">{common.map(row)}</ul>
        </>
      )}
      {catalog && !deferred && !photo && list.length === 0 && common.length === 0 && <p className="hint">Search by name or number, or tap the camera to find parts from a photo. Parts you add show up here for quick repeats.</p>}
    </div>
  )
}

type Photo = { url: string; marked?: string; busy?: boolean; progress?: [number, number]; error?: string; result?: PhotoResult; found?: Found[] }

type PhotoProps = {
  photo: Photo
  catalog: Catalog
  qty: Map<string, number>
  onPick: (p: Part) => void
  onClose: () => void
  onRetry: () => void
}

function PhotoMatches({ photo, catalog, qty, onPick, onClose, onRetry }: PhotoProps) {
  const matches = photo.result?.matches ?? []
  const n = photo.found?.reduce((a, r) => a + r.count, 0) ?? 0
  const title = photo.error ? 'Lookup failed'
    : photo.progress ? `Found ${photo.progress[1]} pieces · identifying ${photo.progress[0]}/${photo.progress[1]}`
    : photo.busy ? 'Looking it up…'
    : photo.found ? `${n} piece${n === 1 ? '' : 's'}, ${photo.found.length} kind${photo.found.length === 1 ? '' : 's'}`
    : matches.length ? 'Best matches' : 'No match found'
  const sub = photo.error ?? (photo.busy ? 'Usually takes a few seconds.'
    : photo.found ? 'Hold the photo to see the numbered pieces. Fix anything wrong, then add them all.'
    : 'Found one piece. Tap the match you have. For several, spread them apart on a plain surface.')
  return (
    <section className="snap" aria-live="polite">
      <div className="photo-head">
        <img src={photo.marked ?? photo.url} alt="Your photo" {...hold({ srcs: [photo.marked ?? photo.url], title: photo.found ? 'Numbers match the rows below' : 'Your photo' })} />
        <span className="meta">
          <span className="nm">{title}</span>
          <span className="sub">{sub}</span>
        </span>
        <button className="tlink" onClick={onRetry}>Retake</button>
        <button className="iconbtn" onClick={onClose} aria-label="Clear photo"><Icon name="close" size={16} /></button>
      </div>
      <ul className="list">
        {matches.map(m => (
          <li key={m.id}>
            <button className="row" disabled={!m.part} onClick={() => m.part && onPick(m.part)}>
              <span className="pimg" style={{ width: 52, height: 52 }} {...hold({ srcs: [m.img], title: m.part?.label ?? m.name, sub: m.part?.num })}><img src={m.img} alt="" loading="lazy" /></span>
              <span className="meta">
                <span className="nm">{m.part?.label ?? m.name}</span>
                <span className="sub">
                  {m.part ? <span className="mono">{m.part.num}</span> : 'Not in the catalog'}
                  {m.part && ` · ${catalog.cats.get(m.part.cat) ?? 'Other'}`}
                  {m.guess && m.part && ' · closest name match, check it'}
                </span>
              </span>
              <span className="score mute">{Math.round(m.score * 100)}%</span>
              {m.part && qty.get(m.part.num) ? <span className="q mute">{qty.get(m.part.num)}</span> : null}
            </button>
          </li>
        ))}
      </ul>
      {!photo.busy && !photo.found && <p className="hint">Not there? Try another angle, or type the name above.</p>}
    </section>
  )
}

// Colours most parts come in, most common first: shown as big named buttons so picking is one tap.
const COMMON = [0, 15, 71, 72, 4, 1, 14, 19, 70, 2, 25, 28, 320, 272, 47, 288]

type PickerProps = { part: Part; catalog: Catalog; owned: Line[]; hint?: Color; remove?: boolean; onBack: () => void; onDone: () => void }

function Picker({ part, catalog, owned, hint, remove: startRemove, onBack, onDone }: PickerProps) {
  const ownedQty = new Map(owned.map(l => [l.color, l.qty]))
  const all = useMemo(() => [...catalog.colors.values()].sort(byShade), [catalog])
  const known = useMemo(() => part.colors.map(id => catalog.colors.get(id)!).filter(Boolean).sort(byShade), [part, catalog])
  const families = useMemo(() => FAMILIES.filter(f => all.some(c => info(c).family === f)), [all])
  const [remove, setRemove] = useState(!!startRemove && owned.length > 0)
  const [more, setMore] = useState(false)
  const [tab, setTab] = useState<'part' | Family>(known.length ? 'part' : 'Reds')
  const [color, setColor] = useState<number | undefined>(owned.length === 1 ? owned[0].color : hint?.id)
  const [count, setCount] = useState(1)
  const [touched, setTouched] = useState(false) // the first +5 sets the count instead of adding to 1
  const [keep, setKeep] = useState(false)
  const picked = color === undefined ? undefined : catalog.colors.get(color)
  const have = picked ? (ownedQty.get(picked.id) ?? 0) : 0
  const max = remove ? have : 99999
  const change = (f: (c: number) => number) => (setCount(c => Math.max(0, Math.min(max, f(c)))), setTouched(true))
  const ready = !!picked && count > 0 && count <= max

  // Quick picks: colours you own first, then common colours this part comes in (or any common colour).
  const quick = useMemo(() => {
    const ids = [...owned.map(l => l.color)]
    const fits = part.colors.length ? COMMON.filter(id => part.colors.includes(id)) : COMMON
    for (const id of fits) if (!ids.includes(id) && ids.length < 8) ids.push(id)
    if (color !== undefined && !ids.includes(color)) ids.unshift(color)
    return ids.map(id => catalog.colors.get(id)).filter(c => !!c)
  }, [owned, part, catalog, color])
  const choices = remove ? owned.map(l => catalog.colors.get(l.color)).filter(c => !!c) : quick
  const shown = tab === 'part' ? known : all.filter(c => info(c).family === tab)

  const save = async () => {
    if (!ready) return
    const ev = await logPiece(part.num, picked.id, remove ? -count : count)
    showToast(`${remove ? 'Removed' : 'Added'} ${count} × ${part.label}, ${picked.name}`, { label: 'Undo', run: () => void undo(ev) })
    if (keep) {
      setColor(undefined)
      setCount(1)
      setTouched(false)
    } else onDone()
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
    } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && t.getAttribute('role') === 'radio') {
      e.preventDefault()
      const list = [...t.parentElement!.querySelectorAll<HTMLElement>('[role=radio]')]
      const next = list[Math.max(0, Math.min(list.length - 1, list.indexOf(t) + (e.key === 'ArrowRight' ? 1 : -1)))]
      next?.focus()
      next?.click()
    }
  }

  const swatch = (c: Color, named: boolean) => (
    <button
      key={c.id}
      data-cid={c.id}
      role="radio"
      aria-checked={color === c.id}
      aria-label={c.name}
      title={c.name}
      tabIndex={color === c.id ? 0 : -1}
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
        <PartImg part={part} color={picked} size={64} />
        <span className="meta">
          <span className="nm big">{part.label}</span>
          <span className="sub"><span className="mono">{part.num}</span>{owned.length ? ` · you have ${owned.reduce((n, l) => n + l.qty, 0)}` : ''}</span>
        </span>
        <button className="tlink" onClick={onBack}>Change</button>
      </div>

      <div className="seg wide" role="radiogroup" aria-label="Add or remove">
        <button role="radio" aria-checked={!remove} onClick={() => setRemove(false)}>Add</button>
        <button role="radio" aria-checked={remove} disabled={!owned.length} onClick={() => (setRemove(true), setColor(owned.length === 1 ? owned[0].color : owned.some(l => l.color === color) ? color : undefined))}>Remove</button>
      </div>

      {hint && !remove && color !== hint.id && (
        <button className="suggest" onClick={() => setColor(hint.id)}>
          <Dot color={hint} size={14} /> Photo looks like <b>{hint.name}</b><span className="tlink">Use</span>
        </button>
      )}
      <h3 className="label">{remove ? 'Colour to remove from' : owned.length ? 'Your colours and common ones' : 'Common colours'}</h3>
      <div className="tiles" role="radiogroup" aria-label="Colour">{choices.map(c => swatch(c, true))}</div>

      {!remove && (more ? (
        <>
          <div className="chips scroll-x more" role="tablist" aria-label="Colour group">
            {known.length > 0 && (
              <button role="tab" aria-selected={tab === 'part'} className="chip" onClick={() => setTab('part')}>This part · {known.length}</button>
            )}
            {families.map(f => (
              <button key={f} role="tab" aria-selected={tab === f} className="chip" onClick={() => setTab(f)}>{f}</button>
            ))}
          </div>
          <div className={tab === 'part' ? 'swatches' : 'tiles'} role="radiogroup" aria-label="All colours">
            {shown.map(c => swatch(c, tab !== 'part'))}
          </div>
        </>
      ) : (
        <button className="morebtn" onClick={() => setMore(true)}>More colours{known.length ? ` (${known.length} for this part)` : ''}</button>
      ))}

      <div className="dock">
        <div className="countrow">
          <button className="btn" onClick={() => change(n => n - 1)} aria-label="Minus one"><Icon name="minus" size={20} /></button>
          <input
            inputMode="numeric"
            aria-label="Count"
            value={count}
            onFocus={e => e.target.select()}
            onChange={e => change(() => Number(e.target.value.replace(/\D/g, '')) || 0)}
          />
          <button className="btn" onClick={() => change(n => n + 1)} aria-label="Plus one"><Icon name="plus" size={20} /></button>
          {(remove ? [have] : [5, 10]).filter(n => n > 0).map(n => (
            <button key={n} className="btn small" onClick={() => change(c => (remove ? n : touched ? c + n : n))}>{remove ? 'All' : `+${n}`}</button>
          ))}
        </div>
        <button className={remove ? 'primary danger-bg' : 'primary'} disabled={!ready} onClick={save}>
          {!picked ? 'Pick a colour' : !ready ? (remove && count > have ? `You have ${have}` : 'Set a count') : `${remove ? 'Remove' : 'Add'} ${count} ${picked.name}`}
        </button>
        <label className="check">
          <input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} />
          Stay on this part after saving
        </label>
      </div>
    </div>
  )
}
