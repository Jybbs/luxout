/** @module-tag spawns */
import { readFile } from 'node:fs/promises'
import { join }     from 'node:path'

import { branch, start } from '../../../common/repository.js'
import { plant, test }   from '../../../common/scratch.js'
import { sync }          from '../../../common/sync.js'

const BOTH   = 'plugin=true\nsite=true\n'
const PLUGIN = 'plugin=true\nsite=false\n'
const SITE   = 'plugin=false\nsite=true\n'

async function select(scratch: string, event = 'pull_request', base = 'origin/main') {
  const output = join(scratch, 'outputs')
  const run    = await sync(scratch, 'gha:paths', {
    env: { GITHUB_EVENT_NAME: event, GITHUB_OUTPUT: output, PR_BASE: base, PR_HEAD: 'HEAD' }
  })

  return { output: await readFile(output, 'utf8'), status: run.status }
}

test.for([
  { file: '.mise/tasks/site/affected', output: BOTH },
  { file: '.mise/tasks/site/cover', output: BOTH },
  { file: '.mise/tasks/site/press', output: SITE },
  { file: '.mise/tasks/site/test', output: BOTH },
  { file: 'site/index.md', output: SITE },
  { file: 'site/settings/location.md', output: SITE },
  { file: 'tests/site/a file\nwith a newline.test.ts', output: SITE },
  { file: 'tests/plugin/config/settings.test.ts', output: PLUGIN },
  { file: 'tests/plugin/ui/public/page.test.ts', output: PLUGIN },
  { file: 'site/.vitepress/lib/settings/rows.ts', output: BOTH },
  { file: 'site/.vitepress/theme/components/search/settings-page.tsx', output: BOTH },
  { file: 'site/.vitepress/theme/components/settings/settings-reference.tsx', output: BOTH },
  { file: 'tests/site/common/data/settings.ts', output: BOTH },
  { file: 'tests/site/common/modules.ts', output: BOTH },
  { file: 'tests/site/lib/settings/rows.test.ts', output: BOTH },
  { file: 'tests/site/theme/components/settings/settings-reference.test.ts', output: BOTH },
  { file: 'src/config/settings.ts', output: BOTH },
  { file: 'src/ui/public/block.ts', output: BOTH },
  { file: 'tests/plugin/common/paths.ts', output: BOTH },
  { file: 'site/.vitepress/vitest.config.ts', output: BOTH },
  { file: 'bun.lock', output: BOTH },
  { file: 'unclassified', output: BOTH }
])('selects suites after deleting $file', async ({ file, output }, { expect, scratch }) => {
  await plant(scratch, { [file]: 'old\n' })
  await branch(file, scratch, true)

  expect(await select(scratch)).toEqual({ output, status: 0 })
})

test('keeps both sides of a rename from the plugin to the site', async ({ expect, scratch }) => {
  await plant(scratch, { 'tests/plugin/a.ts': 'a\n', 'site/index.md': '' })
  const git = start(scratch)

  git('mv', 'tests/plugin/a.ts', 'site/a.ts')
  git('commit', '--message', 'Move')
  expect(await select(scratch, 'pull_request', 'HEAD^')).toEqual({ output: BOTH, status: 0 })
})

test.for([
  { base: 'origin/main', event: 'workflow_dispatch', name: 'manual dispatch' },
  { base: 'HEAD', event: 'pull_request', name: 'an empty diff' },
  { base: 'missing', event: 'pull_request', name: 'an unavailable merge base' }
])('runs both suites for $name', async ({ base, event }, { expect, scratch }) => {
  await plant(scratch, { 'site/index.md': 'first\n' })
  await branch('site/index.md', scratch)

  expect(await select(scratch, event, base)).toEqual({ output: BOTH, status: 0 })
})
