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
export type Scan = { pieces: Piece[]; marked: string }

const median = (a: number[]) => a.sort((p, q) => p - q)[a.length >> 1] ?? 0

// Connected regions of a mask (4-neighbour). Returns each region's pixel indices.
function regions(mask: Uint8Array, W: number, H: number) {
  const seen = new Uint8Array(W * H), out: number[][] = [], stack: number[] = []
  for (let s = 0; s < W * H; s++) {
    if (!mask[s] || seen[s]) continue
    const r: number[] = []
    seen[s] = 1
    stack.push(s)
    while (stack.length) {
      const i = stack.pop()!, x = i % W
      r.push(i)
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W])
        if (j >= 0 && j < W * H && mask[j] && !seen[j]) {
          seen[j] = 1
          stack.push(j)
        }
    }
    out.push(r)
  }
  return out
}

// 3x3 grow (dilate) or shrink (erode) of a mask.
function morph(m: Uint8Array, W: number, H: number, grow: boolean) {
  const o = new Uint8Array(W * H)
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x
      let any = 0, all = 1
      for (const j of [i, i - 1, i + 1, i - W, i + W, i - W - 1, i - W + 1, i + W - 1, i + W + 1]) {
        any |= m[j]
        all &= m[j]
      }
      o[i] = grow ? any : all
    }
  return o
}

// Otsu's threshold over 0..255 values: the cut that best splits background from pieces.
function otsu(v: Float32Array) {
  const h = new Array(256).fill(0)
  for (const x of v) h[Math.min(255, x | 0)]++
  let sum = 0, sumB = 0, wB = 0, best = 0, cut = 0
  for (let t = 0; t < 256; t++) sum += t * h[t]
  for (let t = 0; t < 256; t++) {
    wB += h[t]
    if (!wB || wB === v.length) continue
    sumB += t * h[t]
    const mB = sumB / wB, mF = (sum - sumB) / (v.length - wB), between = wB * (v.length - wB) * (mB - mF) ** 2
    if (between > best) {
      best = between
      cut = t
    }
  }
  return cut
}

