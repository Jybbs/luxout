/** @module-tag spawns */
import { readFile } from 'node:fs/promises'
import { join }     from 'node:path'

import { describe } from 'vitest'

import { plant, test } from '../../../common/scratch.js'
import { sync }        from '../../../common/sync.js'

interface Task {
  exit_code : number | null
  name      : string
  status    : string
}

const report = (...tasks: Task[]) => JSON.stringify({ status: 'failed', tasks, version: 1 })
const task   = (name: string, status: string, exit_code: number | null = null) =>
  ({ exit_code, name, status })

async function reported(scratch: string, reports: Record<string, string>) {
  await plant(scratch, reports)

  const { status, stdout } = await sync(scratch, 'gha:report', {
    env: { ROW: '🗜️ Build', RUNNER_TEMP: scratch }
  })

  const failed = await readFile(join(scratch, 'failed.json'), 'utf8').catch(() => undefined)

  return { failed: failed && JSON.parse(failed), status, stdout }
}

describe.concurrent('gha:report', () => {
  test('names the failed dependency of a row, leaving the tasks that never ran', async ({
    expect,
    scratch
  }) => {
    const run = report(task('plugin:bake', 'failed', 1), task('plugin:build', 'not_run'))

    expect(await reported(scratch, { 'report-run.json': run })).toEqual({
      failed : { row: '🗜️ Build', tasks: [{ exit: 1, name: 'plugin:bake' }] },
      status : 0,
      stdout : '::error title=Failed task::🗜️ Build failed at `plugin:bake` with exit code 1\n'
    })
  })

  test('reads each report of a row, naming the failed task of each', async ({ expect, scratch }) => {
    const reports = {
      'report-inspect.json'   : report(task('site:inspect', 'passed', 0)),
      'report-linkcheck.json' : report(task('site:linkcheck', 'failed', 2)),
      'report-press.json'     : report(task('site:press', 'passed', 0))
    }

    expect(await reported(scratch, reports)).toEqual({
      failed : { row: '🗜️ Build', tasks: [{ exit: 2, name: 'site:linkcheck' }] },
      status : 0,
      stdout : '::error title=Failed task::🗜️ Build failed at `site:linkcheck` with exit code 2\n'
    })
  })

  test('names a task that failed to start without an exit code', async ({ expect, scratch }) => {
    const { stdout } = await reported(scratch, { 'report-run.json': report(task('plugin:lint', 'failed')) })

    expect(stdout).toBe('::error title=Failed task::🗜️ Build failed at `plugin:lint`\n')
  })

  test('writes nothing where no task failed', async ({ expect, scratch }) => {
    const run = report(task('plugin:lint', 'passed', 0))

    expect(await reported(scratch, { 'report-run.json': run })).toEqual({
      failed : undefined,
      status : 0,
      stdout : ''
    })
  })

  test('writes nothing where the run left no report', async ({ expect, scratch }) => {
    expect(await reported(scratch, {})).toEqual({ failed: undefined, status: 0, stdout: '' })
  })
})
