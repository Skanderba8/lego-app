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
  sync: 'M20 12a8 8 0 0 1-14 5.7M4 12a8 8 0 0 1 14-5.7M18 2.5v4h-4M6 21.5v-4h4',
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

// Bottom sheet on phones, side sheet on tablets.
// open=false plays the exit animation, then onClosed unmounts it, so Back, Esc, the scrim, the X and a swipe
// all close the same way. Swipe down on the handle, or anywhere once the content is scrolled to the top.
export function Sheet({ open, label, onClose, onClosed, children, id }: {
  open: boolean
  label: string
  onClose: () => void
  onClosed: () => void
  children: ReactNode
  id: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const phone = () => !matchMedia('(min-width: 600px)').matches

  // Exit: slide out from wherever the sheet is (also mid-drag), then unmount.
  useEffect(() => {
    const el = ref.current, l = layer.current
    if (open) {
      el?.style.removeProperty('transform')
      el?.style.removeProperty('transition')
      l?.classList.remove('closing')
      l?.style.removeProperty('--dim')
      return
    }
    if (!el || !l || reduce.matches) return void onClosed()
    el.style.transition = 'transform .24s cubic-bezier(.4, 0, 1, 1)'
    el.style.transform = phone() ? 'translateY(105%)' : 'translateX(110%)'
    l.classList.add('closing')
    const t = setTimeout(onClosed, 240)
    return () => clearTimeout(t)
  }, [open, onClosed])

  // A new page inside the sheet starts at the top.
  useEffect(() => { body.current?.scrollTo({ top: 0 }) }, [id]) // braces: scrollTo may return a promise

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [onClose])

  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
    // The page behind must not scroll while the sheet is up.
    document.documentElement.classList.add('locked')
    // Keep the sheet above the on-screen keyboard.
    const vv = visualViewport
    const fit = () => {
      if (!vv || !layer.current) return
      layer.current.style.setProperty('--kb', `${Math.max(0, innerHeight - vv.height - vv.offsetTop)}px`)
    }
    vv?.addEventListener('resize', fit)
    vv?.addEventListener('scroll', fit)
    return () => {
      document.documentElement.classList.remove('locked')
      vv?.removeEventListener('resize', fit)
      vv?.removeEventListener('scroll', fit)
    }
  }, [])

  // Swipe to dismiss (touch). Non-passive so a downward pull at the top moves the sheet instead of the page.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let y0 = 0, t0 = 0, dy = 0, drag = false, armed = false
    const start = (e: TouchEvent) => {
      if (!phone() || e.touches.length > 1) return
      const t = e.target as HTMLElement
      armed = !!t.closest('.grab') || ((body.current?.scrollTop ?? 0) <= 0 && !t.closest('input, select, textarea, .scroll-x'))
      y0 = e.touches[0].clientY
      t0 = performance.now()
      dy = 0
      drag = false
    }
    const move = (e: TouchEvent) => {
      if (!armed) return
      dy = e.touches[0].clientY - y0
      if (!drag && dy > 6) {
        drag = true
        el.style.transition = 'none'
      }
      if (!drag) return
      if (dy < 0) return (el.style.transform = '')
      e.preventDefault()
      el.style.transform = `translateY(${dy}px)`
      layer.current?.style.setProperty('--dim', String(Math.max(0, 1 - dy / 400)))
    }
    const end = () => {
      if (!drag) return
      drag = armed = false
      const fast = dy / (performance.now() - t0) > 0.5
      if (dy > 110 || (fast && dy > 30)) return onClose()
      el.style.transition = 'transform .3s cubic-bezier(.32, .72, 0, 1)'
      el.style.transform = ''
      layer.current?.style.removeProperty('--dim')
    }
    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', end)
    return () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', end)
    }
  }, [onClose])

  return (
    <div ref={layer} className="layer">
      <div className="scrim" onClick={onClose} />
      <div ref={ref} className="sheet glass" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        <div className="grab">
          <i />
          <button className="iconbtn" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
        </div>
        <div ref={body} className="sheet-body">{children}</div>
      </div>
    </div>
  )
}
