// Short, everyday names for Rebrickable's catalog names. The full name stays in Part.name.
// "Plate Special 1 x 2 with 1 Stud with Groove and Inside Stud Holder (Jumper)" -> "Jumper plate 1 x 2"
// "Brick Sloped 30° 1 x 1 x 2/3 (Cheese Slope)" -> "Cheese slope 1 x 1"

const SIZE = /\d+(?:\/\d+)?(?: x \d+(?: \d)?(?:\/\d+)?)+/

const PREFIX: [RegExp, string][] = [
  [/^Brick Sloped Inverted /, 'Inverted slope '],
  [/^Brick Sloped /, 'Slope '],
  [/^Brick Curved Inverted /, 'Inverted curved brick '],
  [/^Brick Curved /, 'Curved brick '],
  [/^Brick Wedged, Curved /, 'Curved wedge brick '],
  [/^Brick Wedged /, 'Wedge brick '],
  [/^Brick Arch /, 'Arch '],
  [/^(Plate|Tile|Brick) (?:Special )?Round /, 'Round $1 '],
  [/^(Plate|Tile|Brick) Special /, '$1 '],
]

const NOISE = [
  / with (?:Bottom )?Groove(?= |,|$)/,
  / without Groove/,
  / Lengthwise/,
  / and Center Slots|, 2 Center Slots/,
  / with Solid Stud/,
  / Type \d+/,
  / with Center Sprue Mark/,
  / - Updated Version/,
]

const MOULD = /version|type|ovoid|opening|underside|sprue|support|bottom|edges|gap|complete|plain|style|wall|ring|clip|corner|stud holes|tube|rib|cross/i

// Words that keep their capital letter in sentence case.
const KEEP = new Set(['Technic', 'Duplo', 'Primo', 'Quatro', 'Minifig', 'Bionicle', 'Lego', 'LEGO', 'Belville', 'Fabuland', 'Scala', 'Znap', 'Clikits', 'Galidor', 'Ninjago', 'Star', 'Wars', 'Harry', 'Potter'])
const sentence = (s: string) =>
  s.split(' ').map((w, i) => (i === 0 || KEEP.has(w) || /\d|[A-Z].*[A-Z]/.test(w) ? w : w.toLowerCase())).join(' ')

export function label(name: string) {
  let s = name
  const size = s.match(SIZE)?.[0] ?? ''
  if (/\(Jumper(?: Plate)?\)/.test(s)) return `Jumper plate ${size}`.trim()
  if (/\(Cheese Slope\)/.test(s)) return `Cheese slope ${size.split(' x ').slice(0, 2).join(' x ')}`
  const printed = /\b(?:print|pattern|sticker)\b/i.test(s)
  for (const [re, to] of PREFIX) s = s.replace(re, to)
  for (const re of NOISE) s = s.replace(re, '')
  s = s.replace(/ with Friction Ridges/g, ' with friction').replace(/ without Friction Ridges/g, ' without friction')
  // Bracket notes: keep the ones that tell parts apart ("[Side Handle Closed Ends]"), drop mould details.
  s = s.replace(/ \[([^\]]*)\]/g, (_, t: string) => (MOULD.test(t) ? '' : `, ${t}`))
  s = s.replace(/ \(\+[^)]*\)/g, '').replace(/ \(([^)]*)\)/g, ', $1')
  s = s.replace(/\s+/g, ' ').replace(/ ,/g, ',').replace(/,+/g, ',').trim()
  return printed ? s : sentence(s)
}
