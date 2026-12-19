/** @module-tag spawns */
import { mkdir, symlink } from 'node:fs/promises'
import { join }           from 'node:path'

import { describe } from 'vitest'

import { test } from '../../../common/scratch.js'
import { sync } from '../../../common/sync.js'

describe.concurrent('plugin:backtest', () => {
  test('runs the replay under Bun with every argument', async ({ expect, scratch }) => {
    await mkdir(join(scratch, 'bin'), { recursive: true })
    await symlink(join(import.meta.dirname, '..', '..', 'fixtures', 'args.sh'), join(scratch, 'bin', 'bun'))

    const { status, stdout } = await sync(scratch, 'plugin:backtest', { args: ['--from', '2025-01-01'] })

    expect({ bun: stdout.split('\0').slice(1, -1), status })
      .toEqual({ bun: ['.mise/backtest/index.ts', '--from', '2025-01-01'], status: 0 })
  })
})
