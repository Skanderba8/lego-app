// Photo lookup via Brickognize (free, no key, CORS-enabled, so no proxy).
// Brickognize identifies one part per image and uses BrickLink part numbers and colour names; we map both onto the Rebrickable catalog.
// For a photo of several parts, findPieces() cuts each piece out on the device and each cut-out is identified on its own.
import { normalize, search, type Catalog, type Color, type Part } from './catalog'
import { byShade } from './colors'

const API = 'https://api.brickognize.com/predict/parts/?predict_color=true&min_similarity_items=0.2&top_k_items='

export type Match = { id: string; name: string; score: number; img: string; part?: Part; guess?: boolean }
export type PhotoResult = { matches: Match[]; color?: Color; colorScore?: number }

type Raw = { items: { id: string; name: string; score: number; img_url: string }[]; colors?: { name: string; score: number }[] }

const canvas = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h })
const toJpeg = (c: HTMLCanvasElement) =>
  new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('Could not read the photo'))), 'image/jpeg', 0.88))
export const readPhoto = (file: Blob) =>
  createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('Could not read that photo. Try a JPEG or PNG.')
  })

// Phone photos are several MB; 1024 px is plenty for recognition and uploads fast on mobile data.
function scaled(bmp: ImageBitmap, max: number) {
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = canvas(Math.round(bmp.width * k), Math.round(bmp.height * k))
  c.getContext('2d', { willReadFrequently: true })!.drawImage(bmp, 0, 0, c.width, c.height)
  return c
}

// BrickLink and Rebrickable share most part numbers. Otherwise try the base mould (3062b -> 3062)
// or a lettered variant (3069 -> 3069b), then the best catalog hit for the BrickLink name, which the user still confirms by eye.
function toPart(cat: Catalog, id: string, name: string): Pick<Match, 'part' | 'guess'> {
  const base = id.replace(/[a-z]+$/i, '')
  const part = [id, base, ...'abcd'.split('').map(l => base + l)].map(n => cat.byNum.get(n)).find(p => !!p)
  return part ? { part } : { part: search(cat, name, 1)[0], guess: true }
}

async function query(img: Blob, cat: Catalog, top: number): Promise<PhotoResult> {
  const body = new FormData()
  body.append('query_image', img, 'part.jpg')
  const r = await fetch(API + top, { method: 'POST', body }).catch(() => {
    throw new Error('Could not reach the photo service. Check your connection.')
  })
  if (!r.ok) throw new Error(`Photo service error (HTTP ${r.status}). Try again in a moment.`)
  const raw: Raw = await r.json()
  const seen = new Set<string>()
  const matches = raw.items
    .map(i => ({ id: i.id, name: i.name, score: i.score, img: i.img_url, ...toPart(cat, i.id, i.name) }))
    .filter(m => !m.part || (!seen.has(m.part.num) && seen.add(m.part.num)))
  const c = raw.colors?.[0]
  const color = c && [...cat.colors.values()].find(x => normalize(x.name) === normalize(c.name))
  return { matches, color, colorScore: color ? c.score : undefined }
}

// One part: colour is a hint only, offered when the service is confident.
export async function identify(bmp: ImageBitmap, cat: Catalog): Promise<PhotoResult> {
  const r = await query(await toJpeg(scaled(bmp, 1024)), cat, 8)
  return (r.colorScore ?? 0) >= 0.5 ? r : { ...r, color: undefined }
}

export type Piece = { cut: HTMLCanvasElement; rgb: [number, number, number] }

const median = (a: number[]) => a.sort((p, q) => p - q)[a.length >> 1] ?? 0

