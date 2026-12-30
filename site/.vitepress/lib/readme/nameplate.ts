import { renderToString } from 'vue/server-renderer'

import { markAt } from '../logo/logo.ts'
import type { Scheme } from '../theme/tokens.ts'

export function nameplateAddress(scheme: Scheme): string {
  return `/readme/nameplate-${scheme}.svg`
}

/**
 * Places the symbol before the title, preserving the nameplate's outlined
 * lettering and animated scene.
 */
export async function nameplateSymbol(markup: string, scheme: Scheme): Promise<string> {
  const title = /(<\/style><rect [^>]+\/>)(?:<svg [^>]*>.*?<\/svg>)?<svg x="[^"]+"/

  if (!title.test(markup)) throw new Error('The nameplate has no title beside the symbol')

  const symbol = await renderToString(markAt(scheme, 16, 46, 48))
  const paired = markup.replace(title, `$1${symbol}<svg x="76"`)

  return `${paired.trimEnd()}\n`
}
