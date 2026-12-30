/** @module-tag draws */
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { Resvg } from '@resvg/resvg-js'
import { decode } from 'fast-png'
import { expect } from 'vitest'

import { renderCards } from '../../../../site/.vitepress/lib/cards/render.ts'
import { SECTIONS } from '../../../../site/.vitepress/lib/config/sections.ts'
import { test } from '../../common/scratch.ts'
import { site, vitepress } from '../../common/paths.ts'

const render = (pages: string[], outDir: string) =>
  renderCards(vitepress, SECTIONS)({ outDir, pages, srcDir: site })

test('writes the site’s card and each page’s card as PNGs in the output directory', async ({ scratch }) => {
  await render(['index.md', 'install/home.md'], scratch)

  const signature = async (path: string) =>
    (await readFile(join(scratch, 'cards', path))).subarray(1, 4).toString()

  expect([await signature('index.png'), await signature('install/home.png')]).toEqual(['PNG', 'PNG'])
})

test('paints the full symbol on both kinds of link card', async ({ scratch }) => {
  await render(['index.md', 'install/home.md'], scratch)

  const mark = await readFile(join(site, 'public/logo/mark-dark.svg'), 'utf8')

  for (const [name, size, x, y] of [
    ['index', 120, 60, 76],
    ['install/home', 44, 72, 33]
  ] as const) {
    const { data, width } = decode(await readFile(join(scratch, 'cards', `${name}.png`)))
    const { pixels } = new Resvg(mark, { fitTo: { mode: 'width', value: size } }).render()
    const ink = []

    for (let i = 0; i < size * size; i++) {
      if (pixels[4 * i + 3] !== 255) continue

      const at = 4 * ((y + Math.floor(i / size)) * width + x + (i % size))

      ink.push(
        data[at] === pixels[4 * i] && data[at + 1] === pixels[4 * i + 1] && data[at + 2] === pixels[4 * i + 2]
      )
    }

    expect(ink.length).toBeGreaterThan(0)
    expect({ name, mismatches: ink.filter(equal => !equal).length }).toEqual({ name, mismatches: 0 })
  }
})

test('writes no card of its own for a page sharing the site’s card', async ({ scratch }) => {
  await render(['identity.md'], scratch)

  await expect(readdir(join(scratch, 'cards'))).resolves.toEqual(['index.png'])
})

test('fails on a page in no section', async ({ scratch }) => {
  await expect(render(['stray.md'], scratch)).rejects.toThrow('stray.md')
})
