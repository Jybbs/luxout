/** @module-tag spawns */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { describe } from 'vitest'

import { start } from '../../../common/repository.js'
import { plant, test } from '../../../common/scratch.js'
import { info, sync } from '../../../common/sync.js'

const MANIFEST = `${JSON.stringify({ name: 'luxout', version: '0.1.0' }, null, 2)}\n`

/**
 * Runs the task with `args` in `scratch`, a repository whose one commit holds a
 * `package.json` declaring `present`, and reads back the version it leaves, the
 * commits the repository holds, and its tags.
 */
async function bump(scratch: string, args: string[] = [], present = '0.1.0') {
  await plant(scratch, { 'package.json': MANIFEST.replace('0.1.0', present) })

  const git = start(scratch)

  const { status, stderr, stdout } = await sync(scratch, 'repo:bump', {
    args: args,
    env: {
      npm_config_cache: join(scratch, 'tmp', 'npm'),
      npm_config_offline: 'true',
      npm_config_update_notifier: 'false'
    }
  })
  const { version } = JSON.parse(await readFile(join(scratch, 'package.json'), 'utf8'))

  return {
    commits: git('rev-list', '--count', 'HEAD').trim(),
    status: status,
    stderr: stderr,
    stdout: stdout,
    tags: git('tag', '--list').trim(),
    version: version
  }
}

describe.concurrent('repo:bump', () => {
  test('runs as `mise run bump`', async ({ expect }) => {
    expect(await info('repo:bump')).toMatchObject({ aliases: ['bump'] })
  })

  test.for([
    { args: [], part: 'minor', version: '0.2.0' },
    { args: ['--patch'], part: 'patch', version: '0.1.1' },
    { args: ['--major'], part: 'major', version: '1.0.0' }
  ])(
    'moves the version to the next $part release with no commit or tag',
    async ({ args, version }, { expect, scratch }) => {
      expect(await bump(scratch, args)).toEqual({
        commits: '1',
        status: 0,
        stderr: '',
        stdout: `v${version}\n`,
        tags: '',
        version: version
      })
    }
  )

  test('moves only the version of the manifest to the exact one given', async ({ expect, scratch }) => {
    expect(await bump(scratch, ['0.10.0'])).toMatchObject({ status: 0, stderr: '', stdout: 'v0.10.0\n' })
    expect(await readFile(join(scratch, 'package.json'), 'utf8')).toBe(MANIFEST.replace('0.1.0', '0.10.0'))
  })

  test.for(['--minor', '--major --patch', 'v0.2.0', '0.2', '0.02.0', '0.2.0-rc.1'])(
    'fails leaving the version where it stands on `%s`',
    async (words, { expect, scratch }) => {
      expect(await bump(scratch, words.split(' '))).toMatchObject({
        status: 2,
        stderr:
          `\`${words}\` is no flag or version \`repo:bump\` takes, which are ` +
          '`--major`, `--patch`, and a version such as `0.2.1`\n',
        version: '0.1.0'
      })
    }
  )

  test.for([
    { given: '0.1.0', present: '0.1.0' },
    { given: '0.0.9', present: '0.1.0' },
    { given: '0.9.0', present: '0.10.0' }
  ])('refuses `$given`, which is not above `$present`', async ({ given, present }, { expect, scratch }) => {
    expect(await bump(scratch, [given], present)).toMatchObject({
      status: 2,
      stderr: `\`${given}\` is no version above \`${present}\`, the one \`package.json\` names\n`,
      version: present
    })
  })
})
