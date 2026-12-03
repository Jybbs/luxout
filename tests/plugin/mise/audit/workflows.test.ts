import { describe, expect } from 'vitest'

import { Actions }       from '../../../../.mise/audit/actions.ts'
import { Audit }         from '../../../../.mise/audit/audit.ts'
import { TaskList }      from '../../../../.mise/audit/tasks.ts'
import { Workflows }     from '../../../../.mise/audit/workflows.ts'
import { listing, mise } from '../../common/mise.js'
import { plant, test }   from '../../common/scratch.js'

const CANCEL    = "${{ github.event_name == 'pull_request' && !github.event.pull_request.draft }}"
const COMMIT    = '3d3c42e5aac5ba805825da76410c181273ba90b1'
const DRAFT     = '!github.event.pull_request.draft'
const FILE      = '.github/workflows/ci.yml'
const GUARD     = `\${{ ${DRAFT} }}`
const OTHER     = '2d8d4cafcbd33be2ea37d2b6f5ad595363d1f1ca'
const PROVISION = 'inputs:\n  tools:\n    required: true\nruns:\n  using: composite\n'
const PULL      = / {2}pull_request:\n.*\n/
const TASKS     = '["repo:verify:checks"]\n\n["plugin:cover"]\n\n["plugin:lint"]\n\n["plugin:test:22"]\n'
const TRIGGERS  = /on:\n[\s\S]*?workflow_dispatch:/
const CI        = [
  'name: 🔆 CI',
  'on:',
  '  pull_request:',
  '    types: [opened, synchronize, reopened, ready_for_review]',
  '  workflow_dispatch:',
  'concurrency:',
  `  cancel-in-progress: ${CANCEL}`,
  '  group: ${{ github.workflow }}-${{ github.ref }}',
  'jobs:',
  '  check:',
  `    if: ${GUARD}`,
  '    runs-on: ubuntu-26.04',
  '    timeout-minutes: 15',
  '    strategy:',
  '      matrix:',
  '        include:',
  '          - task: plugin:cover',
  '            tools: bun node',
  '          - task: plugin:test:22',
  '            tools: bun node@22.23.3',
  '    steps:',
  `      - uses: actions/checkout@${COMMIT} # v7.0.1`,
  '      - uses: $/.github/actions/provision',
  '        with:',
  '          tools: ${{ matrix.tools }}',
  '      - run: mise run "$TASK"',
  '  brief:',
  '    name: ✨ Reading',
  `    if: always() && ${DRAFT}`,
  '    needs: [check]',
  '    runs-on: ubuntu-26.04',
  '    timeout-minutes: 5',
  '    steps:',
  '      - run: mise run gha:brief >> "$GITHUB_STEP_SUMMARY"'
].join('\n')

const PRESS = [
  '  press:',
  `    if: ${GUARD}`,
  '    runs-on: ubuntu-26.04',
  '    timeout-minutes: 15',
  '    steps:',
  '      - name: Build the site',
  '        id: press',
  '        run: mise run --report-file "$RUNNER_TEMP/report-press.json" site:press',
  '      - name: Bundle',
  '        run: mise run --skip-deps site:inspect',
  '      - name: Links',
  "        if: ${{ !cancelled() && steps.press.outcome == 'success' }}",
  '        run: mise run --skip-deps site:linkcheck'
].join('\n')

const LINKS = `${CI.replace('needs: [check]', 'needs: [check, press]')}\n${PRESS}`

const audit = async (scratch: string, text: string, actions = new Actions({})) =>
  new Workflows({ [FILE]: text }).findings(actions, await tasks(scratch))

async function tasks(scratch: string): Promise<TaskList> {
  const listed = listing(scratch, [
    { name: 'repo:verify:checks', run: [{ tasks: ['plugin:cover'] }] },
    { name: 'plugin:cover', run: ['vitest'] },
    { name: 'plugin:lint', run: ['oxlint'] },
    { name: 'plugin:test:22', run: ['vitest'], tools: { node: '22.23.3' } }
  ].map((task) => ({ ...task, source: '.mise/tasks/plugin.toml' })))

  await plant(scratch, { '.mise/tasks/plugin.toml': TASKS })

  return TaskList.read(new Audit(scratch, mise(listed)))
}

