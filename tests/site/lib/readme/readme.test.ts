import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { formatRgb } from 'culori'
import { Window } from 'happy-dom'
import { type Container, type Declaration, type Rule, parse } from 'postcss'
import { describe, expect, it } from 'vitest'
import { renderToString } from 'vue/server-renderer'

import manifest from '../../../../package.json' with { type: 'json' }
import config from '../../../../site/.vitepress/config.ts'
import * as credit from '../../../../site/.vitepress/lib/credit/credit.ts'
import { Seal, plaqueAddress } from '../../../../site/.vitepress/lib/credit/seal.ts'
import { SVG_NAMESPACE } from '../../../../site/.vitepress/lib/daylight/svg.ts'
import { Logo, addressOf, markAt } from '../../../../site/.vitepress/lib/logo/logo.ts'
import { DayPreview, previewAddress } from '../../../../site/.vitepress/lib/readme/day-preview.ts'
import * as startCards from '../../../../site/.vitepress/lib/readme/start-cards.ts'
import { DARK, SCHEMES, type Scheme } from '../../../../site/.vitepress/lib/theme/tokens.ts'
import { dialDrawing } from '../../../../site/.vitepress/theme/components/daylight/dial-drawing.tsx'
import { vitepress } from '../../common/paths.ts'
import { renderer } from '../../common/renderer.ts'

/**
 * Gives the width in pixels of the line framing each nameplate and dividing it.
 */
const FRAME = 2
/**
 * Names the page color GitHub gives each scheme.
 */
const GROUNDS = { dark: '#0d1117', light: '#ffffff' } as const satisfies Record<Scheme, string>

const forms = startCards.START_CARDS.flatMap(card => SCHEMES.map(scheme => ({ card, scheme })))
const cards = await startCards.StartCards.read(vitepress)
const md = await renderer(fileURLToPath(new URL('../', vitepress)), config.markdown)
const preview = await DayPreview.read(vitepress, dialDrawing)
const seal = await Seal.read(vitepress)
const logo = await Logo.read(vitepress)
const readme = await readFile(new URL('../../.github/README.md', vitepress), 'utf8')
const site = (address: string) => new URL(`../public${address}`, vitepress)
const nameplateAddress = (scheme: Scheme) => `/readme/nameplate-${scheme}.svg`
const nameplates = await Promise.all(
  SCHEMES.map(async scheme => {
    const markup = await readFile(site(nameplateAddress(scheme)), 'utf8')
    const svg = new new Window().DOMParser().parseFromString(markup, 'image/svg+xml').documentElement
    const sheet = parse(svg.querySelector('style')?.textContent ?? '')
    const rules = sheet.nodes.filter(node => node.type === 'atrule')
    const keyframes = rules
      .filter(rule => rule.name === 'keyframes')
      .map(rule => ({
        frames: (rule.nodes ?? []).filter((node): node is Rule => node.type === 'rule'),
        name: rule.params
      }))

    return {
      courses: keyframes.flatMap(({ frames, name }) => courses(frames, name)),
      declared: animations(sheet),
      height: Number(svg.getAttribute('height')),
      keyframes,
      markup,
      media: rules.filter(rule => rule.name === 'media'),
      scheme,
      sheet,
      svg,
      title: await readFile(site(addressOf('title', scheme)), 'utf8'),
      topmost: [...svg.children].slice(-2).map(part => ({
        attributes: Object.fromEntries(part.getAttributeNames().map(name => [name, part.getAttribute(name)])),
        tag: part.localName
      })),
      width: Number(svg.getAttribute('width'))
    }
  })
)
const pages = new Set(
  readme
    .matchAll(/(?:href="|\]\()(https:\/\/luxout\.fyi\/[^")]+)/g)
    .map(([, link]) => link!)
    .filter(link => !/\.\w+$/.test(new URL(link).pathname))
)