// Finds separate pieces lying apart on a plain background. Works on a small copy of the photo:
// the background colour comes from the border, anything clearly different is a piece,
// and touching pixels are grouped. Pieces that touch each other come out as one.
export function findPieces(bmp: ImageBitmap, limit = 24): Piece[] {
  const small = scaled(bmp, 320)
  const W = small.width, H = small.height, N = W * H
  const px = small.getContext('2d')!.getImageData(0, 0, W, H).data

  // Background: median of the border pixels, and how much it varies (lighting, paper texture).
  const edge: number[] = []
  for (let x = 0; x < W; x++) edge.push(x, W + x, (H - 2) * W + x, (H - 1) * W + x)
  for (let y = 0; y < H; y++) edge.push(y * W, y * W + 1, y * W + W - 2, y * W + W - 1)
  const bg = [0, 1, 2].map(k => median(edge.map(i => px[i * 4 + k])))
  const diff = (i: number) => {
    const d = [0, 1, 2].map(k => px[i * 4 + k] - bg[k])
    const mean = (d[0] + d[1] + d[2]) / 3
    const hue = Math.abs(d[0] - mean) + Math.abs(d[1] - mean) + Math.abs(d[2] - mean)
    // Colour shifts count fully; plain darkening (shadows) counts less than brightening.
    return hue * 1.5 + Math.abs(mean) * (mean < 0 ? 1.5 : 3)
  }
  const cut = Math.max(60, median(edge.map(diff)) * 4)

  const fg = new Uint8Array(N)
  for (let i = 0; i < N; i++) if (diff(i) > cut) fg[i] = 1
  // Close small gaps (studs, glare) so one piece stays one blob.
  const grown = new Uint8Array(N)
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x
      grown[i] = fg[i] | fg[i - 1] | fg[i + 1] | fg[i - W] | fg[i + W]
    }

  // Connected blobs.
  type Blob4 = { x0: number; y0: number; x1: number; y1: number; n: number; px: number[] }
  const seen = new Uint8Array(N), blobs: Blob4[] = [], stack: number[] = []
  for (let s = 0; s < N; s++) {
    if (!grown[s] || seen[s]) continue
    const b: Blob4 = { x0: W, y0: H, x1: 0, y1: 0, n: 0, px: [] }
    seen[s] = 1
    stack.push(s)
    while (stack.length) {
      const i = stack.pop()!, x = i % W, y = (i / W) | 0
      b.n++
      if (fg[i]) b.px.push(i)
      b.x0 = Math.min(b.x0, x)
      b.x1 = Math.max(b.x1, x)
      b.y0 = Math.min(b.y0, y)
      b.y1 = Math.max(b.y1, y)
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1])
        if (j >= 0 && grown[j] && !seen[j]) {
          seen[j] = 1
          stack.push(j)
        }
    }
    blobs.push(b)
  }

  // Drop specks and anything that is basically the whole frame (a close-up of one part, or a busy background).
  const kept = blobs
    .filter(b => b.n > N * 0.0015 && (b.x1 - b.x0) * (b.y1 - b.y0) < N * 0.6)
    .sort((a, b) => b.n - a.n)
    .slice(0, limit)

  const k = bmp.width / W
  return kept.map(b => {
    const pad = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.18 + 2
    const x = Math.max(0, (b.x0 - pad) * k), y = Math.max(0, (b.y0 - pad) * k)
    const w = Math.min(bmp.width - x, (b.x1 - b.x0 + 2 * pad) * k), h = Math.min(bmp.height - y, (b.y1 - b.y0 + 2 * pad) * k)
    const s = Math.min(1, 512 / Math.max(w, h))
    const c = canvas(Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)))
    c.getContext('2d')!.drawImage(bmp, x, y, w, h, 0, 0, c.width, c.height)
    // Typical piece colour: median of its pixels, which ignores glare and shadow edges.
    return { cut: c, rgb: [0, 1, 2].map(ch => median(b.px.map(i => px[i * 4 + ch]))) as Piece['rgb'] }
  })
}

// Nearest catalog colour to a pixel colour, among the colours this part is made in when known.
function nearest(cat: Catalog, part: Part | undefined, [r, g, b]: Piece['rgb']) {
  const all = partColors(cat, part), opaque = all.filter(c => !c.trans)
  let best: Color | undefined, d = Infinity
  for (const c of opaque.length ? opaque : all) {
    const n = parseInt(c.rgb, 16)
    const e = 2 * ((n >> 16) - r) ** 2 + 4 * (((n >> 8) & 255) - g) ** 2 + 3 * ((n & 255) - b) ** 2
    if (e < d) {
      d = e
      best = c
    }
  }
  return best
}

export type Found = { key: string; img: string; matches: Match[]; part?: Part; color?: Color; count: number }

// Identifies every piece (four at a time), then merges identical part + colour into one row with a count.
export async function identifyMany(pieces: Piece[], cat: Catalog, onProgress?: (done: number) => void): Promise<Found[]> {
  const out: Found[] = []
  let done = 0, next = 0, failed = 0
  const work = async () => {
    while (next < pieces.length) {
      const p = pieces[next++]
      const r = await query(await toJpeg(p.cut), cat, 5).catch(() => (failed++, { matches: [] } as PhotoResult))
      const matches = r.matches.filter(m => m.part)
      const part = matches[0]?.part
      // Trust the service's colour when it fits this part, otherwise read it from the pixels.
      const fits = r.color && (r.colorScore ?? 0) >= 0.3 && (!part?.colors.length || part.colors.includes(r.color.id))
      out.push({ key: '', img: p.cut.toDataURL('image/jpeg', 0.7), matches, part, color: fits ? r.color : nearest(cat, part, p.rgb), count: 1 })
      onProgress?.(++done)
    }
  }
  await Promise.all([work(), work(), work(), work()])
  if (failed === pieces.length) throw new Error('Could not reach the photo service. Check your connection.')
  const rows = new Map<string, Found>()
  for (const f of out) {
    const key = f.part ? `${f.part.num}:${f.color?.id}` : `?${rows.size}`
    const row = rows.get(key)
    if (row) row.count++
    else rows.set(key, { ...f, key })
  }
  return [...rows.values()].sort((a, b) => Number(!a.part) - Number(!b.part))
}

export const partColors = (cat: Catalog, part?: Part) =>
  (part?.colors.length ? part.colors.map(id => cat.colors.get(id)!).filter(Boolean) : [...cat.colors.values()]).sort(byShade)
