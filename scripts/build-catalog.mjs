// Builds public/catalog.json from Rebrickable's CSV downloads.
// Runs before every production build, so each deploy ships a fresh catalog.
// CATALOG_SRC=<dir> reads local .csv.gz or .csv files instead of downloading (tests, offline dev).
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { createGunzip } from 'node:zlib'
import { createInterface } from 'node:readline'
import { join } from 'node:path'

const BASE = 'https://cdn.rebrickable.com/media/downloads/'
const IMG_PREFIX = 'https://cdn.rebrickable.com/media/'
const OUT = 'public/catalog.json'
const EXTRA = 'public/catalog-extra.json' // only fetched when exporting, so the app's startup file stays small
const SKIP_COLORS = new Set([-1, 9999]) // [Unknown], [No Color/Any Color]
const src = process.env.CATALOG_SRC

async function open(name) {
  if (src) {
    const gz = join(src, name)
    return existsSync(gz) ? createReadStream(gz).pipe(createGunzip()) : createReadStream(gz.replace(/\.gz$/, ''))
  }
  const res = await fetch(BASE + name)
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`)
  return Readable.fromWeb(res.body).pipe(createGunzip())
}

// Minimal RFC 4180 line parser (Rebrickable quotes names that contain commas).
function parseLine(line) {
  const out = []
  let cur = '', q = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++ }
      else if (c === '"') q = false
      else cur += c
    } else if (c === '"') q = true
    else if (c === ',') { out.push(cur); cur = '' }
    else cur += c
  }
  out.push(cur)
  return out
}

async function rows(name, onRow) {
  let head
  for await (const line of createInterface({ input: await open(name), crlfDelay: Infinity })) {
    if (!line) continue
    const cells = parseLine(line)
    if (!head) { head = cells; continue }
    onRow(Object.fromEntries(head.map((h, i) => [h, cells[i]])))
  }
}

async function build() {
  const colors = []
  await rows('colors.csv.gz', r => {
    const id = Number(r.id)
    if (!SKIP_COLORS.has(id)) colors.push([id, r.name, r.rgb, r.is_trans === 'True' || r.is_trans === 't' ? 1 : 0])
  })

  const cats = []
  await rows('part_categories.csv.gz', r => cats.push([Number(r.id), r.name]))

  const parts = new Map() // part_num -> { name, cat, img, colors:Set }
  const material = {} // part_num -> material, only when not plain plastic
  await rows('parts.csv.gz', r => {
    parts.set(r.part_num, { name: r.name, cat: Number(r.part_cat_id), img: '', colors: new Set() })
    if (r.part_material && r.part_material !== 'Plastic') material[r.part_num] = r.part_material
  })

  // Per part+colour extras for the export: LEGO element id and a colour-specific image.
  const pc = {} // "part|color" -> [elementId, img]; img '' = elements/<id>.jpg, 'L' = ldraw/<color>/<part>.png
  const addColor = (p, c, img, el) => {
    const part = parts.get(p), id = Number(c)
    if (!part || SKIP_COLORS.has(id)) return
    part.colors.add(id)
    const path = img?.startsWith(IMG_PREFIX) ? img.slice(IMG_PREFIX.length) : ''
    if (!part.img && path) part.img = path
    const x = (pc[`${p}|${id}`] ??= ['', ''])
    if (el && (!x[0] || Number(el) > Number(x[0]))) x[0] = el // newest element id
    // Rebrickable sometimes reuses another colour's photo; only keep images of this colour.
    const shown = path.match(/^parts\/(?:photos|ldraw)\/(\d+)\//)?.[1]
    if (path && !x[1] && (!shown || Number(shown) === id)) x[1] = path
  }
  // How many set inventories use each part: ranks common parts first in search.
  const uses = new Map()
  const seen = new Set()
  await rows('inventory_parts.csv.gz', r => {
    addColor(r.part_num, r.color_id, r.img_url)
    const k = `${r.inventory_id}|${r.part_num}`
    if (!seen.has(k)) (seen.add(k), uses.set(r.part_num, (uses.get(r.part_num) ?? 0) + 1))
  })
  seen.clear()
  await rows('elements.csv.gz', r => addColor(r.part_num, r.color_id, '', r.element_id))
  for (const [k, x] of Object.entries(pc)) {
    const [p, c] = k.split('|')
    x[0] ||= x[1].match(/^parts\/elements\/(\d+)\.jpg$/)?.[1] ?? ''
    if (!x[0] && !x[1]) { delete pc[k]; continue }
    if (x[1] === `parts/elements/${x[0]}.jpg`) x[1] = ''
    else if (x[1] === `parts/ldraw/${c}/${p}.png`) x[1] = 'L'
    else if (!x[1]) x[1] = '-' // no colour image known
    pc[k] = x[1] ? x : x[0]
  }

  // Default picture: many first photos are white parts on white, so prefer a strong, visible colour.
  const PREF = [4, 1, 71, 2, 72, 25, 14, 0, 19, 28, 70] // red, blue, light bluish gray, green, dark bluish gray, orange, yellow, black, tan, dark tan, reddish brown
  const imgOf = (p, c) => {
    const x = pc[`${p}|${c}`]
    if (x === undefined) return ''
    if (typeof x === 'string') return `parts/elements/${x}.jpg`
    return x[1] === '' ? `parts/elements/${x[0]}.jpg` : x[1] === 'L' ? `parts/ldraw/${c}/${p}.png` : x[1] === '-' ? '' : x[1]
  }
  for (const [num, p] of parts) {
    const c = PREF.find(c => p.colors.has(c) && imgOf(num, c))
    if (c !== undefined) p.img = imgOf(num, c)
  }

  // Printed/patterned parts point to their plain base; molds and alternates are interchangeable.
  const base = {}, similar = {}
  const link = (a, b) => ((similar[a] ??= []).push(b), (similar[b] ??= []).push(a))
  await rows('part_relationships.csv.gz', r => {
    if (r.rel_type === 'P' || r.rel_type === 'T') base[r.child_part_num] ??= r.parent_part_num
    else if (r.rel_type === 'M' || r.rel_type === 'A') link(r.child_part_num, r.parent_part_num)
  })

  const version = new Date().toISOString().slice(0, 10)
  const list = [...parts].map(([num, p]) => [num, p.name, p.cat, p.img, [...p.colors].sort((a, b) => a - b), uses.get(num) ?? 0])
  return [
    { version, imgBase: IMG_PREFIX, colors, cats, parts: list },
    { version, pc, base, similar, material },
  ]
}

try {
  const [catalog, extra] = await build()
  mkdirSync('public', { recursive: true })
  writeFileSync(OUT, JSON.stringify(catalog))
  writeFileSync(EXTRA, JSON.stringify(extra))
  console.log(`catalog ${catalog.version}: ${catalog.parts.length} parts, ${catalog.colors.length} colors, ${catalog.cats.length} categories; extra ${Object.keys(extra.pc).length} part-colours`)
} catch (err) {
  if (existsSync(OUT) && !process.env.CI) console.warn(`catalog not rebuilt (${err.message}); keeping existing ${OUT}`)
  else { console.error(`catalog build failed: ${err.message}`); process.exit(1) }
}
