/** @module-tag spawns */
import { describe } from 'vitest'

import { test } from '../../../common/scratch.js'
import { info, sync } from '../../../common/sync.js'

const RUN = ['bun', 'run', '--no-orphans', '.github/scripts/release-project.ts']

describe.concurrent('repo:release', () => {
  test('runs as `mise run release`, holding the terminal it asks at', async ({ expect }) => {
    expect(await info('repo:release')).toMatchObject({ aliases: ['release'], raw: true })
  })

  test.for([
    { args: [], status: 0 },
    { args: ['--dry-run', '--json', '--next', '0.2.1'], status: 0 },
    { args: ['--next', '0.2.1'], status: 3 }
  ])(
    'hands the release script its arguments $args and takes its exit $status',
    async ({ args, status }, { expect, scratch }) => {
      const canned = { [[...RUN, ...args].join(' ')]: { status } }

      expect(await sync(scratch, 'repo:release', { args, canned })).toMatchObject({
        commands: [[...RUN, ...args]],
        status: status
      })
    }
  )
})
