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
