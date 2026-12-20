import { pathToFileURL } from 'node:url'

import { expect, it } from 'vitest'

import { Bibliography } from '../../../../site/.vitepress/lib/citations/bibliography.ts'
import { sourcesFrom }  from '../../../../site/.vitepress/lib/config/sources.ts'

const root         = pathToFileURL(`${import.meta.dirname}/../../../../site/.vitepress/`)
const bibliography = await Bibliography.read(root)

it('links each source to the address its bibliography entry gives, keeping the rest as listed', () => {
  expect(Object.fromEntries(sourcesFrom(bibliography).map(({ link, name }) => [name, link]))).toEqual({
    'Circular 171'     : bibliography.address('janiczek1987'),
    'GeoNames'         : bibliography.address('geonames'),
    'Haurwitz'         : bibliography.address('reno2012'),
    'Open-Meteo'       : 'https://open-meteo.com/en/docs',
    'Perez 1990'       : bibliography.address('perez1990'),
    'astronomy-engine' : 'https://www.npmjs.com/package/astronomy-engine'
  })
})

it('gives each source its own mark and tone', () => {
  const sources = sourcesFrom(bibliography)

  expect(new Set(sources.map(({ mark }) => mark)).size).toBe(sources.length)
  expect(new Set(sources.map(({ tone }) => tone)).size).toBe(sources.length)
})

it('fails naming a source whose work the bibliography holds no entry for', () => {
  expect(() => sourcesFrom(new Bibliography(new Map())))
    .toThrow('The bibliography holds no entry for geonames')
})
