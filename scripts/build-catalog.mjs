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
  await rows('parts.csv.gz', r => parts.set(r.part_num, { name: r.name, cat: Number(r.part_cat_id), img: '', colors: new Set() }))

  const addColor = (p, c, img) => {
    const part = parts.get(p), id = Number(c)
    if (!part || SKIP_COLORS.has(id)) return
    part.colors.add(id)
    if (!part.img && img?.startsWith(IMG_PREFIX)) part.img = img.slice(IMG_PREFIX.length)
  }
  await rows('inventory_parts.csv.gz', r => addColor(r.part_num, r.color_id, r.img_url))
  await rows('elements.csv.gz', r => addColor(r.part_num, r.color_id))

  const list = [...parts].map(([num, p]) => [num, p.name, p.cat, p.img, [...p.colors].sort((a, b) => a - b)])
  return { version: new Date().toISOString().slice(0, 10), imgBase: IMG_PREFIX, colors, cats, parts: list }
}

try {
  const catalog = await build()
  mkdirSync('public', { recursive: true })
  writeFileSync(OUT, JSON.stringify(catalog))
  console.log(`catalog ${catalog.version}: ${catalog.parts.length} parts, ${catalog.colors.length} colors, ${catalog.cats.length} categories`)
} catch (err) {
  if (existsSync(OUT) && !process.env.CI) console.warn(`catalog not rebuilt (${err.message}); keeping existing ${OUT}`)
  else { console.error(`catalog build failed: ${err.message}`); process.exit(1) }
}
