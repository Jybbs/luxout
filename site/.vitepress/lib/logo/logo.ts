import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { noop } from '@vueuse/core'
import { type VNode, cloneVNode, h } from 'vue'

import { BOX_SIZE, SMALL, TRANSFORM, VIEW_BOX, symbolPaths } from '../../../../src/ui/public/symbol.ts'
import { Faces, MONO } from '../cards/faces.ts'
import { pageOpening } from '../config/pages.ts'
import { SVG_NAMESPACE } from '../daylight/svg.ts'
import { tenth } from '../daylight/tenth.ts'
import { type Scheme, Tokens } from '../theme/tokens.ts'
import { FONT_FILES } from '../type/typeface.ts'
import { CONSTRUCTION, type Construction } from './construction.ts'
import * as wordmark from './wordmark.ts'

export type Asset = (typeof ASSETS)[number]

export type Form = (typeof FORMS)[number]

/**
 * The faces the lockup sets its tagline in and the tagline it sets, the
 * paragraph opening the site's front page.
 */
interface Lettering {
  faces: Faces
  tagline: string
}

/**
 * The color the letters above the horizon take, the scheme's ink where it is
 * left out, the color filling the drawing's box beneath it, the box left bare
 * where it is left out, and the text every id a drawing defines opens on.
 */
interface Paint {
  above?: string
  ground?: string
  prefix?: string
}

export const ASSETS = ['header', 'lockup', 'mark', 'title'] as const

/**
 * The assets the site also serves drawn on their scheme's ground.
 */
export const FORMS = ['mark', 'title'] as const

/**
 * Combines the lettered symbol with the outlined title and tagline.
 */
export class Logo {
  readonly #construction: Construction
  readonly #lettering: Lettering
  readonly #tokens: Tokens
  readonly #word: wordmark.Wordmark

  /**
   * Reads Bodoni Moda, the faces, and the theme's tokens from beneath `root`,
   * the site's `.vitepress` directory, and the tagline from the front page
   * beside it.
   */
  static async read(root: URL, construction: Construction = CONSTRUCTION): Promise<Logo> {
    const [font, faces, tokens] = await Promise.all([
      readFile(new URL(FONT_FILES.display, root)),
      Faces.read(root),
      Tokens.read(root)
    ])
    const tagline = readTagline(root)

    return new Logo(tokens, wordmark.measure(font, construction), construction, { faces, tagline })
  }

  constructor(tokens: Tokens, word: wordmark.Wordmark, construction: Construction, lettering: Lettering) {
    this.#construction = construction
    this.#lettering = lettering
    this.#tokens = tokens
    this.#word = word
  }

  /**
   * Reads the depth of the title's horizon below its top, its height, its ink's
   * two ends, its sun's radius, and the width of its horizon's line, each as a
   * share of the title's width.
   */
  get shares(): { height: number; horizon: number; left: number; line: number; right: number; sun: number } {
    const { ascent, descent, ink, sun, width } = this.#word

    const margin = this.#margin
    const across = width + 2 * margin

    return {
      height: (ascent - descent + 2 * margin) / across,
      horizon: (ascent + margin - sun.cy) / across,
      left: (ink.left + margin) / across,
      line: this.#stroke / across,
      right: (ink.right + margin) / across,
      sun: sun.r / across
    }
  }

  get #margin(): number {
    return Math.round(this.#word.size * this.#construction.frame)
  }

  get #stroke(): number {
    return Math.round(this.#word.size * this.#construction.horizon.stroke)
  }