// Finds separate pieces lying apart on a plain surface, on a small copy of the photo:
// 1. Background per area of the photo (handles uneven light), learned from pixels close to the border colour.
// 2. A pixel is a piece where its colour clearly differs; soft shadows count less.
// 3. Touching pixels form pieces; an oversized blob is shrunk step by step to split pieces joined by shadows or a thin contact.
export function findPieces(bmp: ImageBitmap, limit = 30): Scan {
  const small = scaled(bmp, 480)
  const W = small.width, H = small.height, N = W * H
  const px = small.getContext('2d')!.getImageData(0, 0, W, H).data
  const dist = (i: number, c: number[]) => Math.abs(px[i * 4] - c[0]) + Math.abs(px[i * 4 + 1] - c[1]) + Math.abs(px[i * 4 + 2] - c[2])

  const edge: number[] = []
  for (let x = 0; x < W; x += 2) edge.push(x, (H - 1) * W + x)
  for (let y = 0; y < H; y += 2) edge.push(y * W, y * W + W - 1)
  const global = [0, 1, 2].map(k => median(edge.map(i => px[i * 4 + k])))

  // Local background on a grid of cells, from pixels that look like background; empty cells borrow from neighbours.
  const C = 12, GW = Math.ceil(W / C), GH = Math.ceil(H / C)
  const grid: (number[] | undefined)[] = []
  for (let gy = 0; gy < GH; gy++)
    for (let gx = 0; gx < GW; gx++) {
      const ch: number[][] = [[], [], []]
      for (let y = gy * C; y < Math.min(H, gy * C + C); y++)
        for (let x = gx * C; x < Math.min(W, gx * C + C); x++) {
          const i = y * W + x
          if (dist(i, global) < 90) for (let k = 0; k < 3; k++) ch[k].push(px[i * 4 + k])
        }
      grid.push(ch[0].length > C * C * 0.3 ? ch.map(median) : undefined)
    }
  for (let pass = 0; pass < 40 && grid.some(g => !g); pass++)
    grid.forEach((g, i) => {
      if (g) return
      const x = i % GW, y = (i / GW) | 0
      const nb = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < GW && b < GH).map(([a, b]) => grid[b * GW + a]).filter(v => !!v)
      if (nb.length) grid[i] = [0, 1, 2].map(k => nb.reduce((s, v) => s + v![k], 0) / nb.length)
    })
  const bgAt = (x: number, y: number) => {
    const fx = Math.min(GW - 1, Math.max(0, x / C - 0.5)), fy = Math.min(GH - 1, Math.max(0, y / C - 0.5))
    const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(GW - 1, x0 + 1), y1 = Math.min(GH - 1, y0 + 1), tx = fx - x0, ty = fy - y0
    const g = (a: number, b: number) => grid[b * GW + a] ?? global
    return [0, 1, 2].map(k => (g(x0, y0)[k] * (1 - tx) + g(x1, y0)[k] * tx) * (1 - ty) + (g(x0, y1)[k] * (1 - tx) + g(x1, y1)[k] * tx) * ty)
  }

  const diff = new Float32Array(N)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x, bg = bgAt(x, y)
      const d = [0, 1, 2].map(k => px[i * 4 + k] - bg[k])
      const mean = (d[0] + d[1] + d[2]) / 3
      const hue = Math.abs(d[0] - mean) + Math.abs(d[1] - mean) + Math.abs(d[2] - mean)
      // Soft shadows are a mild uniform darkening: plain darkening counts at half up to 60 levels.
      const dark = mean < 0 ? Math.max(0, -mean - 60) * 1.6 + Math.min(-mean, 60) * 0.5 : mean * 2.5
      diff[i] = Math.min(255, hue * 1.4 + dark)
    }
  const noise = median(edge.map(i => diff[i]))
  const cut = Math.min(110, Math.max(36, noise * 4, otsu(diff) * 0.8))
  let fg = new Uint8Array(N)
  for (let i = 0; i < N; i++) fg[i] = diff[i] > cut ? 1 : 0
  fg = morph(morph(fg, W, H, true), W, H, false) // fill studs and glare
  fg = morph(morph(fg, W, H, false), W, H, true) // drop specks and thin threads

  const min = N * 0.0012
  type Box = { px: number[]; x0: number; y0: number; x1: number; y1: number }
  const box = (r: number[], grow = 0): Box => {
    let x0 = W, y0 = H, x1 = 0, y1 = 0
    for (const i of r) {
      const x = i % W, y = (i / W) | 0
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
    return { px: r, x0: Math.max(0, x0 - grow), y0: Math.max(0, y0 - grow), x1: Math.min(W - 1, x1 + grow), y1: Math.min(H - 1, y1 + grow) }
  }
  const blobs = regions(fg, W, H).filter(r => r.length > min)
  // Blobs much bigger than a typical piece are usually pieces joined by shadows or a touch:
  // shrink them until they come apart into sizeable parts, and repeat on each part.
  const typical = median(blobs.map(b => b.length))
  const out: Box[] = []
  const split = (r: number[], grown: number, depth: number) => {
    const b = box(r), fill = r.length / ((b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1))
    if (depth < 5 && (r.length > typical * 1.8 || (fill < 0.45 && r.length > typical))) {
      let m = new Uint8Array(N)
      for (const i of r) m[i] = 1
      for (let step = 1; step <= 8; step++) {
        m = morph(m, W, H, false)
        const big = regions(m, W, H).filter(s => s.length > Math.max(min, r.length * 0.12))
        if (big.length > 1) return big.forEach(s => split(s, grown + step + 1, depth + 1))
        if (!big.length) break
      }
      // Still one blob: pieces really touch. Split by colour, since touching pieces usually differ.
      const parts = byColour(r)
      if (parts.length > 1) return parts.forEach(p => out.push(box(p, grown + 1)))
    }
    out.push(box(r, grown))
  }
  const tone = (i: number) => {
    const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], v = Math.max(r, g, b), d = v - Math.min(r, g, b)
    if (v > 40 && d / v > 0.35) {
      const h = v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4
      return 3 + (Math.round(h * 2) % 12)
    }
    return v < 70 ? 0 : v < 150 ? 1 : 2
  }
  const byColour = (r: number[]) => {
    const groups = new Map<number, number[]>()
    for (const i of r) {
      const t = tone(i)
      if (!groups.has(t)) groups.set(t, [])
      groups.get(t)!.push(i)
    }
    const found: number[][] = []
    for (const g of groups.values()) {
      const m = new Uint8Array(N)
      for (const i of g) m[i] = 1
      found.push(...regions(morph(morph(m, W, H, true), W, H, false), W, H).filter(s => s.length > Math.max(min, r.length * 0.08)))
    }
    // Faces of one piece can land in neighbouring tones: merge parts whose boxes mostly overlap.
    const merged: number[][] = []
    for (const f of found.sort((a, b) => b.length - a.length)) {
      const fb = box(f)
      const host = merged.find(m => {
        const mb = box(m)
        const ox = Math.min(fb.x1, mb.x1) - Math.max(fb.x0, mb.x0), oy = Math.min(fb.y1, mb.y1) - Math.max(fb.y0, mb.y0)
        return ox > 0 && oy > 0 && ox * oy > 0.5 * (fb.x1 - fb.x0) * (fb.y1 - fb.y0)
      })
      if (host) host.push(...f)
      else merged.push(f)
    }
    return merged
  }
  for (const r of blobs) split(r, 0, 0)
  // Edge strength inside a blob: pieces have crisp edges and studs, shadows are smooth.
  const lum = (i: number) => px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11
  const sharp = (b: Box) => {
    const g: number[] = []
    for (let i = 0; i < b.px.length; i += 3) {
      const j = b.px[i]
      if (j > W && j < N - W) g.push(Math.abs(lum(j + 1) - lum(j - 1)) + Math.abs(lum(j + W) - lum(j - W)))
    }
    return g.sort((p, q) => p - q)[Math.floor(g.length * 0.95)] ?? 0
  }
  const ring: number[] = []
  for (let x = 3; x < W - 3; x++) ring.push(3 * W + x, (H - 4) * W + x)
  const flat = sharp(box(ring))
  // Drop near-full-frame blobs, thin leftovers and smooth blobs (shadows).
  const kept = out.filter(b => {
    const a = (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1)
    return a < N * 0.6 && (b.px.length > typical || b.px.length > a * 0.3) && sharp(b) > Math.max(22, flat * 1.3)
  }).sort((a, b) => b.px.length - a.px.length).slice(0, limit)

  // The photo with numbered boxes, so you can see what was found.
  const view = scaled(bmp, 1024), g = view.getContext('2d')!, vk = view.width / W
  g.lineWidth = Math.max(3, view.width / 260)
  g.font = `700 ${Math.round(view.width / 32)}px system-ui, sans-serif`
  const k = bmp.width / W
  const pieces = kept
    .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)
    .map((b, n) => {
      g.strokeStyle = '#E5432A'
      g.strokeRect(b.x0 * vk, b.y0 * vk, (b.x1 - b.x0) * vk, (b.y1 - b.y0) * vk)
      const label = String(n + 1), tw = g.measureText(label).width + 12, th = view.width / 26
      g.fillStyle = '#E5432A'
      g.fillRect(b.x0 * vk, b.y0 * vk - th, tw, th)
      g.fillStyle = '#fff'
      g.fillText(label, b.x0 * vk + 6, b.y0 * vk - th * 0.22)
      const pad = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.15 + 2
      const x = Math.max(0, (b.x0 - pad) * k), y = Math.max(0, (b.y0 - pad) * k)
      const w = Math.min(bmp.width - x, (b.x1 - b.x0 + 2 * pad) * k), h = Math.min(bmp.height - y, (b.y1 - b.y0 + 2 * pad) * k)
      const s = Math.min(1, 512 / Math.max(w, h))
      const c = canvas(Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)))
      c.getContext('2d')!.drawImage(bmp, x, y, w, h, 0, 0, c.width, c.height)
      // Typical piece colour: median of its pixels, which ignores glare and shadow edges.
      return { cut: c, rgb: [0, 1, 2].map(ch => median(b.px.map(i => px[i * 4 + ch]))) as Piece['rgb'] }
    })
  return { pieces, marked: view.toDataURL('image/jpeg', 0.8) }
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

