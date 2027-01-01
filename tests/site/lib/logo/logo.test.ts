import { globSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { Resvg } from '@resvg/resvg-js'
import { wcagContrast } from 'culori'
import { Window } from 'happy-dom'
import { parse } from 'postcss'
import { describe, expect, it } from 'vitest'
import type { VNode } from 'vue'
import { renderToString } from 'vue/server-renderer'

import { LETTER, NEEDLE, SIDES, SUN } from '../../../../src/ui/public/symbol.ts'
import { colorsOf } from '../../../../site/.vitepress/lib/identity/identity.ts'
import {
  ASSETS,
  FORMS,
  Logo,
  addressOf,
  groundedAddressOf,
  markAt
} from '../../../../site/.vitepress/lib/logo/logo.ts'
import { SCHEMES, Tokens } from '../../../../site/.vitepress/lib/theme/tokens.ts'
import { site, vitepress } from '../../common/paths.ts'

const forms = ASSETS.flatMap(asset => SCHEMES.map(scheme => ({ asset, scheme })))
const grounded = FORMS.flatMap(form => SCHEMES.map(scheme => ({ form, scheme })))
const sizes = SCHEMES.flatMap(scheme => [12, 16, 17].map(size => ({ scheme, size })))
const pairs = forms.filter(({ asset }) => asset === 'header' || asset === 'lockup')
const [upper, right] = SIDES.split(/(?=M)/)
const shapes = [
  { name: 'sun', outline: SUN },
  { name: 'long ray', outline: NEEDLE },
  { name: 'upper short ray', outline: upper! },
  { name: 'right short ray', outline: right! }
]
const logo = await Logo.read(vitepress)
const tokens = await Tokens.read(vitepress)
const palette = colorsOf(tokens)

it('declares each outline only in the shared symbol module', async () => {
  const cwd = join(site, '..')
  const paths = globSync(['src/**/*.ts', 'site/.vitepress/{lib,theme}/**/*.{ts,tsx}'], { cwd })
  const sources = await Promise.all(
    paths.map(async path => ({
      path,
      text: await readFile(join(cwd, path), 'utf8')
    }))
  )

  for (const outline of [LETTER, NEEDLE, SIDES, SUN]) {
    expect(
      sources.filter(source => source.text.includes(outline.slice(0, 24))).map(source => source.path)
    ).toEqual([join('src', 'ui', 'public', 'symbol.ts')])
  }
})

it('uses the outlined o only within the complete wordmark in every shipped SVG', async () => {
  const title = await renderToString(logo.title('light'))
  const outlines = [...title.matchAll(/<path d="([^"]+)"/g)].map(([, d]) => d!)
  const sun = outlines['Luxout'.indexOf('o')]!
  const paths = globSync('**/*.svg', { cwd: site })
  const isolated = []

  expect(paths).toContain(join('public', 'logo', 'mark-light.svg'))
  expect(sun).toBeDefined()
  for (const path of paths) {
    const svg = await readFile(join(site, path), 'utf8')

    if (svg.includes(sun) && outlines.some(d => !svg.includes(d))) isolated.push(path)
  }

  expect(isolated).toEqual([])
})

it.each(sizes)(
  'includes side rays only above 16 px in the embedded $scheme symbol at $size px',
  async ({ scheme, size }) => {
    const drawing = await renderToString(markAt(scheme, 0, 0, size))
    const svg = new new Window().DOMParser().parseFromString(drawing, 'image/svg+xml')

    expect(svg.querySelectorAll('.side-rays')).toHaveLength(size > 16 ? 1 : 0)
    expect(svg.querySelectorAll('path')).toHaveLength(size > 16 ? 4 : 3)
  }
)

describe('the tracked logo files', () => {
  it.for(forms)(
    'hold the $scheme $asset as the construction draws it',
    async ({ asset, scheme }, { expect }) => {
      await expect(`${await renderToString(logo[asset](scheme))}\n`).toMatchFileSnapshot(
        join(site, 'public', addressOf(asset, scheme))
      )
    }
  )

  it.for(grounded)('hold the $scheme $form drawn on its ground', async ({ form, scheme }, { expect }) => {
    await expect(`${await renderToString(logo.grounded(form, scheme))}\n`).toMatchFileSnapshot(
      join(site, 'public', groundedAddressOf(form, scheme))
    )
  })
})

it.for(grounded)(
  'fills the $scheme $form’s whole box with its ground, leaving the plain form bare',
  ({ form, scheme }) => {
    const drawing = logo.grounded(form, scheme)
    const [ground] = drawing.children as VNode[]
    const { x, y, width, height } = ground!.props!

    expect([ground!.type, ground!.props!.fill]).toEqual(['rect', tokens.color('--color-ground', scheme)])
    expect(`${x} ${y} ${width} ${height}`).toBe(drawing.props!.viewBox)
    expect((logo[form](scheme).children as VNode[]).some(child => child.type === 'rect')).toBe(false)
  }
)

it.each(SCHEMES)('gives the letter and sun at least 3:1 contrast on the %s ground', async scheme => {
  const markup = await renderToString(logo.mark(scheme))
  const svg = new new Window().DOMParser().parseFromString(markup, 'image/svg+xml').documentElement
  const paths = [...svg.querySelectorAll('path')]
  const ink = tokens.color(scheme === 'light' ? '--luxout-dark' : '--luxout-ground', scheme)

  expect(paths).toHaveLength(4)
  for (const path of paths) {
    const edge = path.getAttribute('stroke') ?? path.getAttribute('fill')
    const swatch = palette.find(color => color.hex === edge)!

    expect(swatch.contrast[scheme]).toBeGreaterThanOrEqual(3)
  }
  expect(paths[0]!.getAttribute('fill')).toBe(ink)
  for (const path of paths.slice(1)) {
    expect(path.getAttribute('fill')).toBe(tokens.color('--luxout-primary', scheme))
    expect(path.getAttribute('stroke')).toBe(scheme === 'light' ? ink : null)
  }
  expect(svg.querySelector('circle, rect, line, radialGradient, clipPath')).toBeNull()
})

it.each(shapes)(
  'darkens four in five of the light $name’s outline pixels at 32 px past the fill’s contrast on the ground',
  async ({ outline }) => {
    const markup = await renderToString(logo.mark('light'))
    const paths = markup.match(/<path [^>]*><\/path>/g)!
    const path = paths.find(element => element.includes(outline))!.replace(/ d="[^"]*"/, ` d="${outline}"`)
    const drawing = markup.replace(paths.join(''), path)
    const ground = tokens.color('--color-ground', 'light')
    const fitTo = { mode: 'width', value: 32 } as const
    const bare = new Resvg(drawing.replace(/ stroke="[^"]*"/, ''), { fitTo }).render().pixels
    const edged = new Resvg(drawing, { background: ground, fitTo }).render().pixels
    const rim = Array.from({ length: bare.length / 4 }, (_, pixel) => 4 * pixel).filter(
      at => bare[at + 3]! > 0 && bare[at + 3]! < 255
    )
    const floor = wcagContrast(ground, tokens.color('--luxout-primary', 'light'))
    const darker = rim.filter(at => {
      const [r, g, b] = [...edged.subarray(at, at + 3)].map(channel => channel / 255)

      return wcagContrast(ground, { b: b!, g: g!, mode: 'rgb', r: r! }) > floor
    })

    expect(rim.length).toBeGreaterThan(0)
    expect(darker.length / rim.length).toBeGreaterThanOrEqual(0.8)
  }
)

it.each(SCHEMES)('hides just the side rays at 16 px and below in the %s image', async scheme => {
  const svg = new new Window().DOMParser().parseFromString(
    await renderToString(logo.mark(scheme)),
    'image/svg+xml'
  )
  const sheet = parse(svg.querySelector('style')!.textContent!)
  const hidden: string[][] = []

  sheet.walkDecls('display', declaration => {
    const rule = declaration.parent!

    if (rule.type === 'rule' && declaration.value === 'none') {
      const media = rule.parent

      hidden.push([media?.type === 'atrule' ? media.params : '', rule.selector])
    }
  })
  expect(hidden).toEqual([['(max-width:16px)', '.side-rays']])
  expect(svg.querySelectorAll('.side-rays')).toHaveLength(1)
})

it.each(pairs)('pairs the $scheme symbol with the title in the $asset', async ({ asset, scheme }) => {
  const markup = await renderToString(logo[asset](scheme))

  expect(markup).toContain('class="side-rays"')
  expect(markup).toContain('id="sky"')
})

it('crops the lockup at the top of the glow in the placed title', async () => {
  const drawing = await renderToString(logo.lockup('light'))
  const svg = new new Window().DOMParser().parseFromString(drawing, 'image/svg+xml').documentElement
  const glow = svg.querySelector('circle')!
  const title = glow.closest('svg')!
  const [, y, width] = title.getAttribute('viewBox')!.split(' ').map(Number)
  const scale = Number(title.getAttribute('width')) / width!
  const top = -Number(glow.getAttribute('cy')) - Number(glow.getAttribute('r'))
  const placed = Number(title.getAttribute('y')) + (top - y!) * scale

  expect(Number(svg.getAttribute('viewBox')!.split(' ')[1])).toBe(Math.floor(placed))
})

it('places the title in a larger drawing, its height following the span its ink covers', () => {
  const narrow = logo.titleAcross(60, 360, 'dark', 164).props!
  const wide = logo.titleAcross(60, 660, 'dark', 164).props!

  expect(wide.height / narrow.height).toBeCloseTo(2, 1)
  expect(wide.x).toBeLessThan(60)
  expect(wide.y).toBeLessThan(164)
})

it.each(SCHEMES)('inks the %s hero’s letters above the horizon in the page’s color', async scheme => {
  const hero = await renderToString(logo.hero(scheme))

  expect(hero).toContain('fill="currentColor"')
  expect(await renderToString(logo.title(scheme))).not.toContain('currentColor')
})

it.each(SCHEMES)('opens every id and reference in the %s hero on the scheme', async scheme => {
  const hero = await renderToString(logo.hero(scheme))
  const ids = [...hero.matchAll(/id="([^"]+)"|url\(#([^)]+)\)/g)].map(([, id, url]) => id ?? url)

  expect(ids).not.toHaveLength(0)
  expect(ids.filter(id => !id!.startsWith(`${scheme}-`))).toEqual([])
})

it('gives the title’s parts as shares of its width, the horizon below its top', () => {
  const { height, horizon, left, right, sun } = logo.shares

  expect(left).toBeLessThan(right)
  expect(right).toBeLessThan(1)
  expect(horizon).toBeLessThan(height)
  expect(sun).toBeGreaterThan(0)
  expect(sun).toBeLessThan(height / 2)
})
