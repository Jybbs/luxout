/** @module-tag spawns */
import { globSync }  from 'node:fs'
import { resolve }   from 'node:path'

import { describe } from 'vitest'

import { root }  from '../common/paths.js'
import { test }  from '../common/scratch.js'
import { info }  from '../common/sync.js'

interface Declared {
  dir?     : string
  outputs? : string[] | { auto: boolean }
  sources? : string[]
}

const UNTRACKED = [
  'gha:brief',
  'gha:cut',
  'gha:match',
  'gha:report',
  'lock:lift',
  'lock:sync',
  'plugin:affected',
  'plugin:backtest',
  'plugin:pack',
  'plugin:vet',
  'repo:scour',
  'repo:sync:labels',
  'repo:sync:rulesets',
  'site:affected',
  'site:cite'
]

const WRITERS = ['plugin:bake', 'plugin:cover', 'site:cover', 'site:draw', 'site:press', 'site:record']

const BUILT = ['site:linkcheck']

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
  test.for([...TRACKED, ...BUILT])('%s declares the sources it skips on', async (name, { expect }) => {
    const { sources = [] } = await info(name) as Declared

    expect(sources).not.toEqual([])
  })

  test.for(TRACKED)('%s declares sources that match files from the folder it runs in', async (
    name,
    { expect }
  ) => {
    const { dir = root, sources = [] } = await info(name) as Declared
    const unmatched = sources
      .filter((source) => !source.startsWith('!'))
      .filter((source) => globSync(resolve(dir, source)).length === 0)

    expect(unmatched).toEqual([])
  })

  test.for(WRITERS)('%s declares the outputs it writes', async (name, { expect }) => {
    const { outputs } = await info(name) as Declared

    expect(outputs).toEqual(expect.arrayContaining([expect.any(String)]))
  })

  test.for(UNTRACKED)('%s declares no sources, since its result rests on more than the tree', async (
    name,
    { expect }
  ) => {
    const { sources = [] } = await info(name) as Declared

    expect(sources).toEqual([])
  })
})
