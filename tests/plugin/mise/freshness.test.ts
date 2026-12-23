/** @module-tag spawns */
import { existsSync, globSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe } from 'vitest'

import { root } from '../common/paths.js'
import { test } from '../common/scratch.js'
import { info } from '../common/sync.js'
import plugin from '../vitest.config.js'
import site from '../../../site/.vitepress/vitest.config.js'

interface Declared {
  dir?: string
  outputs?: string[] | { auto: boolean }
  sources?: string[]
}

const BUILT = ['.vitepress/dist/**']

const SUITES = {
  'plugin:cover': plugin,
  'plugin:test': plugin,
  'site:cover': site,
  'site:test': site
}

const UNTRACKED = [
  'gha:brief',
  'gha:cut',
  'gha:match',
  'gha:paths',
  'gha:report',
  'lock:lift',
  'lock:sync',
  'plugin:affected',
  'plugin:backtest',
  'plugin:pack',
  'plugin:vet',
  'repo:lint:format',
  'repo:lint:toml',
  'repo:scour',
  'repo:sync:labels',
  'repo:sync:rulesets',
  'site:affected',
  'site:cite'
]

const WRITERS = {
  'plugin:bake': ['node_modules/.bin/vitest'],
  'plugin:cover': ['.cache/coverage/**'],
  'site:cover': ['../.cache/site/coverage/**'],
  'site:draw': ['public/logo/**'],
  'site:press': BUILT,
  'site:record': ['public/readme/**']
}

const TRACKED = [
  'lock:check',
  'plugin:bake',
  'plugin:cover',
  'plugin:lint',
  'plugin:test',
  'plugin:typecheck',
  'repo:audit',
  'repo:lint:workflows',
  'site:cover',
  'site:draw',
  'site:inspect',
  'site:lint',
  'site:press',
  'site:record',
  'site:test',
  'site:typecheck'
]

describe.concurrent('task freshness', () => {
  test.for([...TRACKED, 'site:linkcheck'])(
    '%s declares the sources it skips on',
    async (name, { expect }) => {
      const { sources = [] } = (await info(name)) as Declared

      expect(sources).not.toEqual([])
    }
  )

  test.for(TRACKED)(
    '%s declares sources that match files from the folder it runs in',
    async (name, { expect }) => {
      const { dir = root, sources = [] } = (await info(name)) as Declared
      const unmatched = sources
        .filter(source => !source.startsWith('!'))
        .filter(source => globSync(resolve(dir, source)).length === 0)

      expect(unmatched).toEqual([])
    }
  )

  test.for(Object.entries(WRITERS))(
    '%s declares the outputs it writes',
    async ([name, outputs], { expect }) => {
      const declared = (await info(name)) as Declared

      expect(declared.outputs).toEqual(outputs)
    }
  )

  test('site:linkcheck reads the folder site:press writes', async ({ expect }) => {
    const { sources = [] } = (await info('site:linkcheck')) as Declared

    expect(sources).toEqual(expect.arrayContaining(BUILT))
  })

  test.for(Object.entries(SUITES))(
    '%s declares sources covering each rerun file of its config',
    async ([name, config], { expect }) => {
      const { dir = root, sources = [] } = (await info(name)) as Declared
      const prefixes = sources
        .filter(source => !source.startsWith('!'))
        .map(source => resolve(dir, source.split('*')[0] ?? source))
      const triggers = config.test?.forceRerunTriggers?.filter(existsSync) ?? []
      const uncovered = triggers.filter(file => !prefixes.some(prefix => file.startsWith(prefix)))

      expect(uncovered).toEqual([])
    }
  )

  test.for(UNTRACKED)(
    '%s declares no sources, since its result rests on more than the tree',
    async (name, { expect }) => {
      const { sources = [] } = (await info(name)) as Declared

      expect(sources).toEqual([])
    }
  )
})