test('reports nothing on a workflow meeting every check', async ({ scratch }) => {
  expect(await audit(scratch, CI)).toEqual([])
})

describe('a workflow on its own', () => {
  test.for([
    {
      line  : 3,
      name  : 'a `schedule` trigger in a mapping',
      text  : CI.replace('on:\n', "on:\n  schedule:\n    - cron: '0 0 * * *'\n"),
      title : 'Schedule trigger'
    },
    {
      line  : 2,
      name  : 'a `schedule` trigger in a list',
      text  : CI.replace(TRIGGERS, 'on: [push, schedule]'),
      title : 'Schedule trigger'
    },
    {
      line  : 2,
      name  : 'a `schedule` trigger written as a bare string',
      text  : CI.replace(TRIGGERS, 'on: schedule'),
      title : 'Schedule trigger'
    },
    {
      line  : 3,
      name  : 'a workflow `pull_request` triggers with no `concurrency` key',
      text  : CI.replace(/concurrency:\n.*\n.*\n/, ''),
      title : 'Concurrency'
    },
    {
      line  : 7,
      name  : 'a workflow `pull_request` triggers whose `cancel-in-progress` is `false`',
      text  : CI.replace(CANCEL, 'false'),
      title : 'Concurrency'
    },
    {
      line  : 7,
      name  : 'a workflow `pull_request` triggers whose group leaves `cancel-in-progress` unset',
      text  : CI.replace(/ {2}cancel-in-progress.*\n/, ''),
      title : 'Concurrency'
    },
    {
      line  : 6,
      name  : 'a workflow `pull_request` triggers whose group is a bare string',
      text  : CI.replace(/concurrency:\n.*\n.*\n/, 'concurrency: ${{ github.workflow }}-${{ github.ref }}\n'),
      title : 'Concurrency'
    },
    {
      line  : 8,
      name  : 'a group that reads no `github.ref`',
      text  : CI.replace('-${{ github.ref }}', ''),
      title : 'Concurrency'
    },
    {
      line  : 8,
      name  : 'a group keyed on `github.head_ref` rather than `github.ref`',
      text  : CI.replace('${{ github.ref }}', '${{ github.head_ref }}'),
      title : 'Concurrency'
    },
    {
      line  : 7,
      name  : '`cancel-in-progress` on every run',
      text  : CI.replace(CANCEL, 'true'),
      title : 'Concurrency'
    },
    {
      line  : 7,
      name  : '`cancel-in-progress` on each pull-request run, a draft one included',
      text  : CI.replace(CANCEL, "${{ github.event_name == 'pull_request' }}"),
      title : 'Concurrency'
    },
    {
      line  : 7,
      name  : '`cancel-in-progress` whose `||` lets every run cancel',
      text  : CI.replace(CANCEL, CANCEL.replace(' }}', ' && x || true }}')),
      title : 'Concurrency'
    },
    {
      line  : 10,
      name  : 'a job with no `timeout-minutes`',
      text  : CI.replace('    timeout-minutes: 15\n', ''),
      title : 'Job timeout'
    },
    {
      line  : 1,
      name  : 'no `jobs` at all',
      text  : CI.slice(0, CI.indexOf('jobs:')),
      title : 'Reading gate'
    },
    {
      line  : 10,
      name  : 'no `✨ Reading` gate',
      text  : CI.replace('✨ Reading', 'Reading'),
      title : 'Reading gate'
    },
    {
      line  : 29,
      name  : 'a gate that runs only while every job passes',
      text  : CI.replace('always()', 'success()'),
      title : 'Reading gate'
    },
    {
      line  : 30,
      name  : 'a gate that waits on no `check`',
      text  : CI.replace('needs: [check]', 'needs: []'),
      title : 'Reading gate'
    },
    {
      line  : 27,
      name  : 'a gate with no `needs`',
      text  : CI.replace('    needs: [check]\n', ''),
      title : 'Reading gate'
    },
    {
      line  : 26,
      name  : 'a job other than the gate writing the step summary',
      text  : CI.replace('mise run "$TASK"', 'mise run "$TASK" >> "$GITHUB_STEP_SUMMARY"'),
      title : 'Step summary'
    },
    {
      line  : 10,
      name  : 'a job of a `pull_request` workflow with no draft guard',
      text  : CI.replace(`    if: ${GUARD}\n`, ''),
      title : 'Draft guard'
    },
    {
      line  : 29,
      name  : 'a gate guarded by `always()` alone',
      text  : CI.replace(`always() && ${DRAFT}`, 'always()'),
      title : 'Draft guard'
    },
    {
      line  : 11,
      name  : 'a draft guard `||` joins to another condition',
      text  : CI.replace(GUARD, `\${{ ${DRAFT} && success() || github.actor == 'x' }}`),
      title : 'Draft guard'
    },
    {
      line  : 11,
      name  : 'a draft guard inside a negated group',
      text  : CI.replace(GUARD, `\${{ !(github.actor == 'x' && ${DRAFT} && success()) }}`),
      title : 'Draft guard'
    },
    {
      line  : 11,
      name  : 'a draft guard after a quoted parenthesis',
      text  : CI.replace(GUARD, `\${{ github.head_ref == '(' || github.actor == ')' && ${DRAFT} }}`),
      title : 'Draft guard'
    },
    {
      line  : 11,
      name  : 'a draft guard inside a quoted string',
      text  : CI.replace(GUARD, `\${{ github.actor == 'x && ${DRAFT} && y' }}`),
      title : 'Draft guard'
    },
    {
      line  : 4,
      name  : 'activity types that leave out `ready_for_review`',
      text  : CI.replace(', ready_for_review', ''),
      title : 'Draft guard'
    },
    {
      line  : 3,
      name  : 'a `pull_request` trigger on its default activity types',
      text  : CI.replace(/ {4}types.*\n/, ''),
      title : 'Draft guard'
    },
    {
      line  : 2,
      name  : 'a `pull_request` trigger in a list',
      text  : CI.replace(TRIGGERS, 'on: [pull_request, workflow_dispatch]'),
      title : 'Draft guard'
    }
  ])('reports $name', async ({ line, text, title }, { scratch }) => {
    expect(await audit(scratch, text)).toMatchObject([{ spot: { file: FILE, line }, title }])
  })

  test('reports a gate with no condition, unguarded and without `always()`', async ({ scratch }) => {
    expect(await audit(scratch, CI.replace(`    if: always() && ${DRAFT}\n`, ''))).toMatchObject([
      { spot: { file: FILE, line: 27 }, title: 'Draft guard' },
      { spot: { file: FILE, line: 27 }, title: 'Reading gate' }
    ])
  })

  test.for([
    {
      name : 'a workflow `pull_request` does not trigger, with no `concurrency` key',
      text : CI.replace(PULL, '').replace(/concurrency:\n.*\n.*\n/, '')
    },
    {
      name : 'a workflow `pull_request` does not trigger, whose jobs carry no draft guard',
      text : CI
        .replace(PULL, '')
        .replace(`    if: ${GUARD}\n`, '')
        .replace(` && ${DRAFT}`, '')
    },
    {
      name : 'a draft guard `&&` joins to another condition',
      text : CI.replace(GUARD, `\${{ github.actor != 'x' && ${DRAFT} }}`)
    },
    {
      name : 'a draft guard `&&` joins to a group holding `||` and a call',
      text : CI.replace(GUARD, `\${{ (contains(github.event.pull_request.labels.*.name, 'ci') `
                             + `|| github.actor == 'x') && ${DRAFT} }}`)
    },
    {
      name : 'a workflow `pull_request` does not trigger, whose `cancel-in-progress` is `false`',
      text : CI
        .replace(PULL, '')
        .replace(CANCEL, 'false')
    },
    {
      name : 'a gate under `${{ always() && !github.event.pull_request.draft }}`',
      text : CI.replace(`if: always() && ${DRAFT}`, `if: \${{ always() && ${DRAFT} }}`)
    },
    {
      name : 'a gate whose `needs` names one job as a string',
      text : CI.replace('needs: [check]', 'needs: check')
    },
    {
      name : 'a job calling a reusable workflow, which takes no `timeout-minutes`',
      text : CI
        .replace('  brief:', `  call:\n    if: ${GUARD}\n`
                           + `    uses: o/r/.github/workflows/x.yml@${COMMIT} # v7.0.1\n  brief:`)
        .replace('[check]', '[call, check]')
    },
    {
      name : 'a matrix row naming no task',
      text : CI.replace('- task: plugin:cover\n            tools: bun node', '- os: linux')
    }
  ])('passes $name', async ({ text }, { scratch }) => {
    expect(await audit(scratch, text)).toEqual([])
  })

  test('reports a workflow that fails to parse rather than throwing', async ({ scratch }) => {
    expect(await audit(scratch, `${CI}\n  - [`))
      .toContainEqual(expect.objectContaining({ title: 'Parse error' }))
  })
})

