/**
 * The letter and its sun are drawn in 64 units, then centered in a 32-unit square.
 */
export const BOX_SIZE = 32
export const GRID = 2 * BOX_SIZE
export const VIEW_BOX = `0 0 ${BOX_SIZE} ${BOX_SIZE}`
export const TRANSFORM = 'scale(.5) translate(-3.5 0)'
export const SMALL = 16
export const RAYS = { step: 30, needle: 38, side: 24 } as const
const INK = { dark: '#f2f1ee', light: '#1a1a1a' }
const SUNLIGHT = '#e8c840'

export const LETTER =
  'M9.2 12C9.2 5.8 16.5 2 25.5 2C31 2 34.2 3.2 33.4 6L24.7 38C21.7 49 31 54.4 47 54' +
  'C54 53.5 59 49.5 62 43C61.5 55 54 62 45 62C34 62 27 55 18 55C14 55 11 56.5 8.5 59' +
  'C11.5 54 13 45 15.5 35L22.3 10C22.8 7 16.4 5.4 16.4 12' +
  'A3.6 3.6 0 0 1 9.2 12Z'

export const SUN = 'M30 48.5A11 11 0 0 1 52 48.5Z'
export const NEEDLE = 'M60.4 16.9A1 1 0 0 0 58.67 15.9L47.28 33.02A2.3 2.3 0 1 0 51.26 35.32Z'

export const SIDES =
  'M41.98 25.11A1 1 0 0 0 40.02 25.11L38.74 31.66A2.3 2.3 0 1 0 43.26 31.66Z' +
  'M61.75 37.66A1 1 0 0 0 60.77 35.96L54.45 38.13A2.3 2.3 0 1 0 56.71 42.04Z'

/**
 * The sun and rays have an ink edge on the light ground alone.
 */
export function symbolPaths(scheme: keyof typeof INK, size?: number): Record<string, string>[] {
  const ink = INK[scheme]
  const gold: Record<string, string> = { fill: SUNLIGHT }

  if (scheme === 'light') {
    Object.assign(gold, {
      stroke: ink,
      'stroke-width': '1',
      'stroke-linejoin': 'round',
      'paint-order': 'stroke'
    })
  }

  return [
    { d: LETTER, fill: ink },
    { ...gold, d: NEEDLE },
    ...(size !== undefined && size <= SMALL ? [] : [{ ...gold, class: 'side-rays', d: SIDES }]),
    { ...gold, d: SUN }
  ]
}
