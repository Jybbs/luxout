import { type VNode, h } from 'vue'

import { symbolPaths } from '../../../../src/ui/public/symbol.ts'
import type { Faces, Voice } from '../cards/faces.ts'
import { SVG_NAMESPACE } from '../daylight/svg.ts'
import type { Scheme } from '../theme/tokens.ts'

/**
 * Source Serif 4 in thousandths of an em, weighted to match the L's stem.
 * The pen positions keep the same average gap as the font's o and u.
 */
const FACE: Voice = { axes: { opsz: 32, wght: 600.649166 }, face: 'serif' }
const LETTERS = [
  ['u', 643.582],
  ['x', 1212.038],
  ['u', 2269.059],
  ['t', 2850.059]
] as const
const SCALE = 11.6
const PAD = 16
const TOP = 680 + PAD
const WIDTH = 3182.059 + 2 * PAD
const HEIGHT = TOP + 22 + PAD
const BASE = 140.6 // The height of the L's half sun above the baseline
const RING = { left: 130.682, right: 337.307, roof: 444, x: 1763.059 }
const radius = (RING.right - RING.left) / 2 - 1

/**
 * The horizon, ink bounds, line thickness, and sun radius as fractions of
 * the front page title's width.
 */
export const HERO_SHARES = {
  horizon: (TOP - BASE) / WIDTH,
  left: PAD / WIDTH,
  line: 11 / WIDTH,
  right: 1 - PAD / WIDTH,
  sun: radius / WIDTH
}

/**
 * Places the L at the start of the name, and clips the setting sun inside
 * the o at the level of the L's half sun. Only the ink below the line stays
 * in the page's color as the sky changes.
 */
export function heroTitle(faces: Faces, scheme: Scheme): VNode {
  const [letter, ...gold] = symbolPaths('light')
  const ring = faces.set(FACE, 1000, 'o')
  const name = `${scheme}-name`
  const land = `${scheme}-ground`
  const disc = `${scheme}-sun`
  const mark = `translate(-98.6 -703.2) scale(${SCALE})`
  const at = `translate(${RING.x} 0) scale(1 -1)`
  const width = RING.right - RING.left

  return h('svg', { viewBox: `-${PAD} -${TOP} ${WIDTH} ${HEIGHT}`, xmlns: SVG_NAMESPACE }, [
    h('defs', [
      h('clipPath', { id: land }, [h('rect', { height: HEIGHT, width: WIDTH, x: -PAD, y: -BASE })]),
      h('clipPath', { id: disc }, [
        h('rect', { height: ring.ink.top - BASE, width: ring.ink.right - ring.ink.left, y: BASE })
      ]),
      h('g', { id: name }, [
        h('path', { d: letter!.d, transform: mark }),
        ...LETTERS.map(([text, x]) =>
          h('path', { d: faces.set(FACE, 1000, text).d, transform: `translate(${x} 0) scale(1 -1)` })
        ),
        h('g', { transform: at }, [
          h('rect', { height: 30, width: width + 16, x: RING.left - 8, y: BASE - 30 }),
          h('path', { d: ring.d, 'fill-rule': 'evenodd', transform: `translate(${-ring.ink.left})` })
        ])
      ])
    ]),
    h('use', { fill: 'currentColor', href: `#${name}` }),
    h('use', { 'clip-path': `url(#${land})`, fill: symbolPaths(scheme)[0]!.fill, href: `#${name}` }),
    h(
      'g',
      { transform: mark },
      gold.map(path => h('path', path))
    ),
    h('g', { transform: at }, [
      h('g', { 'clip-path': `url(#${disc})` }, [
        h('circle', {
          class: 'front-setting-sun',
          cx: RING.left + width / 2,
          cy: BASE,
          fill: gold[0]!.fill,
          'paint-order': 'stroke',
          r: radius,
          'stroke-width': SCALE,
          style: { '--front-drop': `${RING.roof - BASE - radius - 10}px` }
        })
      ])
    ])
  ])
}
