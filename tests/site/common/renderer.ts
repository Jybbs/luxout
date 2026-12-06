import type { MarkdownOptions } from 'vitepress'

import { createMarkdownRenderer, disposeMdItInstance } from 'vitepress'

/**
 * Builds the Markdown renderer for the pages under `srcDir`.
 *
 * VitePress keeps one renderer per process and hands the first build to every
 * later caller, so each build clears it first and the files sharing a worker
 * each get the folder and options they name.
 */
export async function renderer(srcDir: string, options: MarkdownOptions | undefined) {
  disposeMdItInstance()
  return createMarkdownRenderer(srcDir, options)
}