export type Found = { key: string; nums: number[]; img: string; matches: Match[]; part?: Part; color?: Color; count: number }

// Identifies every piece (four at a time), then merges identical part + colour into one row with a count.
export async function identifyMany(pieces: Piece[], cat: Catalog, onProgress?: (done: number) => void): Promise<Found[]> {
  const out: Found[] = []
  let done = 0, next = 0, failed = 0
  const work = async () => {
    while (next < pieces.length) {
      const n = next++, p = pieces[n]
      const r = await query(await toJpeg(p.cut), cat, 5).catch(() => (failed++, { matches: [] } as PhotoResult))
      const matches = r.matches.filter(m => m.part)
      const part = matches[0]?.part
      // Trust the service's colour when it fits this part, otherwise read it from the pixels.
      const fits = r.color && (r.colorScore ?? 0) >= 0.3 && (!part?.colors.length || part.colors.includes(r.color.id))
      out.push({ key: '', nums: [n + 1], img: p.cut.toDataURL('image/jpeg', 0.7), matches, part, color: fits ? r.color : nearest(cat, part, p.rgb), count: 1 })
      onProgress?.(++done)
    }
  }
  await Promise.all([work(), work(), work(), work()])
  if (failed === pieces.length) throw new Error('Could not reach the photo service. Check your connection.')
  const rows = new Map<string, Found>()
  for (const f of out) {
    const key = f.part ? `${f.part.num}:${f.color?.id}` : `?${rows.size}`
    const row = rows.get(key)
    if (!row) rows.set(key, { ...f, key })
    else {
      row.count++
      row.nums.push(f.nums[0])
    }
  }
  for (const r of rows.values()) r.nums.sort((a, b) => a - b)
  return [...rows.values()].sort((a, b) => Number(!a.part) - Number(!b.part) || a.nums[0] - b.nums[0])
}

export const partColors = (cat: Catalog, part?: Part) =>
  (part?.colors.length ? part.colors.map(id => cat.colors.get(id)!).filter(Boolean) : [...cat.colors.values()]).sort(byShade)
