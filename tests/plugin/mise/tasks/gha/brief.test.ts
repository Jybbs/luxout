/** @module-tag spawns */
import { readFile } from 'node:fs/promises'
import { join }     from 'node:path'

import { describe } from 'vitest'

import { plant, test } from '../../../common/scratch.js'
import { sync }        from '../../../common/sync.js'

interface Need {
  outputs : Record<string, string>
  result  : string
}

async function brief(needs: Record<string, Need>, scratch: string, failed: Record<string, unknown> = {}) {
  const summary = join(scratch, 'summary.md')

  await plant(scratch, Object.fromEntries(
    Object.entries(failed).map(([file, row]) => [`failed/${file}/failed.json`, JSON.stringify(row)])
  ))

  const { status } = await sync(scratch, 'gha:brief', {
    env: { FAILED_DIR: join(scratch, 'failed'), GITHUB_STEP_SUMMARY: summary, NEEDS: JSON.stringify(needs) }
  })

  return { status, summary: await readFile(summary, 'utf8') }
}

const need = (result: string, outputs: Record<string, string> = {}) => ({ outputs, result })

describe.concurrent('gha:brief', () => {
  test('writes a row naming each job and its result, and passes where none failed', async ({
    expect,
    scratch
  }) => {
    expect(await brief({ check: need('success'), press: need('skipped') }, scratch)).toEqual({
      status  : 0,
      summary : '| **Job** | **Result** |\n|---|---|\n| `check` | success |\n| `press` | skipped |\n'
    })
  })

  test('lists each output beneath the results, leaving out an empty one', async ({ expect, scratch }) => {
    const draft = { state: 'created', url: 'https://github.com/Jybbs/luxout/releases', version: '' }
    const pack  = { tarball: 'homebridge-luxout-0.2.0.tgz' }

    expect(await brief({ draft: need('success', draft), pack: need('success', pack) }, scratch)).toEqual({
      status  : 0,
      summary : '| **Job** | **Result** |\n|---|---|\n| `draft` | success |\n| `pack` | success |\n\n'
              + '| **Output** | **Value** |\n|---|---|\n| `draft.state` | created |\n'
              + '| `draft.url` | https://github.com/Jybbs/luxout/releases |\n'
              + '| `pack.tarball` | homebridge-luxout-0.2.0.tgz |\n'
    })
  })

  test('lists the failed task each row names beneath the results', async ({ expect, scratch }) => {
    const failed = {
      'failed-1'     : { row: '🗜️ Build', tasks: [{ exit: 1, name: 'plugin:bake' }] },
      'failed-press' : { row: '⛓️ Links', tasks: [{ exit: 2, name: 'site:inspect' }] }
    }

    expect(await brief({ check: need('failure'), press: need('failure') }, scratch, failed)).toEqual({
      status  : 1,
      summary : '| **Job** | **Result** |\n|---|---|\n| `check` | failure |\n| `press` | failure |\n\n'
              + '| **Row** | **Failed task** |\n|---|---|\n| 🗜️ Build | `plugin:bake` |\n'
              + '| ⛓️ Links | `site:inspect` |\n'
    })
  })

  test('lists the failed task of a lone failed row', async ({ expect, scratch }) => {
    const row = { row: '🗜️ Build', tasks: [{ exit: 1, name: 'plugin:bake' }] }

    await plant(scratch, { 'failed/failed.json': JSON.stringify(row) })

    const { summary } = await brief({ check: need('failure') }, scratch)

    expect(summary).toContain('| 🗜️ Build | `plugin:bake` |')
  })

  test.for(['failure', 'cancelled'])('fails where a job reports %s', async (result, { expect, scratch }) => {
    expect((await brief({ check: need('success'), press: need(result) }, scratch)).status).toBe(1)
  })
})