function animations(container: Container): Declaration[] {
  const found: Declaration[] = []

  container.walkDecls(/^animation(?:$|-)/, declaration => {
    found.push(declaration)
  })
  return found
}

/**
 * Lists the values each property of one set of keyframes takes across its
 * frames, each value read as its numbers alone.
 */
function courses(frames: Rule[], name: string): { name: string; prop: string; values: string[] }[] {
  const declarations = frames.flatMap(frame => frame.nodes.filter(node => node.type === 'decl'))

  return [...new Set(declarations.map(({ prop }) => prop))].map(prop => ({
    name,
    prop,
    values: declarations
      .filter(declaration => declaration.prop === prop)
      .map(({ value }) =>
        value
          .matchAll(/-?[\d.]+/g)
          .map(([figure]) => Number(figure))
          .toArray()
          .join(' ')
      )
  }))
}

/**
 * The scene and lettering live in the nameplate itself. Update the symbol
 * before the title, leaving the animation and the outlined text intact.
 */
async function nameplateSymbol(markup: string, scheme: Scheme): Promise<string> {
  const symbol = await renderToString(markAt(scheme, 16, 46, 48))
  const title = /(<\/style><rect [^>]+\/>)(?:<svg [^>]*>.*?<\/svg>)?<svg x="[^"]+"/
  const paired = markup.replace(title, `$1${symbol}<svg x="76"`)

  if (!paired.includes(symbol)) throw new Error('The nameplate has no title beside the symbol')

  return `${paired.trimEnd()}\n`
}

function wordmark(clip: string, markup: string): { ink: string | undefined; outlines: string[] } {
  const pattern = new RegExp(`<g\\b[^>]*clip-path="url\\(#${clip}\\)" fill="([^"]+)"[^>]*>([\\s\\S]*?)</g>`)
  const [, ink, layer] = pattern.exec(markup) ?? []

  return {
    ink: formatRgb(ink),
    outlines:
      layer
        ?.matchAll(/<path\b[^>]* d="([^"]+)"/g)
        .map(([, path]) => path!)
        .toArray() ?? []
  }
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

  it.for(forms)('draw the $scheme symbol beside $card.word', async ({ card, scheme }) => {
    const markup = await renderToString(cards.draw(card, scheme))

    const svg = new new Window().DOMParser().parseFromString(markup, 'image/svg+xml').documentElement
    const symbol = svg.querySelector('svg')!

    expect(['x', 'y', 'width', 'height'].map(name => Number(symbol.getAttribute(name)))).toEqual([
      392, 48, 80, 80
    ])
    expect(symbol.querySelector('.side-rays')).not.toBeNull()
    expect(markup).not.toMatch(/<circle|<clipPath/)
  })

  it.for(SCHEMES)('hold the %s credit as the site draws it', async scheme => {
    await expect(`${await renderToString(seal.plaque(scheme))}\n`).toMatchFileSnapshot(
      site(plaqueAddress(scheme)).pathname
    )
  })
})

