import { label } from './names.ts'

// The catalog ships as /catalog.json with each deploy; the service worker precaches it for offline use.

export type Color = { id: number; name: string; rgb: string; trans: boolean }
// name: Rebrickable's full name. label: short everyday name for display. uses: how many sets include it.
export type Part = { num: string; name: string; label: string; cat: number; img: string; colors: number[]; uses: number; key: string }
export type Catalog = {
  version: string
  parts: Part[]
  colors: Map<number, Color>
  cats: Map<number, string>
  byNum: Map<string, Part>
}

type Raw = {
  version: string
  imgBase: string
  colors: [number, string, string, number][]
  cats: [number, string][]
  parts: [string, string, number, string, number[], number?][]
}

// "Brick 2 x 4" -> "brick 2x4", so "2x4 brick", "2 x 4" and "2x4" all match.
export const normalize = (s: string) =>
  s.toLowerCase().replace(/(\d)\s*x\s*(?=\d)/g, '$1x').replace(/[^a-z0-9x.°/]+/g, ' ').trim()

export function makePart(num: string, name: string, cat: number, img: string, colors: number[], uses = 0): Part {
  const l = label(name)
  return { num, name, label: l, cat, img, colors, uses, key: normalize(`${l} ${name} ${num}`) }
}

let loading: Promise<Catalog> | undefined

// Streams the file so the app can show real progress (bytes received; compressed responses carry no total).
async function fetchRaw(onBytes?: (n: number) => void): Promise<Raw> {
  const r = await fetch('/catalog.json')
  if (!r.ok) throw new Error(`Catalog not available (HTTP ${r.status})`)
  if (!r.body || !onBytes) return r.json()
  const reader = r.body.getReader(), chunks: Uint8Array[] = []
  let n = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    onBytes((n += value.length))
  }
  return JSON.parse(await new Blob(chunks as BlobPart[]).text())
}

export function loadCatalog(onBytes?: (n: number) => void) {
  loading ??= fetchRaw(onBytes)
    .then(raw => {
      const parts: Part[] = raw.parts.map(([num, name, cat, img, colors, uses = 0]) => makePart(num, name, cat, img ? raw.imgBase + img : '', colors, uses))
      return {
        version: raw.version,
        colors: new Map(raw.colors.map(([id, name, rgb, t]) => [id, { id, name, rgb, trans: t === 1 }])),
        cats: new Map(raw.cats),
        parts,
        byNum: new Map(parts.map(p => [p.num, p])),
      }
    })
  loading.catch(() => (loading = undefined))
  return loading
}

// Printed, stickered and patterned variants sink below the plain part.
const printed = (p: Part) => /(?:pr|pat|pb)\d/.test(p.num) || /\b(?:print|pattern|sticker)/i.test(p.name)

// Every query word must appear in the part's names or number. Ranking: exact part number, then parts you
// logged recently, then how many sets use the part (common parts first), then names that start with the
// query, then shorter names. Prints rank last.
export function search(cat: Pick<Catalog, 'parts'>, query: string, limit = 40, recent: string[] = []): Part[] {
  const q = normalize(query)
  if (!q) return []
  const words = q.split(' ')
  const hits: { p: Part; score: number }[] = []
  for (const p of cat.parts) {
    if (!words.every(w => p.key.includes(w))) continue
    const num = p.num.toLowerCase()
    const lab = normalize(p.label)
    let score = 0
    if (num === q) score += 1000
    else if (num.startsWith(q)) score += 300
    if (recent.includes(p.num)) score += 300
    score += Math.log2(p.uses + 1) * 40
    if (lab === q || lab.startsWith(`${q} `)) score += 150
    else if (` ${lab} `.includes(` ${q} `)) score += 60
    if (printed(p)) score -= 400
    score -= p.label.length / 3
    hits.push({ p, score })
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit).map(h => h.p)
}

// The parts builders use most, for browsing before typing.
export const popular = (cat: Pick<Catalog, 'parts'>, n = 30) =>
  cat.parts.filter(p => p.uses > 0 && !printed(p)).sort((a, b) => b.uses - a.uses).slice(0, n)
