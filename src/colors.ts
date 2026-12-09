// Groups LEGO colours into families so shades of the same hue sit together, light to dark.
import type { Color } from './catalog'

export const FAMILIES = ['Reds', 'Oranges', 'Yellows', 'Greens', 'Blues', 'Purples', 'Pinks', 'Browns', 'Neutrals', 'Trans', 'Special'] as const
export type Family = (typeof FAMILIES)[number]

const SPECIAL = /pearl|metal|chrome|glitter|speckle|glow|satin|opal|flat silver|gold|silver|copper|bronze|iridescent|magnet|modulex/i

function hsl(rgb: string) {
  const n = parseInt(rgb, 16)
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  let h = 0
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: h * 60, s, l }
}

const cache = new Map<number, { family: Family; l: number; h: number }>()

export function info(c: Color) {
  let v = cache.get(c.id)
  if (v) return v
  const { h, s, l } = hsl(c.rgb)
  const name = c.name.toLowerCase()
  const family: Family = c.trans || name.startsWith('trans')
    ? 'Trans'
    : SPECIAL.test(name)
      ? 'Special'
      : s < 0.16 || /gray|grey|black|white/.test(name)
        ? 'Neutrals'
        : /brown|tan|nougat|rust|earth/.test(name) || (h >= 15 && h < 50 && l < 0.45) || (h >= 20 && h < 50 && s < 0.45)
          ? 'Browns'
          : /pink|coral|magenta/.test(name) || h >= 320 || (h < 10 && l > 0.7)
            ? 'Pinks'
            : h < 15 || h >= 345
              ? 'Reds'
              : h < 40
                ? 'Oranges'
                : h < 70
                  ? 'Yellows'
                  : h < 170
                    ? 'Greens'
                    : h < 250
                      ? 'Blues'
                      : 'Purples'
  v = { family, l, h }
  cache.set(c.id, v)
  return v
}

// Family order first, then lightest to darkest inside a family.
export const byShade = (a: Color, b: Color) => {
  const x = info(a), y = info(b)
  return FAMILIES.indexOf(x.family) - FAMILIES.indexOf(y.family) || y.l - x.l || x.h - y.h
}
