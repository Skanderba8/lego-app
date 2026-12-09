// Photo lookup for one part via Brickognize (free, no key, CORS-enabled, so no proxy).
// Brickognize uses BrickLink part numbers and colour names; we map both onto the Rebrickable catalog.
import { normalize, search, type Catalog, type Color, type Part } from './catalog'

const API = 'https://api.brickognize.com/predict/parts/?predict_color=true&top_k_items=8&min_similarity_items=0.2'

export type Match = { id: string; name: string; score: number; img: string; part?: Part; guess?: boolean }
export type PhotoResult = { matches: Match[]; color?: Color }

type Raw = { items: { id: string; name: string; score: number; img_url: string }[]; colors?: { name: string; score: number }[] }

// Phone photos are several MB; 1024 px is plenty for recognition and uploads fast on mobile data.
async function shrink(file: File, max = 1024): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => undefined)
  if (!bmp) return file
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k)
  c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return new Promise(r => c.toBlob(b => r(b ?? file), 'image/jpeg', 0.88))
}

// BrickLink and Rebrickable share most part numbers. Otherwise try the base mould (3062b -> 3062),
// or a lettered variant (3069 -> 3069b), then the best catalog hit for the BrickLink name, which the user still confirms by eye.
function toPart(cat: Catalog, id: string, name: string): Pick<Match, 'part' | 'guess'> {
  const base = id.replace(/[a-z]+$/i, '')
  const part = [id, base, ...'abcd'.split('').map(l => base + l)].map(n => cat.byNum.get(n)).find(p => !!p)
  return part ? { part } : { part: search(cat, name, 1)[0], guess: true }
}

export async function identify(file: File, cat: Catalog): Promise<PhotoResult> {
  const body = new FormData()
  body.append('query_image', await shrink(file), 'part.jpg')
  const r = await fetch(API, { method: 'POST', body }).catch(() => {
    throw new Error('Could not reach the photo service. Check your connection.')
  })
  if (!r.ok) throw new Error(`Photo service error (HTTP ${r.status}). Try again in a moment.`)
  const raw: Raw = await r.json()
  const seen = new Set<string>()
  const matches = raw.items
    .map(i => ({ id: i.id, name: i.name, score: i.score, img: i.img_url, ...toPart(cat, i.id, i.name) }))
    .filter(m => !m.part || (!seen.has(m.part.num) && seen.add(m.part.num)))
  // Colour is a hint only: offered when confident, never picked for the user.
  const top = raw.colors?.[0]
  const color = top && top.score >= 0.5 ? [...cat.colors.values()].find(c => normalize(c.name) === normalize(top.name)) : undefined
  return { matches, color }
}
