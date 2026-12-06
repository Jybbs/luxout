/** @module-tag spawns */
import { describe } from 'vitest'

import { test } from '../common/scratch.js'
import { info } from '../common/sync.js'

interface Declared {
  outputs? : string[]
  sources? : string[]
}

const UNTRACKED = [
  'plugin:affected',
  'plugin:backtest',
  'plugin:pack',
  'plugin:vet',
  'site:affected',
  'site:cite'
]

const WRITERS = ['plugin:bake', 'plugin:cover', 'site:cover', 'site:draw', 'site:press', 'site:record']

const TRACKED = [
  'lock:check',
  'plugin:bake',
  'plugin:cover',
  'plugin:lint',
  'plugin:test',
  'plugin:typecheck',
  'repo:audit',
  'repo:lint:workflows',
  'repo:scour',
  'site:cover',
  'site:draw',
  'site:inspect',
  'site:linkcheck',
  'site:lint',
  'site:press',
  'site:record',
  'site:test',
  'site:typecheck'
]

describe.concurrent('task freshness', () => {
  test.for(TRACKED)('%s declares the sources it skips on', async (name, { expect }) => {
    const { sources = [] } = await info(name) as Declared

    expect(sources).not.toEqual([])
  })

  test.for(WRITERS)('%s declares the outputs it writes', async (name, { expect }) => {
    const { outputs = [] } = await info(name) as Declared

    expect(outputs).not.toEqual([])
  })

  test.for(UNTRACKED)('%s declares no sources, since its result rests on more than the tree', async (
    name,
    { expect }
  ) => {
    const { sources = [] } = await info(name) as Declared

    expect(sources).toEqual([])
  })
})
