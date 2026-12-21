/** @module-tag spawns */
import { describe } from 'vitest'

import { start }       from '../../../../common/repository.js'
import { plant, test } from '../../../../common/scratch.js'
import { sync }        from '../../../../common/sync.js'

const FILES  = ['.mise/config.toml', 'extra settings.toml'] as const
const CHECK  = ['taplo', 'check', ...FILES]
const FORMAT = [
  'taplo', 'fmt', '--check', '--diff', '-o', 'align_entries=true',
  '-o', 'array_trailing_comma=false', '-o', 'column_width=88', ...FILES
]

describe.concurrent('repo:lint:toml', () => {
  test.for([
    { check: 0, format: 0, name: 'accepts valid, formatted files' },
    { check: 1, format: 0, name: 'rejects invalid syntax before checking formatting' },
    { check: 0, format: 1, name: 'rejects inconsistent formatting without rewriting files' }
  ])('$name', async ({ check, format }, { expect, scratch }) => {
    await plant(scratch, { [FILES[0]]: '', [FILES[1]]: '', 'mise.lock': '' })
    start(scratch)
    await plant(scratch, { 'untracked.toml': '' })

    const { commands, status } = await sync(scratch, 'repo:lint:toml', {
      canned : {
        [CHECK.join(' ')]  : { status: check },
        [FORMAT.join(' ')] : { status: format }
      }
    })

    expect(commands).toEqual(check ? [CHECK] : [CHECK, FORMAT])
    expect(status === 0).toBe(!check && !format)
  })
})