describe('the workflows together', () => {
  test.for([
    {
      line    : 12,
      message : '`ubuntu-latest` names no versioned runner image',
      name    : 'a `-latest` alias',
      text    : CI.replace('runs-on: ubuntu-26.04', 'runs-on: ubuntu-latest')
    },
    {
      line    : 31,
      message : `\`ubuntu-24.04\` differs from \`ubuntu-26.04\`, the image ${FILE}:12 names`,
      name    : 'two images',
      text    : CI.replace(/(brief:[\s\S]*)ubuntu-26.04/, '$1ubuntu-24.04')
    },
    {
      line    : 35,
      message : `\`actions/checkout\` pins ${OTHER}, whereas ${FILE}:22 pins ${COMMIT}`,
      name    : 'an action pinned to two commits',
      text    : CI.replace(
        'mise run gha:brief',
        `x\n      - uses: actions/checkout@${OTHER} # v7.0.0\n      - run: x`
      )
    },
    {
      line    : 25,
      message : '`$/.github/actions/provision` declares no input `tool`',
      name    : 'an input the composite action does not declare',
      text    : CI.replace('tools: ${{ matrix.tools }}', 'tool: ${{ matrix.tools }}')
    },
    {
      line    : 17,
      message : 'Row `plugin:lint` runs a task `repo:verify:checks` leaves out, '
              + 'so `mise run ci` passes where the row fails',
      name    : 'a row whose task repo:verify:checks leaves out',
      text    : CI.replace('task: plugin:cover', 'task: plugin:lint')
    },
    {
      line    : 17,
      message : 'Row `plugin:pack` runs a task `repo:verify:checks` leaves out, '
              + 'so `mise run ci` passes where the row fails',
      name    : 'a row naming a task mise does not list',
      text    : CI.replace('task: plugin:cover', 'task: plugin:pack')
    },
    {
      line    : 19,
      message : 'Row `plugin:test:22` installs no `node@22.23.3`, the release its task runs on',
      name    : 'a row naming no tools',
      text    : CI.replace('            tools: bun node@22.23.3\n', '')
    }
  ])('reports $name', async ({ line, message, text }, { scratch }) => {
    const actions = new Actions({ '.github/actions/provision/action.yml': PROVISION })

    expect(await audit(scratch, text, actions)).toMatchObject([{ message, spot: { file: FILE, line } }])
  })

  test('reports a row naming a release its task does not run on', async ({ scratch }) => {
    expect(await audit(scratch, CI.replace('node@22.23.3', 'node@22.23.2'))).toMatchObject([
      { message: 'Row `plugin:test:22` installs no `node@22.23.3`, the release its task runs on' },
      { message: 'Row `plugin:test:22` installs `node@22.23.2`, a release its task does not declare' }
    ].map((finding) => ({ ...finding, spot: { line: 20 } })))
  })

  test('holds the pins in a composite action to those in every workflow', async ({ scratch }) => {
    const actions = new Actions({
      '.github/actions/a/action.yml': `runs:\n  steps:\n    - uses: actions/checkout@${OTHER} # v7.0.0\n`
    })

    expect(await audit(scratch, CI, actions)).toMatchObject([{
      message : `\`actions/checkout\` pins ${OTHER}, whereas ${FILE}:22 pins ${COMMIT}`,
      spot    : { file: '.github/actions/a/action.yml', line: 3 }
    }])
  })
})

