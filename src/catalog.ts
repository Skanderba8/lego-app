// The catalog ships as /catalog.json with each deploy; the service worker precaches it for offline use.

export type Color = { id: number; name: string; rgb: string; trans: boolean }
export type Part = { num: string; name: string; cat: number; img: string; colors: number[]; key: string }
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
  parts: [string, string, number, string, number[]][]
}

// "Brick 2 x 4" -> "brick 2x4", so "2x4 brick", "2 x 4" and "2x4" all match.
export const normalize = (s: string) =>
  s.toLowerCase().replace(/(\d)\s*x\s*(?=\d)/g, '$1x').replace(/[^a-z0-9x.°/]+/g, ' ').trim()

let loading: Promise<Catalog> | undefined

export function loadCatalog() {
  loading ??= fetch('/catalog.json')
    .then(r => {
      if (!r.ok) throw new Error(`Catalog not available (HTTP ${r.status})`)
      return r.json() as Promise<Raw>
    })
    .then(raw => {
      const parts: Part[] = raw.parts.map(([num, name, cat, img, colors]) => ({
        num,
        name,
        cat,
        img: img ? raw.imgBase + img : '',
        colors,
        key: normalize(`${name} ${num}`),
      }))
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

// Every query word must appear in the part's name or number. Exact part numbers rank first,
// then parts you logged recently, then names that start with the query, then parts that exist in many colors (common parts), then shorter names.
export function search(cat: Pick<Catalog, 'parts'>, query: string, limit = 40, recent: string[] = []): Part[] {
  const q = normalize(query)
  if (!q) return []
  const words = q.split(' ')
  const hits: { p: Part; score: number }[] = []
  for (const p of cat.parts) {
    if (!words.every(w => p.key.includes(w))) continue
    const num = p.num.toLowerCase()
    let score = 0
    if (num === q) score += 1000
    else if (num.startsWith(q)) score += 500
    if (recent.includes(p.num)) score += 300
    if (p.key.startsWith(q)) score += 200
    score += Math.min(p.colors.length, 60) * 2
    score -= p.name.length / 4
    hits.push({ p, score })
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit).map(h => h.p)
}