describe.each(nameplates)('the $scheme nameplate', nameplate => {
  const { declared, height, keyframes, markup, media, scheme, sheet, svg, title, topmost, width } = nameplate

  it('pairs the symbol with the wordmark, preserving the animated scene', async () => {
    const marked = await nameplateSymbol(markup, scheme)

    await expect(marked).toMatchFileSnapshot(site(nameplateAddress(scheme)).pathname)
  })

  it('is well-formed XML in the SVG namespace', () => {
    expect(svg.ownerDocument.querySelector('parsererror')).toBeNull()
    expect(svg.namespaceURI).toBe(SVG_NAMESPACE)
  })

  it('scales the entire scene with the image', () => {
    expect(width).toBeGreaterThan(0)
    expect(height).toBeGreaterThan(0)
    expect(svg.getAttribute('viewBox')).toBe(`0 0 ${width} ${height}`)
  })

  it.for(['sky', 'land'])('draws the %s of the wordmark as the title draws it', clip => {
    const expected = wordmark(clip, title)

    expect(expected.ink).toBeDefined()
    expect(expected.outlines).not.toEqual([])
    expect(wordmark(`${clip}-${scheme}`, markup)).toEqual(expected)
  })

  it('opens on the page color GitHub gives its scheme', () => {
    expect(/<rect\b[^>]* fill="([^"]+)"/.exec(markup)?.[1]).toBe(formatRgb(GROUNDS[scheme]))
  })

  it('frames the whole image in the title’s ink, above every other part', () => {
    expect(topmost[1]).toStrictEqual({
      attributes: {
        fill: 'none',
        height: `${height - FRAME}`,
        stroke: wordmark('sky', title).ink,
        'stroke-width': `${FRAME}px`,
        width: `${width - FRAME}`,
        x: `${FRAME / 2}`,
        y: `${FRAME / 2}`
      },
      tag: 'rect'
    })
  })

  it('divides the wordmark from the scene in the title’s ink, above all but the frame', () => {
    const edge = svg.querySelector(`#box-${scheme} rect`)?.getAttribute('x')

    expect(topmost[0]).toStrictEqual({
      attributes: {
        d: `M0 0V${height - 2 * FRAME}`,
        stroke: wordmark('sky', title).ink,
        'stroke-width': `${FRAME}px`,
        transform: `translate(${edge} ${FRAME})`
      },
      tag: 'path'
    })
  })

  it('leaves the still drawing to its attributes, styling nothing but the animations', () => {
    const still = sheet.clone()
    const styled: string[] = []

    still.walkAtRules('keyframes', rule => {
      rule.remove()
    })
    still.walkDecls(({ prop }) => {
      styled.push(prop)
    })

    expect(new Set(styled)).toEqual(new Set(['animation']))
    expect(markup).not.toMatch(/\sstyle=|var\(/)
  })

  it('moves by CSS alone, and only where reduced motion is not asked for', () => {
    expect(media.map(({ params }) => params)).toEqual(['(prefers-reduced-motion:no-preference)'])
    expect(keyframes.length).toBeGreaterThan(0)
    expect(animations(media[0]!)).toHaveLength(keyframes.length)
    expect(declared).toHaveLength(keyframes.length)
    expect(markup.replace(/<style>[\s\S]*?<\/style>/, '')).not.toMatch(/animation|<animate|<set\b/)
  })

  it('applies each set of keyframes to a part of the drawing', () => {
    const names = declared
      .filter(
        ({ parent, prop }) =>
          prop === 'animation' &&
          parent?.type === 'rule' &&
          parent.selectors.every(selector => svg.querySelector(selector))
      )
      .flatMap(({ value }) => value.split(' ', 1))

    expect(names.toSorted()).toEqual(keyframes.map(({ name }) => name).toSorted())
  })

  it('animates opacity and transform alone, every part on one loop', () => {
    const loops = declared.map(({ value }) => /^\w+ ([1-9]\d*ms) linear infinite$/.exec(value)?.[1])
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

  it.for(nameplate.courses)(
    'moves the $prop of the keyframes $name off the value it opens on',
    ({ values }) => {
      expect(new Set(values).size).toBeGreaterThan(1)
    }
  )

  it('loads nothing from outside itself', () => {
    expect(markup).not.toMatch(/<(?:foreignObject|image|script)\b|@import|href=|url\((?!#)/)
  })
})

describe('the README', () => {
  it('opens on the nameplate from luxout.fyi, named as the lockup labels itself', () => {
    const [opening] = readme.match(/<picture>[\s\S]*?<\/picture>/)!

    expect(opening).toContain(`media="${DARK}" srcset="${manifest.homepage}${nameplateAddress('dark')}"`)
    expect(opening).toContain(` src="${manifest.homepage}${nameplateAddress('light')}"`)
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
