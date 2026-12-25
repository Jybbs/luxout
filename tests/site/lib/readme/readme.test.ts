import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { type AtRule, type Container, type Declaration, type Rule, parse } from 'postcss'
import { describe, expect, it } from 'vitest'
import { renderToString } from 'vue/server-renderer'

import manifest from '../../../../package.json' with { type: 'json' }
import { TWILIGHT } from '../../../../src/daylight/clear-sky.ts'
import config from '../../../../site/.vitepress/config.ts'
import * as credit from '../../../../site/.vitepress/lib/credit/credit.ts'
import { Seal, plaqueAddress } from '../../../../site/.vitepress/lib/credit/seal.ts'
import { SampleDay } from '../../../../site/.vitepress/lib/daylight/sample-day.ts'
import { Logo, addressOf } from '../../../../site/.vitepress/lib/logo/logo.ts'
import { DayPreview, previewAddress } from '../../../../site/.vitepress/lib/readme/day-preview.ts'
import * as startCards from '../../../../site/.vitepress/lib/readme/start-cards.ts'
import { SCHEMES } from '../../../../site/.vitepress/lib/theme/tokens.ts'
import { dialDrawing } from '../../../../site/.vitepress/theme/components/daylight/dial-drawing.tsx'
import { vitepress } from '../../common/paths.ts'
import { renderer } from '../../common/renderer.ts'

const NAMEPLATE = '/readme/nameplate.svg'

const forms = startCards.START_CARDS.flatMap(card => SCHEMES.map(scheme => ({ card, scheme })))
const cards = await startCards.StartCards.read(vitepress)
const md = await renderer(fileURLToPath(new URL('../', vitepress)), config.markdown)
const preview = await DayPreview.read(vitepress, dialDrawing)
const seal = await Seal.read(vitepress)
const logo = await Logo.read(vitepress)
const readme = await readFile(new URL('../../.github/README.md', vitepress), 'utf8')
const site = (address: string) => new URL(`../public${address}`, vitepress)
const nameplate = await readFile(site(NAMEPLATE), 'utf8')
const style = /<style>([\s\S]*?)<\/style>/.exec(nameplate)?.[1] ?? ''
const sheet = parse(style)
const keyframes = sheet.nodes
  .filter((node): node is AtRule => node.type === 'atrule' && node.name === 'keyframes')
  .map(rule => ({
    frames: (rule.nodes ?? []).filter((node): node is Rule => node.type === 'rule'),
    name: rule.params
  }))
const pages = new Set(
  readme
    .matchAll(/(?:href="|\]\()(https:\/\/luxout\.fyi\/[^")]+)/g)
    .map(([, link]) => link!)
    .filter(link => !/\.\w+$/.test(new URL(link).pathname))
)

function animations(container: Container | undefined): Declaration[] {
  const found: Declaration[] = []

  container?.walkDecls(/^animation(?:$|-)/, declaration => {
    found.push(declaration)
  })
  return found
}

function colorsOf(container: Container | undefined): Map<string, string> {
  return new Map(
    declarations(container, 'svg')
      .entries()
      .filter(([prop]) => prop.startsWith('--c'))
  )
}

function declarations(container: Container | undefined, selector: string): Map<string, string> {
  return new Map(
    (container?.nodes ?? []).flatMap(node =>
      node.type === 'rule' && node.selectors.includes(selector)
        ? node.nodes
            .filter(child => child.type === 'decl')
            .map(({ prop, value }): [string, string] => [prop, value])
        : []
    )
  )
}

function media(query: string): AtRule | undefined {
  return sheet.nodes.find(
    (node): node is AtRule =>
      node.type === 'atrule' && node.name === 'media' && node.params.replaceAll(/\s+/g, '') === query
  )
}

function outlines(markup: string, clip: string): string[] {
  const pattern = new RegExp(`<g\\b[^>]*clip-path="url\\(#${clip}\\)"[^>]*>([\\s\\S]*?)</g>`)
  const layer = pattern.exec(markup)?.[1]

  return (
    layer
      ?.matchAll(/<path\b[^>]* d="([^"]+)"/g)
      .map(([, path]) => path!)
      .toArray() ?? []
  )
}

