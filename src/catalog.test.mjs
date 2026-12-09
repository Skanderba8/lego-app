// Quick check of normalize/search ranking: node --experimental-strip-types src/catalog.test.mjs
import assert from 'node:assert/strict'
import { normalize, search } from './catalog.ts'

assert.equal(normalize('Brick 2 x 4'), 'brick 2x4')
assert.equal(normalize('2X4  brick'), '2x4 brick')
const mk = (num, name, colors) => ({ num, name, cat: 11, img: '', colors, key: normalize(`${name} ${num}`) })
const cat = { parts: [
  mk('3001', 'Brick 2 x 4', [0, 1, 2, 3, 4, 5]),
  mk('3001pr0001', 'Brick 2 x 4 with Print', [1]),
  mk('2456', 'Brick 2 x 6', [1, 2]),
  mk('3010', 'Brick 1 x 4', [1, 2, 3]),
] }
assert.deepEqual(search(cat, '2x4 brick').map(p => p.num), ['3001', '3001pr0001'])
assert.deepEqual(search(cat, '3001').map(p => p.num)[0], '3001')
assert.deepEqual(search(cat, 'brick 1 x 4').map(p => p.num), ['3010'])
console.log('catalog search ok')

const { summarize } = await import('./db.ts')
const ev = (part, color, delta, at) => ({ id: String(at), part, color, delta, device: 'd', at, synced: 0 })
const s = summarize([ev('3001', 4, 10, 1), ev('3001', 4, 5, 2), ev('3003', 15, 3, 3), ev('3003', 15, -3, 4), ev('3001', 0, 2, 5)])
assert.equal(s.pieces, 17)
assert.equal(s.uniqueParts, 1)
assert.deepEqual(s.owned.map(l => `${l.part}/${l.color}=${l.qty}`), ['3001/0=2', '3001/4=15'])
assert.deepEqual(s.recent, ['3001', '3003'])
console.log('inventory summary ok')

const { richCsv, rebrickableCsv } = await import('./export.ts')
globalThis.fetch = async () => ({ ok: true, json: async () => ({ pc: { '3001|4': '300121', '3040b|4': ['304026', '-'] }, base: {}, similar: { '3040b': ['3040a'] }, material: {} }) })
const cat2 = {
  byNum: new Map([['3001', { num: '3001', name: 'Brick 2 x 4', cat: 11, img: 'https://x/3001.jpg' }], ['3040b', { num: '3040b', name: 'Slope 45° 2 x 1, with Holder', cat: 20, img: '' }]]),
  colors: new Map([[4, { id: 4, name: 'Red', rgb: 'C91A09', trans: false }]]),
  cats: new Map([[11, 'Bricks'], [20, 'Bricks Sloped']]),
}
const out = (await richCsv([{ part: '3001', color: 4, qty: 15, last: 0 }, { part: '3040b', color: 4, qty: 2, last: 0 }], cat2)).slice(1).split('\r\n')
assert.equal(out[1], '3001,Brick 2 x 4,Bricks,2 x 4,Plastic,4,Red,Reds,#C91A09,no,15,300121,,,https://cdn.rebrickable.com/media/parts/elements/300121.jpg,https://x/3001.jpg,https://rebrickable.com/parts/3001/,1970-01-01')
assert.equal(out[2], '3040b,"Slope 45° 2 x 1, with Holder",Bricks Sloped,2 x 1,Plastic,4,Red,Reds,#C91A09,no,2,304026,,3040a,,,https://rebrickable.com/parts/3040b/,1970-01-01')
assert.equal(rebrickableCsv([{ part: '3001', color: 4, qty: 15, last: 0 }]), 'Part,Color,Quantity\r\n3001,4,15\r\n')
console.log('export ok')
