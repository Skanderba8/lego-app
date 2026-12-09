// Inventory exports: a rich CSV (one row per part + colour, for spreadsheets and AI build ideas)
// and Rebrickable's parts-list CSV (import it there to see which sets and MOCs you can build).
import type { Catalog } from './catalog'
import { info } from './colors.ts' // .ts so the node test can load it
import type { Line } from './db'

type Extra = {
  pc: Record<string, string | [string, string]>
  base: Record<string, string>
  similar: Record<string, string[]>
  material: Record<string, string>
}

// Separate file, fetched only here, so startup stays light. Exports still work without it.
async function loadExtra(): Promise<Extra | undefined> {
  try {
    const r = await fetch('/catalog-extra.json')
    return r.ok ? await r.json() : undefined
  } catch {
    return undefined
  }
}

const cell = (v: string | number) => {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const csv = (rows: (string | number)[][]) => rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n'

// "Brick 2 x 4" -> "2 x 4", "Brick 1 x 2 x 5" -> "1 x 2 x 5"
const size = (name: string) => name.match(/\d+(?:\/\d+)?(?: x \d+(?:\/\d+)?)+/)?.[0] ?? ''

export const RICH_COLUMNS = [
  'part_num', 'name', 'category', 'size', 'material',
  'color_id', 'color_name', 'color_family', 'color_rgb', 'is_trans',
  'quantity', 'element_id', 'base_part', 'similar_parts',
  'image_url', 'part_image_url', 'rebrickable_url', 'last_logged',
]

export async function richCsv(owned: Line[], cat?: Catalog) {
  const extra = await loadExtra()
  const rows = owned.map(l => {
    const p = cat?.byNum.get(l.part)
    const c = cat?.colors.get(l.color)
    const pc = extra?.pc[`${l.part}|${l.color}`]
    const [el, img] = typeof pc === 'string' ? [pc, ''] : (pc ?? ['', '-'])
    const base = 'https://cdn.rebrickable.com/media/'
    const image = img === '' ? `${base}parts/elements/${el}.jpg` : img === 'L' ? `${base}parts/ldraw/${l.color}/${l.part}.png` : img !== '-' ? base + img : ''
    return [
      l.part, p?.name ?? '', p ? (cat?.cats.get(p.cat) ?? '') : '', p ? size(p.name) : '', extra?.material[l.part] ?? (extra ? 'Plastic' : ''),
      l.color, c?.name ?? '', c ? info(c).family : '', c ? `#${c.rgb}` : '', c ? (c.trans ? 'yes' : 'no') : '',
      l.qty, el, extra?.base[l.part] ?? '', extra?.similar[l.part]?.join(' ') ?? '',
      image, p?.img ?? '', p ? `https://rebrickable.com/parts/${encodeURIComponent(l.part)}/` : '', new Date(l.last).toISOString().slice(0, 10),
    ]
  })
  rows.sort((a, b) => String(a[2]).localeCompare(String(b[2])) || String(a[1]).localeCompare(String(b[1])) || Number(a[5]) - Number(b[5]))
  return '\ufeff' + csv([RICH_COLUMNS, ...rows]) // BOM so Excel reads names like "45°" correctly
}

export const rebrickableCsv = (owned: Line[]) => csv([['Part', 'Color', 'Quantity'], ...owned.map(l => [l.part, l.color, l.qty])])

export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
