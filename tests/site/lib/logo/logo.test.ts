import { globSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { Window } from 'happy-dom'
import { parse } from 'postcss'
import { describe, expect, it } from 'vitest'
import type { VNode } from 'vue'
import { renderToString } from 'vue/server-renderer'

import { LETTER, NEEDLE, SIDES, SUN, TRANSFORM, VIEW_BOX } from '../../../../src/ui/public/symbol.ts'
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
const logo = await Logo.read(vitepress)
const tokens = await Tokens.read(vitepress)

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

it.each(SCHEMES)('keeps just the letter, needle, and sun when embedding a 16 px %s symbol', async scheme => {
  const drawing = await renderToString(markAt(scheme, 0, 0, 16))

  expect([...drawing.matchAll(/ d="([^"]+)"/g)].map(([, d]) => d)).toEqual([LETTER, NEEDLE, SUN])
})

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

it.each(SCHEMES)('draws only the letter, needle, side rays, and sun in the %s symbol', async scheme => {
  const markup = await renderToString(logo.mark(scheme))
  const svg = new new Window().DOMParser().parseFromString(markup, 'image/svg+xml').documentElement
  const paths = [...svg.querySelectorAll('path')]
  const ink = tokens.color(scheme === 'light' ? '--luxout-dark' : '--luxout-ground', scheme)

  expect(svg.getAttribute('viewBox')).toBe(VIEW_BOX)
  expect(svg.querySelector('g')!.getAttribute('transform')).toBe(TRANSFORM)
  expect(paths.map(path => path.getAttribute('d'))).toEqual([LETTER, NEEDLE, SIDES, SUN])
  expect(paths[0]!.getAttribute('fill')).toBe(ink)
  for (const path of paths.slice(1)) {
    expect(path.getAttribute('fill')).toBe(tokens.color('--luxout-primary', scheme))
    expect(path.getAttribute('stroke')).toBe(scheme === 'light' ? ink : null)
  }
  expect(svg.querySelector('circle, rect, line, radialGradient, clipPath')).toBeNull()
})

it.each(SCHEMES)('hides just the side rays at 16 px in the %s image and inline', async scheme => {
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
  expect(hidden).toEqual([
    ['', 'svg[width="16"] .side-rays'],
    ['(max-width:16px)', '.side-rays']
  ])
  expect([...svg.querySelectorAll('.side-rays')].map(path => path.getAttribute('d'))).toEqual([SIDES])
})

it.each(SCHEMES)('pairs the %s symbol with the title in the header and lockup', async scheme => {
  const symbol = await renderToString(logo.mark(scheme))
  const group = symbol.slice(symbol.indexOf('<g '), symbol.lastIndexOf('</svg>'))

  for (const drawing of [logo.header(scheme), logo.lockup(scheme)]) {
    const markup = await renderToString(drawing)

    expect(markup).toContain(group)
    expect(markup).toContain('id="sky"')
  }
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
