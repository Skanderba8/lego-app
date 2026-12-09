import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import type { Color, Part } from './catalog'
import { colorInfo, useExtra } from './extra'

export function useMedia(query: string) {
  const [match, setMatch] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const m = matchMedia(query)
    const on = () => setMatch(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [query])
  return match
}

export function useOnline() {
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

const paths = {
  parts: 'M3 9h18v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM6.5 9V6.5h4V9m3 0V6.5h4V9',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1.4-3.8 4.4-6 8-6s6.6 2.2 8 6',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  close: 'M6 6l12 12M18 6 6 18',
  back: 'M15 5l-7 7 7 7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  minus: 'M5 12h14',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  camera: 'M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
}
export function Icon({ name, size = 22 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}

// Photo of the part in the given colour when known, else the catalog photo, else a drawn plate.
// Photos sit on a light card with multiply blending, so white photo backgrounds disappear in both themes.
// Press and hold an image to see it big. One hold at a time, so plain module state is enough.
type Zoomed = { srcs: string[]; title?: string; sub?: string }
let zoomed: Zoomed | undefined
const zl = new Set<() => void>()
const zemit = () => zl.forEach(l => l())
let holdTimer = 0, held = false, x0 = 0, y0 = 0
export function hold(z: Zoomed | undefined) {
  if (!z?.srcs.length) return {}
  const stop = () => clearTimeout(holdTimer)
  return {
    onPointerDown: (e: RPointerEvent) => {
      held = false
      x0 = e.clientX
      y0 = e.clientY
      stop()
      holdTimer = window.setTimeout(() => {
        held = true
        navigator.vibrate?.(8)
        zoomed = z
        zemit()
      }, 380)
    },
    onPointerMove: (e: RPointerEvent) => Math.hypot(e.clientX - x0, e.clientY - y0) > 10 && stop(),
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    // The tap that ends a hold must not also open the row underneath.
    onClickCapture: (e: { preventDefault: () => void; stopPropagation: () => void }) => {
      if (held) {
        e.preventDefault()
        e.stopPropagation()
        held = false
      }
    },
  }
}
export function Zoom() {
  const z = useSyncExternalStore(l => (zl.add(l), () => zl.delete(l)), () => zoomed)
  useEffect(() => {
    if (!z) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      zoomed = undefined
      zemit()
    }
    addEventListener('keydown', key, true)
    return () => removeEventListener('keydown', key, true)
  }, [z])
  if (!z) return null
  return (
    <div className="zoom" role="dialog" aria-label={z.title ?? 'Image'} onClick={() => ((zoomed = undefined), zemit())}>
      <figure>
        <div className="imgs">{z.srcs.map(s => <img key={s} src={s} alt="" />)}</div>
        {(z.title || z.sub) && <figcaption><b>{z.title}</b>{z.sub}</figcaption>}
      </figure>
    </div>
  )
}

export function PartImg({ part, color, size = 52 }: { part?: Part; color?: Color; size?: number }) {
  const extra = useExtra()
  const srcs = [part && color ? colorInfo(extra, part.num, color.id)[1] : '', part?.img ?? ''].filter(Boolean)
  const [failed, setFailed] = useState<string[]>([])
  const src = srcs.find(s => !failed.includes(s))
  return (
    <span className={src ? 'pimg photo' : 'pimg'} style={{ width: size, height: size }} {...hold(src ? { srcs: [src], title: part?.label, sub: [part?.num, color?.name].filter(Boolean).join(' · ') } : undefined)}>
      {src ? (
        <img key={src} src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(f => [...f, src])} />
      ) : (
        <svg viewBox="0 0 40 40" width="70%" height="70%" aria-hidden="true">
          <rect x="4" y="7" width="32" height="30" rx="4" fill={color ? `#${color.rgb}` : 'currentColor'} opacity={color ? 1 : 0.25} />
          <rect x="4.5" y="4.5" width="31" height="29" rx="4" fill={color ? `#${color.rgb}` : 'currentColor'} opacity={color ? 1 : 0.3} stroke="rgb(0 0 0 / .14)" />
          {[12, 28].flatMap(x => [12, 26].map(y => <circle key={`${x}${y}`} cx={x} cy={y} r="4.5" fill="#fff" opacity=".22" />))}
        </svg>
      )}
    </span>
  )
}

export const Dot = ({ color, size = 10 }: { color?: Color; size?: number }) => (
  <i className={color?.trans ? 'cdot trans' : 'cdot'} style={{ width: size, height: size, background: color ? `#${color.rgb}` : 'transparent' }} />
)

// One toast at a time, with an optional action such as Undo.
type Toast = { id: number; text: string; action?: { label: string; run: () => void } }
let toast: Toast | undefined
const tl = new Set<() => void>()
const emit = () => tl.forEach(l => l())
export function showToast(text: string, action?: Toast['action']) {
  toast = { id: Date.now(), text, action }
  emit()
}
export function Toasts() {
  const t = useSyncExternalStore(l => (tl.add(l), () => tl.delete(l)), () => toast)
  useEffect(() => {
    if (!t) return
    const id = setTimeout(() => { if (toast?.id === t.id) { toast = undefined; emit() } }, 6000)
    return () => clearTimeout(id)
  }, [t])
  if (!t) return null
  return (
    <div className="toast glass" role="status" key={t.id}>
      <span>{t.text}</span>
      {t.action && (
        <button className="tlink" onClick={() => { t.action!.run(); toast = undefined; emit() }}>{t.action.label}</button>
      )}
    </div>
  )
}

const reduce = matchMedia('(prefers-reduced-motion: reduce)')

// Bottom sheet on phones, side sheet on tablets. Drag the top edge down or press Esc to close.
export function Sheet({ label, onClose, children, tall }: { label: string; onClose: () => void; children: ReactNode; tall?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [closing, setClosing] = useState(false)
  const close = () => {
    if (closing) return
    setClosing(true)
    setTimeout(onClose, reduce.matches ? 0 : 200)
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close()
    addEventListener('keydown', key)
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true })
    return () => removeEventListener('keydown', key)
  })

  const drag = (e: RPointerEvent) => {
    const el = ref.current
    if (!el || matchMedia('(min-width: 600px)').matches) return
    const y0 = e.clientY, t0 = performance.now()
    let dy = 0
    el.style.transition = 'none'
    const move = (m: PointerEvent) => {
      dy = Math.max(0, m.clientY - y0)
      el.style.transform = `translateY(${dy}px)`
    }
    const up = () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      el.style.transition = ''
      el.style.transform = ''
      if (dy > 120 || dy / (performance.now() - t0) > 0.6) close()
    }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
  }

  return (
    <div className={closing ? 'layer closing' : 'layer'}>
      <div className="scrim" onClick={close} />
      <div ref={ref} className={tall ? 'sheet glass tall' : 'sheet glass'} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        <div className="grab" onPointerDown={drag}>
          <i />
          <button className="iconbtn" onClick={close} aria-label="Close"><Icon name="close" size={18} /></button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  )
}
