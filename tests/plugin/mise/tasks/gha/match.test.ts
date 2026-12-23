/** @module-tag spawns */
import { describe } from 'vitest'

import { plant, test } from '../../../common/scratch.js'
import { sync } from '../../../common/sync.js'

async function match(scratch: string, tag: string | undefined, version: string) {
  await plant(scratch, { 'package.json': JSON.stringify({ version }) })

  const { status, stderr } = await sync(scratch, 'gha:match', { env: { GITHUB_REF_NAME: tag } })

  return { status, stderr }
}

describe.concurrent('gha:match', () => {
  test('passes where the release tag equals the version package.json carries', async ({
    expect,
    scratch
  }) => {
    expect(await match(scratch, '0.1.0', '0.1.0')).toEqual({ status: 0, stderr: '' })
  })

  test('fails where no release tag is set', async ({ expect, scratch }) => {
    expect(await match(scratch, undefined, '0.1.0')).toEqual({
      status: 1,
      stderr: expect.stringContaining('GITHUB_REF_NAME: unbound variable')
    })
  })

  test.for([
    { tag: '0.1.1', version: '0.1.0' },
    { tag: 'v0.1.0', version: '0.1.0' }
  ])(
    'fails where the tag $tag differs from the version $version',
    async ({ tag, version }, { expect, scratch }) => {
      expect(await match(scratch, tag, version)).toEqual({
        status: 1,
        stderr: `package.json carries version ${version}, whereas the release is tagged ${tag}\n`
      })
    }
  )
})