describe('a job that builds the site', () => {
  test('reports nothing on checks that reuse the build', async ({ scratch }) => {
    expect(await audit(scratch, LINKS)).toEqual([])
  })

  test.for([
    {
      name : 'a build step writing its report file with an equals sign',
      text : LINKS.replace('--report-file "$RUNNER_TEMP', '--report-file="$RUNNER_TEMP')
    },
    {
      name : 'a check step passing its report file before `--skip-deps`',
      text : LINKS.replace(
        'mise run --skip-deps site:inspect',
        'mise run --report-file "$RUNNER_TEMP/report-inspect.json" --skip-deps site:inspect'
      )
    },
    {
      name : 'a check step whose report file path holds an expression',
      text : LINKS.replace(
        'mise run --skip-deps site:inspect',
        'mise run --report-file "${{ runner.temp }}/report-inspect.json" --skip-deps site:inspect'
      )
    },
    {
      name : 'a check step whose single-quoted report file path holds an expression',
      text : LINKS.replace(
        'mise run --skip-deps site:inspect',
        "mise run --report-file '${{ runner.temp }}/report-inspect.json' --skip-deps site:inspect"
      )
    }
  ])('reports nothing on $name', async ({ text }, { scratch }) => {
    expect(await audit(scratch, text)).toEqual([])
  })

  test.for([
    {
      line    : 46,
      message : 'Step `Links` joins no `!cancelled()` and `steps.press.outcome==\'success\'` to its `if`',
      name    : 'a link step reading a failed build',
      text    : LINKS.replace("outcome == 'success'", "outcome == 'failure'")
    },
    {
      line    : 45,
      message : 'Step `Links` joins no `!cancelled()`',
      name    : 'a link step with no `if`',
      text    : LINKS.replace(/ {8}if: \$\{\{ !cancelled.*\n/, '')
    },
    {
      line    : 46,
      message : 'Step `Links` joins no `!cancelled()`',
      name    : 'a link step whose `if` omits `!cancelled()`',
      text    : LINKS.replace('!cancelled() && ', '')
    },
    {
      line    : 43,
      message : 'Step `Bundle` runs after the site build without `--skip-deps`',
      name    : 'a check step that builds the site again',
      text    : LINKS.replace('mise run --skip-deps site:inspect', 'mise run site:inspect')
    },
    {
      line    : 43,
      message : 'Step `Bundle` runs after the site build without `--skip-deps`',
      name    : 'a check step passing `--skip-deps` to its task',
      text    : LINKS.replace('mise run --skip-deps site:inspect', 'mise run site:inspect --skip-deps')
    },
    {
      line    : 43,
      message : 'Step `Bundle` runs after the site build without `--skip-deps`',
      name    : 'a check step that runs its task without `mise run`',
      text    : LINKS.replace('mise run --skip-deps site:inspect', 'mise site:inspect')
    },
    {
      line    : 43,
      message : 'Step `Bundle` runs after the site build without `--skip-deps`',
      name    : 'a check step whose second task builds the site again',
      text    : LINKS.replace('site:inspect', 'site:inspect && mise run site:pack')
    },
    {
      line    : 43,
      message : 'Step `Bundle` runs after the site build without `--skip-deps`',
      name    : 'a check step after a build step that passes its task a flag',
      text    : LINKS
        .replace('mise run --report', 'mise run --quiet --report')
        .replace('mise run --skip-deps site:inspect', 'mise run site:inspect')
    },
    {
      line    : 40,
      message : 'Step `Build the site` builds the site without `--report-file`',
      name    : 'a build step with no report file',
      text    : LINKS.replace('--report-file "$RUNNER_TEMP/report-press.json" ', '')
    },
    {
      line    : 40,
      message : 'Step `Build the site` builds the site without `--report-file`',
      name    : 'a build step passing `--report-file` to its task',
      text    : LINKS.replace(
        '--report-file "$RUNNER_TEMP/report-press.json" site:press',
        'site:press --report-file "$RUNNER_TEMP/report-press.json"'
      )
    },
    {
      line    : 40,
      message : 'Step `Build the site` builds the site without `--report-file`',
      name    : 'a build step passing a flag, then its task, then `--report-file`',
      text    : LINKS.replace(
        '--report-file "$RUNNER_TEMP/report-press.json" site:press',
        '--quiet site:press --report-file "$RUNNER_TEMP/report-press.json"'
      )
    },
    {
      line    : 45,
      message : 'Step `Links` runs after the site build without `--skip-deps`',
      name    : 'a link step that builds the site again',
      text    : LINKS.replace('--skip-deps site:linkcheck', 'site:linkcheck')
    }
  ])('reports $name', async ({ line, message, text }, { scratch }) => {
    const [finding, ...rest] = await audit(scratch, text)

    expect(rest).toEqual([])
    expect(finding).toMatchObject({ spot: { file: FILE, line }, title: 'Site build' })
    expect(finding?.message).toContain(message)
  })

  test('reports nothing on a later step that runs no command', async ({ scratch }) => {
    const step = [
      '',
      `      - uses: actions/checkout@${COMMIT} # v7.0.1`,
      "        if: ${{ !cancelled() && steps.press.outcome == 'success' }}"
    ].join('\n')

    expect(await audit(scratch, LINKS + step)).toEqual([])
  })

  test('reports nothing on a failure-reporting step gated on `failure()`', async ({ scratch }) => {
    const step = [
      '',
      '      - name: Name the failed task',
      '        if: ${{ failure() }}',
      '        run: mise run --skip-deps gha:report'
    ].join('\n')

    expect(await audit(scratch, LINKS + step)).toEqual([])
  })

  test('reports a failure-reporting step that reads a good build', async ({ scratch }) => {
    const step = [
      '',
      '      - name: Name the failed task',
      "        if: ${{ !cancelled() && steps.press.outcome == 'success' && failure() }}",
      '        run: mise run --skip-deps gha:report'
    ].join('\n')

    const [finding, ...rest] = await audit(scratch, LINKS + step)

    expect(rest).toEqual([])
    expect(finding).toMatchObject({ spot: { file: FILE, line: 49 }, title: 'Site build' })
    expect(finding?.message).toContain('leave that task unnamed')
  })

  test('reports a failure-reporting step that reads another step', async ({ scratch }) => {
    const step = [
      '',
      '      - name: Name the failed task',
      "        if: ${{ failure() && steps.links.outcome == 'failure' }}",
      '        run: mise run --skip-deps gha:report'
    ].join('\n')

    const [finding, ...rest] = await audit(scratch, LINKS + step)

    expect(rest).toEqual([])
    expect(finding).toMatchObject({ spot: { file: FILE, line: 49 }, title: 'Site build' })
    expect(finding?.message).toContain('leave that task unnamed')
  })

  test('reports no `id` on a build step that one step follows', async ({ scratch }) => {
    const text = LINKS.replace('        id: press\n', '').replace(/ {6}- name: Links\n[\s\S]*$/, '')

    expect(await audit(scratch, text)).toEqual([])
  })

  test('names an unnamed step by its command or its action', async ({ scratch }) => {
    const text = LINKS
      .replace('      - name: Bundle\n        run', '      - run')
      .replace('--skip-deps site:inspect', 'site:inspect')
      .concat(`\n      - uses: actions/checkout@${COMMIT} # v7.0.1`)

    expect((await audit(scratch, text)).map(({ message }) => message)).toEqual([
      expect.stringContaining('Step `mise run site:inspect` runs after'),
      expect.stringContaining(`Step \`actions/checkout@${COMMIT}\` joins no`)
    ])
  })

  test('reports a build step that sets no `id` once two steps follow it', async ({ scratch }) => {
    expect(await audit(scratch, LINKS.replace('        id: press\n', ''))).toMatchObject([
      { message: expect.stringContaining('Step `Build the site` builds the site and sets no `id`') },
      { message: expect.stringContaining("and `steps.<id>.outcome=='success'`") }
    ])
  })
})

test('reads no row against a task list mise failed to print', ({ scratch }) => {
  const tasks = TaskList.read(new Audit(scratch, () => ({ stderr: 'mise ERROR', stdout: '' })))

  expect(new Workflows({ [FILE]: CI }).findings(new Actions({}), tasks)).toEqual([])
})

test('reads every workflow under .github/workflows/ from the checkout', async ({ scratch }) => {
  await plant(scratch, {
    '.github/a.yml'            : 'jobs:\n  c:\n    timeout-minutes: 1\n',
    '.github/workflows/a.yml'  : 'jobs:\n  a:\n    timeout-minutes: 1\n',
    '.github/workflows/b.yaml' : 'jobs:\n  b:\n    timeout-minutes: 1\n'
  })

  const findings = Workflows.read(new Audit(scratch)).findings(new Actions({}), await tasks(scratch))

  expect(new Set(findings.map(({ spot }) => spot.file)))
    .toEqual(new Set(['.github/workflows/a.yml', '.github/workflows/b.yaml']))
})