  /**
   * Draws `form` in `scheme` over a box filled with the color the scheme's
   * `--color-ground` holds, so the drawing reads the same on any page behind it.
   */
  grounded(form: Form, scheme: Scheme): VNode {
    const paint = { ground: this.#tokens.color('--color-ground', scheme) }

    return form === 'mark' ? this.#mark(scheme, paint.ground) : this.#title(scheme, paint)
  }

  /**
   * Places a 32 px symbol beside the title at the navigation bar's height.
   */
  header(scheme: Scheme): VNode {
    const height = 48
    const size = 32
    const width = height / this.shares.height

    return h('svg', { viewBox: `0 0 ${size + width} ${height}`, xmlns: SVG_NAMESPACE }, [
      markAt(scheme, 0, (height - size) / 2, size),
      cloneVNode(this.title(scheme), { height, width, x: size })
    ])
  }

  /**
   * Draws the title for the front page's hero in `scheme`, its letters above
   * the horizon in `currentColor` so the page sets them against the sky behind
   * them, and every id it defines opening on `scheme`, so the two schemes'
   * drawings share a page.
   */
  hero(scheme: Scheme): VNode {
    return this.#title(scheme, { above: 'currentColor', prefix: `${scheme}-` })
  }

  /**
   * Spaces the capitals across the symbol and title, cropping from the higher
   * of the symbol and the title's glow to half an em below the tagline.
   */
  lockup(scheme: Scheme): VNode {
    const { glow, ink, lockup, word } = this.#construction
    const { faces, tagline } = this.#lettering
    const shares = this.shares

    const left = shares.left * lockup.width
    const right = shares.right * lockup.width
    const horizon = shares.horizon * lockup.width
    const baseline = horizon + shares.sun * lockup.below * lockup.width
    const symbolTop = horizon - 60
    const titleLeft = left + 112
    const width = this.#titleWidth(titleLeft, right)
    const top = Math.floor(Math.min(symbolTop, horizon - shares.sun * glow.radius * width))
    const height = Math.ceil(baseline + lockup.size / 2) - top
    const capitals = tagline.toUpperCase().replace(/\.$/, '')
    const plain = faces.set(MONO, lockup.size, capitals).ink
    const track = (right - left - plain.right + plain.left) / (capitals.length - 1)

    return h(
      'svg',
      {
        'aria-label': `${word}. ${tagline}`,
        height: height,
        role: 'img',
        viewBox: `0 ${top} ${lockup.width} ${height}`,
        width: lockup.width,
        xmlns: SVG_NAMESPACE
      },
      [
        markAt(scheme, left, symbolTop, 92),
        this.titleAcross(titleLeft, right, scheme, horizon),
        faces.say(
          capitals,
          { ...MONO, track },
          {
            fill: this.#tokens.resolve(ink[scheme], scheme),
            size: lockup.size,
            x: left,
            y: baseline
          }
        )
      ]
    )
  }

  /**
   * Draws the symbol as a standalone image, including the browser tab.
   */
  mark(scheme: Scheme): VNode {
    return this.#mark(scheme)
  }

  /**
   * Draws the word on a horizon running from its first letter's left edge to
   * its last letter's right edge, framed past its width, ascent, and descent.
   */
  title(scheme: Scheme): VNode {
    return this.#title(scheme)
  }

  /**
   * Draws the title inside a larger drawing, its ink running from `left` to
   * `right` and its horizon on `y`, all in that drawing's units.
   */
  titleAcross(left: number, right: number, scheme: Scheme, y: number): VNode {
    const shares = this.shares
    const across = this.#titleWidth(left, right)

    return cloneVNode(this.title(scheme), {
      height: tenth(shares.height * across),
      width: tenth(across),
      x: tenth(left - shares.left * across),
      y: tenth(y - shares.horizon * across)
    })
  }

  #mark(scheme: Scheme, ground?: string): VNode {
    const small = `@media (max-width:${SMALL}px){.side-rays{display:none}}`

    return h('svg', { viewBox: VIEW_BOX, xmlns: SVG_NAMESPACE }, [
      ...(ground ? [h('rect', { fill: ground, height: BOX_SIZE, width: BOX_SIZE, x: 0, y: 0 })] : []),
      h('style', { innerHTML: small }),
      symbolGroup(scheme)
    ])
  }

