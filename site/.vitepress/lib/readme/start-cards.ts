import { fileURLToPath } from 'node:url'

import { type VNode, h } from 'vue'

import manifest from '../../../../package.json' with { type: 'json' }
import * as faces from '../cards/faces.ts'
import { pageTitle } from '../config/pages.ts'
import { SVG_NAMESPACE } from '../daylight/svg.ts'
import { markAt } from '../logo/logo.ts'
import { type Scheme, Tokens } from '../theme/tokens.ts'

/**
 * One card of the README's Where to Start row, the page it opens beneath the
 * site's root, and the word it carries.
 */
interface StartCard {
  page: string
  word: string
}

/**
 * The card's parts in its own units, which the README shows at half size, the
 * word and the page's name set from `inset`.
 */
const LAYOUT = {
  height: 232,
  inset: 40,
  name: { size: 22, y: 190 },
  rx: 20,
  width: 520,
  word: { size: 60, y: 110 }
}
export const START_CARDS: readonly StartCard[] = [
  { page: 'estimate/index.md', word: 'Understand' },
  { page: 'troubleshooting/index.md', word: 'Check' },
  { page: 'install/installing.md', word: 'Run' }
]

/**
 * Draws each start card with the symbol beside its word and the page name below.
 */
export class StartCards {
  readonly #faces: faces.Faces
  readonly #root: URL
  readonly #tokens: Tokens

  /**
   * Reads the faces and the theme's tokens from beneath `root`, the site's
   * `.vitepress` directory.
   */
  static async read(root: URL): Promise<StartCards> {
    const [fonts, tokens] = await Promise.all([faces.Faces.read(root), Tokens.read(root)])

    return new StartCards(fonts, root, tokens)
  }

  constructor(fonts: faces.Faces, root: URL, tokens: Tokens) {
    this.#faces = fonts
    this.#root = root
    this.#tokens = tokens
  }

  /**
   * Draws `card` in `scheme`.
   */
  draw(card: StartCard, scheme: Scheme): VNode {
    const { height, inset, name, rx, width, word } = LAYOUT

    const color = (property: string) => this.#tokens.resolve(property, scheme)
    const title = this.title(card)
    const say = (text: string, voice: faces.Voice, fill: string, at: Pick<faces.Saying, 'size' | 'y'>) =>
      this.#faces.say(text, voice, { ...at, fill, x: inset })

    return h(
      'svg',
      {
        'aria-label': `${card.word}: ${title}`,
        height: height / 2,
        role: 'img',
        viewBox: `0 0 ${width} ${height}`,
        width: width / 2,
        xmlns: SVG_NAMESPACE
      },
      [
        h('rect', {
          fill: color('--vp-c-bg-soft'),
          height: height - 2,
          rx: rx,
          stroke: color('--vp-c-divider'),
          'stroke-width': 2,
          width: width - 2,
          x: 1,
          y: 1
        }),
        markAt(scheme, 392, 48, 80),
        say(card.word, faces.DISPLAY, color('--vp-c-text-1'), word),
        say(title, faces.MONO, color('--vp-c-text-2'), name)
      ]
    )
  }

  /**
   * Reads the first heading of the page `card` opens.
   */
  title(card: StartCard): string {
    return pageTitle(fileURLToPath(new URL(`../${card.page}`, this.#root)))
  }
}

/**
 * Names the file a card's form in `scheme` is served from, beneath the site's
 * root.
 */
export function cardAddress({ word }: StartCard, scheme: Scheme): string {
  return `/readme/${word.toLowerCase()}-${scheme}.svg`
}

/**
 * Writes the address on the site of the page `card` opens.
 */
export function pageAddress({ page }: StartCard): string {
  return `${manifest.homepage}/${page.replace(/(index)?\.md$/, '')}`
}
