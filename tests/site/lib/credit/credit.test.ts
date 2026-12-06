import { readFile } from 'node:fs/promises'

import { expect, it } from 'vitest'

import * as credit from '../../../../site/.vitepress/lib/credit/credit.ts'

const root   = new URL('../../../../', import.meta.url)
const bib    = await readFile(new URL('site/.vitepress/lib/citations/references.bib', root), 'utf8')
const page   = await readFile(new URL('site/estimate/bibliography.md', root), 'utf8')
const client = await readFile(new URL('src/weather/client.ts', root), 'utf8')
const window = await readFile(new URL('src/weather/window.ts', root), 'utf8')

it('holds the Bibliography page’s Credits section to the record', () => {
  const rows = credit.creditRows().map(({ code, detail, href, label, value }) =>
    `| ${label} | ${detail ?? `${code ? `\`${code}\` ` : ''}${href ? `[${value}](${href})` : value}`} |`
  )

  expect(page).toContain(
      `## Credits\n\n*${credit.CREDIT.lede}*\n\n`
    + `| **Field** | **Credit** |\n|---|---|\n${rows.join('\n')}\n`
  )
})

it('holds the record to the forecast’s entry in the bibliography', () => {
  const entry  = /@software\{zippenfenig2024,([^@]+)/.exec(bib)![1]!
  const field  = (name: string) => new RegExp(`${name}\\s*=\\s*\\{([^}]+)\\}`).exec(entry)?.[1]
  const [last] = field('author')!.split(',')

  expect({
    doi       : field('doi'),
    publisher : field('publisher'),
    surname   : last,
    year      : Number(field('year'))
  }).toEqual({
    doi       : credit.CREDIT.doi,
    publisher : credit.CREDIT.publisher,
    surname   : credit.CREDIT.creator.split(' ').at(-1),
    year      : credit.CREDIT.year
  })
})

it('names the minutes between the forecast’s steps and a field of the forecast the plugin requests', () => {
  const [, minutes] = /minutely_(\d+)\s*:/.exec(client) ?? []

  expect(`${minutes} min`).toBe(credit.CREDIT.step)
  expect(window).toContain(`'${credit.CREDIT.variable}'`)
})

it('letters the rim with the creator’s surname over the year and the license', () => {
  expect(credit.creditRim()).toEqual({ bottom: '2024 · CC BY 4.0', top: 'ZIPPENFENIG' })
})

it('writes the whole credit as the one sentence its image is labeled with', () => {
  expect(credit.creditLabel()).toBe(
      'Credits. The forecast behind every reading, and the terms it is shared under. '
    + 'Weather data by Open-Meteo.com, Patrick Zippenfenig, Zenodo, 2024, CC BY 4.0.'
  )
})
