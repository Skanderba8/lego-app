// Prints top search results and the most used parts against the built catalog:
// node --experimental-strip-types scripts/search-check.mjs
import { readFileSync } from 'node:fs'
import { makePart, search } from '../src/catalog.ts'

const raw = JSON.parse(readFileSync('public/catalog.json', 'utf8'))
const cat = { parts: raw.parts.map(([num, name, c, img, colors, uses]) => makePart(num, name, c, img, colors, uses)) }
for (const q of ['2x4 brick', '3001', 'slope 45 2x1', 'tile 1x2', 'plate 1 x 1 round', 'technic pin', 'hinge', 'jumper', 'cheese', 'axle', 'bracket', 'round 1x1', 'clip']) {
  const t = performance.now()
  const r = search(cat, q, 5)
  console.log(`${q.padEnd(18)} ${(performance.now() - t).toFixed(1)}ms  ${r.map(p => `${p.num} ${p.label}`).join(' | ')}`)
}
const cats = new Map(raw.cats)
console.log('\nMost used parts:')
for (const p of [...cat.parts].sort((a, b) => b.uses - a.uses).slice(0, Number(process.env.TOP ?? 60)))
  console.log(`${p.uses}\t${p.num}\t${cats.get(p.cat)}\t${p.label}\t${p.name}\t${p.img}`)