describe('the tracked README files', () => {
  it.for(SCHEMES)(
    'keep the %s preview at least 800 pixels wide, looping without end, and under 6 MB',
    async scheme => {
      const gif = await readFile(site(previewAddress(scheme)))
      const loop = gif.indexOf('NETSCAPE2.0') // Finds the identifier 13 bytes ahead of the loop count

      expect(gif.readUInt16LE(6)).toBeGreaterThanOrEqual(800)
      expect(loop).toBeGreaterThan(0)
      expect(gif.readUInt16LE(loop + 13)).toBe(0)
      expect(gif.length).toBeLessThan(6_000_000)
    }
  )

  it.for(forms)('hold the $scheme card $card.word as the site draws it', async ({ card, scheme }) => {
    await expect(`${await renderToString(cards.draw(card, scheme))}\n`).toMatchFileSnapshot(
      site(startCards.cardAddress(card, scheme)).pathname
    )
  })

  it.for([
    { level: TWILIGHT.civil, word: 'Understand' },
    { level: TWILIGHT.sunset, word: 'Check' }
  ])('show the card $word at the morning’s first minute at $level degrees', ({ level, word }) => {
    const day = SampleDay.record()
    const minute = startCards.START_CARDS.find(card => card.word === word)!.minute(day)

    expect(minute).toBeLessThan(SampleDay.NOON)
    expect(day.altitudes[minute - 1]).toBeLessThan(level)
    expect(day.altitudes[minute]).toBeGreaterThanOrEqual(level)
  })

  it.for(SCHEMES)('hold the %s credit as the site draws it', async scheme => {
    await expect(`${await renderToString(seal.plaque(scheme))}\n`).toMatchFileSnapshot(
      site(plaqueAddress(scheme)).pathname
    )
  })

  it('order the cards by the height of their sun, ending on noon', () => {
    const day = SampleDay.record()
    const minutes = startCards.START_CARDS.map(card => card.minute(day))
    const heights = minutes.map(minute => day.altitudes[minute]!)

    expect(minutes.at(-1)).toBe(SampleDay.NOON)
    expect(heights).toEqual(heights.toSorted((a, b) => a - b))
  })
})