  #title(scheme: Scheme, { above, ground, prefix = '' }: Paint = {}): VNode {
    const { below, glow, ink, sun, horizon } = this.#construction
    const { ascent, descent, glyphs, ink: bounds, width } = this.#word
    const { cx, cy, r } = this.#word.sun
    const margin = this.#margin
    const bottom = descent - margin
    const top = ascent + margin
    const left = -margin
    const right = width + margin
    const colors = { ink: this.#tokens.resolve(ink[scheme], scheme), sun: this.#tokens.resolve(sun, scheme) }
    const url = (id: string) => `url(#${prefix}${id})`
    const radius = Math.round(r * glow.radius)
    const opening = Math.round(r * horizon.gap)
    const stroke = this.#stroke
    const edge = Math.round(cy - stroke / 2)
    const letters = (fill: (glyph: wordmark.Glyph) => string | void) =>
      glyphs.map(glyph => h('path', { d: glyph.d, fill: fill(glyph), transform: `translate(${glyph.x})` }))
    const across = right - left
    const sunlit = letters(glyph => (glyph.sun ? colors.sun : undefined))
    const dimmed = letters(noop)

    return h('svg', { viewBox: `${left} ${-top} ${across} ${top - bottom}`, xmlns: SVG_NAMESPACE }, [
      ...(ground ? [h('rect', { fill: ground, height: top - bottom, width: across, x: left, y: -top })] : []),
      h('defs', [
        h('clipPath', { id: `${prefix}sky` }, [
          h('rect', { height: top - cy, width: across, x: left, y: cy })
        ]),
        h('clipPath', { id: `${prefix}land` }, [
          h('rect', { height: cy - bottom, width: across, x: left, y: bottom })
        ]),
        h(
          'radialGradient',
          { cx, cy, gradientUnits: 'userSpaceOnUse', id: `${prefix}glow`, r: radius },
          glow.stops.map(({ offset, opacity }) =>
            h('stop', { offset, 'stop-color': colors.sun, 'stop-opacity': opacity })
          )
        )
      ]),
      h('g', { transform: 'scale(1 -1)' }, [
        h('circle', { 'clip-path': url('sky'), cx, cy, fill: url('glow'), r: radius }),
        h('g', { 'clip-path': url('sky'), fill: above ?? colors.ink }, sunlit),
        h('g', { 'clip-path': url('land'), fill: colors.ink, 'fill-opacity': below[scheme] }, dimmed),
        h('g', { fill: colors.ink, 'fill-opacity': horizon.opacity }, [
          h('rect', { height: stroke, width: cx - opening - bounds.left, x: bounds.left, y: edge }),
          h('rect', { height: stroke, width: bounds.right - cx - opening, x: cx + opening, y: edge })
        ])
      ])
    ])
  }

  #titleWidth(left: number, right: number): number {
    const shares = this.shares

    return (right - left) / (shares.right - shares.left)
  }
}

function symbolGroup(scheme: Scheme, size?: number): VNode {
  return h(
    'g',
    { transform: TRANSFORM },
    symbolPaths(scheme, size).map(attributes => h('path', attributes))
  )
}

/**
 * Places the symbol in a larger drawing, with its own square viewport.
 */
export function markAt(scheme: Scheme, x: number, y: number, size: number): VNode {
  return h('svg', { height: size, viewBox: VIEW_BOX, width: size, x, y }, [symbolGroup(scheme, size)])
}

/**
 * Names the address the site serves `asset` at in `scheme`, beneath its public
 * directory.
 */
export function addressOf(asset: Asset, scheme: Scheme): string {
  return `/logo/${asset}-${scheme}.svg`
}

/**
 * Names the address the site serves `form` at in `scheme` drawn on the
 * scheme's ground, beneath its public directory.
 */
export function groundedAddressOf(form: Form, scheme: Scheme): string {
  return `/logo/${form}-${scheme}-ground.svg`
}

/**
 * Reads the tagline, the paragraph opening the front page beside `root`, the
 * site's `.vitepress` directory.
 */
export function readTagline(root: URL): string {
  return pageOpening(fileURLToPath(new URL('../index.md', root)))
}
