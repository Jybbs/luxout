/** @module-tag spawns */
import { describe } from 'vitest'

import { start } from '../../../../common/repository.js'
import { plant, test } from '../../../../common/scratch.js'
import { sync } from '../../../../common/sync.js'

const EXEMPT = ['.github/scripts/gh.ts', '.github/scripts/release.ts']
const FILES = [
  '.github/scripts/release-project.ts',
  'site/theme.css',
  'src/index.ts',
  'src/panel.tsx',
  'tests/spaced name.ts'
] as const
const FORMAT = ['oxfmt', '--check', '--config', '.mise/oxfmt.json', ...FILES]

describe.concurrent('repo:lint:format', () => {
  test.for([
    { name: 'accepts files that are formatted', status: 0 },
    { name: 'rejects files whose layout differs without rewriting them', status: 1 }
  ])('$name', async ({ status }, { expect, scratch }) => {
    const tracked = [...EXEMPT, ...FILES]

    await plant(scratch, { ...Object.fromEntries(tracked.map(file => [file, ''])), 'mise.lock': '' })
    start(scratch)
    await plant(scratch, { 'untracked.ts': '', 'tracked.json': '' })

    const { commands, status: exit } = await sync(scratch, 'repo:lint:format', {
      canned: { [FORMAT.join(' ')]: { status } }
    })

    expect(commands).toEqual([FORMAT])
    expect(exit === 0).toBe(!status)
  })
})