describe('the nameplate', () => {
  it.for(SCHEMES)('draws the wordmark as the %s title draws it', async scheme => {
    const title = await readFile(site(addressOf('title', scheme)), 'utf8')

    for (const clip of ['sky', 'land']) {
      const expected = outlines(title, clip)

      expect(expected).not.toEqual([])
      expect(outlines(nameplate, `${clip}-${scheme}`)).toEqual(expected)
    }
  })

  it('moves by CSS alone, and only where reduced motion is not asked for', () => {
    const moving = media('(prefers-reduced-motion:no-preference)')
    const gated = animations(moving)

    expect(keyframes.length).toBeGreaterThan(0)
    expect(gated).toHaveLength(keyframes.length)
    expect(animations(sheet)).toHaveLength(gated.length)
    expect(nameplate.replace(/<style>[\s\S]*?<\/style>/, '')).not.toMatch(/animation|<animate|<set\b/)
  })

  it('animates opacity and transform alone, every part on one loop', () => {
    const loops = animations(media('(prefers-reduced-motion:no-preference)')).map(
      ({ value }) => /^\w+ (\w+) linear infinite$/.exec(value)?.[1]
    )
    const properties = keyframes.flatMap(({ frames }) =>
      frames.flatMap(frame => frame.nodes.filter(node => node.type === 'decl').map(({ prop }) => prop))
    )

    expect(loops.length).toBeGreaterThan(0)
    expect(loops).not.toContain(undefined)
    expect(new Set(loops).size).toBe(1)
    expect(new Set(properties)).toEqual(new Set(['opacity', 'transform']))
  })

  it.for(keyframes)('ends the keyframes $name on the values they open on', ({ frames }) => {
    const opening = frames.filter(frame => frame.selectors.includes('0%'))
    const closing = frames.filter(frame => frame.selectors.includes('100%'))

    expect(opening).toHaveLength(1)
    expect(closing).toEqual(opening)
  })

  it('switches its colors and plates when the reader’s browser reports a dark scheme', () => {
    const dark = media('(prefers-color-scheme:dark)')
    const lightColors = colorsOf(sheet)
    const darkColors = colorsOf(dark)

    expect(lightColors.size).toBeGreaterThanOrEqual(2)
    expect(new Set(darkColors.keys())).toEqual(new Set(lightColors.keys()))
    expect(new Set(darkColors.values()).size).toBeGreaterThanOrEqual(2)

    for (const [name, value] of lightColors) expect(darkColors.get(name)).not.toBe(value)

    expect(declarations(sheet, '.dk').get('display')).toBe('none')
    expect(declarations(dark, '.lt').get('display')).toBe('none')
    expect(declarations(dark, '.dk').get('display')).toBe('inline')
  })

  it('loads nothing from outside itself', () => {
    expect(nameplate).not.toMatch(/<(?:foreignObject|image|script)\b|@import|href=|url\((?!#)/)
  })
})

describe('the README', () => {
  it('opens on the nameplate from luxout.fyi, named as the lockup labels itself', () => {
    const [opening] = readme.match(/<img [^>]*>/)!

    expect(opening).toContain(`src="${manifest.homepage}${NAMEPLATE}"`)
    expect(opening).toContain(`alt="${logo.lockup('light').props!['aria-label']}"`)
  })

  it.for(SCHEMES)('shows the %s credit from luxout.fyi', scheme => {
    expect(readme).toContain(`${manifest.homepage}${plaqueAddress(scheme)}`)
  })

  it('names the credit in the plaque’s alternative text', () => {
    expect(readme).toContain(`alt="${credit.creditLabel()}"`)
  })

  it('sets out every row of the credit as a centered line, its label held to its value', () => {
    const lines = credit.creditRows().map(({ codes, href, label, value }) => {
      const fields = codes?.map(code => `<code>${code}</code>`).join(', ')

      return (
        `<code>${label.toUpperCase()}</code>&nbsp;${fields ? `${fields} ` : ''}` +
        (href ? `<a href="${href}">${value}</a>` : value)
      )
    })

    expect(readme).toContain(`<p align="center">\n  ${lines.join('<br>\n  ')}\n</p>`)
  })

  it('names in its one Node badge the lowest line engines sets', () => {
    const lowest = Math.min(...manifest.engines.node.matchAll(/\^(\d+)/g).map(([, major]) => Number(major)))

    expect(readme.match(/img\.shields\.io\/badge\/LTS%20(\d+)%2B/)?.[1]).toBe(String(lowest))
    expect(readme).not.toContain('img.shields.io/node/')
  })

  it.for([
    ['Homebridge UI search', `search the plugins for \`${manifest.name}\``],
    ['hb-service command', `\nsudo hb-service add ${manifest.name}\n`],
    ['npm badge’s link', `<a href="https://www.npmjs.com/package/${manifest.name}">`],
    ['npm badge’s version', `src="https://img.shields.io/npm/v/${manifest.name}?`]
  ] as const)('writes in the %s the name package.json declares', ([, text]) => {
    expect(readme).toContain(text)
  })

  it('describes the preview in its alternative text as the preview draws it', () => {
    expect(readme).toContain(`alt="${preview.alt}"`)
  })

  it.for(SCHEMES)('shows the %s preview from luxout.fyi', scheme => {
    expect(readme).toContain(`${manifest.homepage}${previewAddress(scheme)}`)
  })

  it.for(startCards.START_CARDS)('links the card $word to its page beside its own name', card => {
    expect(readme).toContain(`<a href="${startCards.pageAddress(card)}">`)
    expect(readme).toContain(`alt="${card.word}: ${cards.title(card)}"`)
  })

  it.for(forms)('shows the $scheme card $card.word from luxout.fyi', ({ card, scheme }) => {
    expect(readme).toContain(`${manifest.homepage}${startCards.cardAddress(card, scheme)}`)
  })

  it.for([...pages])('links %s to a page the site holds and any heading its fragment names', async link => {
    const { hash, pathname } = new URL(link)
    const page = [`.${pathname}.md`, `.${pathname}index.md`]
      .map(file => new URL(file, new URL('../', vitepress)))
      .find(existsSync)

    expect(page).toBeDefined()

    const html = md.render(await readFile(page!, 'utf8'), {})
    const ids = html.matchAll(/<h[1-6][^>]* id="([^"]+)"/g).map(([, id]) => id)

    expect(['', ...ids]).toContain(hash.slice(1))
  })
})
