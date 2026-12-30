/** @module-tag spawns */
import { describe } from 'vitest'

import { PACKAGES, VET } from '../../../common/mise.js'
import { plant, test } from '../../../common/scratch.js'
import { type Answer, sync } from '../../../common/sync.js'

interface Setup {
  accept?: string
  audit?: Record<string, unknown>
  ignore?: string
  live?: Record<string, unknown>
  mise?: Answer
  tools?: Record<string, { version: string }[]>
}

const ADVISORY = 'GHSA-aaaa-bbbb-cccc'
const BUN = PACKAGES.map(dir => ['bun', 'audit', '--cwd', dir, '--json'])
const FOUND = {
  'engine.io': [
    {
      id: 1,
      url: `https://github.com/advisories/${ADVISORY}`,
      vulnerable_versions: '<6.6.12'
    }
  ]
}
const LIST = { bun: [{ version: '1.4.4' }], jq: [{ version: '1.8.2' }] }
const MISE = ['mise', 'audit', '--json', 'bun@1.4.4', 'jq@1.8.2']
const PATCHED = (fixed: string | null): unknown => ({
  vulnerabilities: [{ first_patched_version: fixed, package: { name: 'engine.io' } }]
})
const REPORT = { unchecked: [], vulnerabilities: [] }
const STALE =
  `\`${ADVISORY} engine.io tests/plugin/homebridge\` matches no advisory, ` +
  'so delete it from `AUDIT_ACCEPT` in .mise/config.toml\n'
const TOOL = {
  aliases: [],
  fixed: ['1.8.3'],
  id: 'GO-2026-0001',
  severity: null,
  summary: 'A flaw',
  tool: 'jq',
  url: 'https://osv.dev/vulnerability/GO-2026-0001',
  version: '1.8.2'
}

const json = (value: unknown, status = 0): Answer => ({ status, stdout: JSON.stringify(value) })

/**
 * Runs the task over stand-ins for `mise` and `bun`, where `tools` lists the
 * pins `mise ls` reports, `mise` answers `mise audit`, and `audit` maps each
 * package directory to the report `bun audit` prints there, answered with
 * `accept` as the `AUDIT_ACCEPT` variable, `ignore` as the `AUDIT_IGNORE`
 * variable, and `live` as the stand-in `gh`.
 */
async function audit(
  scratch: string,
  { accept = '', audit = {}, ignore = '', live = {}, mise = json(REPORT), tools = LIST }: Setup = {}
) {
  await plant(scratch, VET)

  const run = await sync(scratch, 'lock:audit', {
    canned: {
      'mise ls --no-global --json': json(tools),
      [MISE.join(' ')]: mise,

      ...Object.fromEntries(
        PACKAGES.map(dir => [`bun audit --cwd ${dir} --json`, json(audit[dir] ?? {}, dir in audit ? 1 : 0)])
      )
    },
    env: { AUDIT_ACCEPT: accept, AUDIT_IGNORE: ignore },
    live: live
  })

  return {
    ...run,
    audited: run.commands.filter(([program, verb]) => program === 'audit' || verb === 'audit'),
    looked: run.requests.map(args => args.at(-1)).filter(endpoint => endpoint?.startsWith('advisories/'))
  }
}

describe.concurrent('lock:audit', () => {
  test('passes where no pinned tool and no locked package has an advisory', async ({ expect, scratch }) => {
    const run = await audit(scratch)

    expect(run).toMatchObject({
      commands: [['mise', 'ls', '--no-global', '--json'], MISE, ...BUN],
      status: 0,
      stderr: ''
    })
  })

  test('fails on an advisory against a pinned tool, naming the release that patches it', async ({
    expect,
    scratch
  }) => {
    const run = await audit(scratch, { mise: json({ ...REPORT, vulnerabilities: [TOOL] }, 1) })

    expect(run).toMatchObject({
      status: 1,
      stderr: '`GO-2026-0001` advises against `jq` 1.8.2, patched in 1.8.3\n'
    })
  })

  test('fails on an advisory against a pinned tool with no patched release', async ({ expect, scratch }) => {
    const report = { ...REPORT, vulnerabilities: [{ ...TOOL, fixed: [] }] }
    const run = await audit(scratch, { mise: json(report, 1) })

    expect(run).toMatchObject({
      status: 1,
      stderr: '`GO-2026-0001` advises against `jq` 1.8.2, no patched release\n'
    })
  })

  test('fails on an advisory against a package in any lockfile, naming the range it affects', async ({
    expect,
    scratch
  }) => {
    const run = await audit(scratch, { audit: { 'tests/plugin/vet/pinned': FOUND } })

    expect(run).toMatchObject({
      status: 1,
      stderr:
        `\`${ADVISORY}\` advises against \`engine.io\` in tests/plugin/vet/pinned, ` + 'affecting <6.6.12\n'
    })
  })

  test('fails on a tool the report lists as unchecked, naming the tool and its version', async ({
    expect,
    scratch
  }) => {
    const unchecked = [{ tool: 'jq', version: '1.8.2' }]
    const run = await audit(scratch, { mise: json({ ...REPORT, unchecked }) })

    expect(run).toMatchObject({
      status: 1,
      stderr: '`mise audit` leaves `jq` 1.8.2 unchecked, so no advisory lookup covers it\n'
    })
  })

  test('audits every lockfile and fails when the tool lookup returns no report', async ({
    expect,
    scratch
  }) => {
    const run = await audit(scratch, { mise: { status: 1, stdout: 'error' } })

    expect(run).toMatchObject({ audited: [MISE, ...BUN], status: 5 })
  })

  test('reports a fixture advisory even when the root lookup fails', async ({ expect, scratch }) => {
    const run = await audit(scratch, { audit: { '.': [], 'tests/plugin/vet/pinned': FOUND } })

    expect(run).toMatchObject({
      audited: [MISE, ...BUN],
      status: 1,
      stderr: expect.stringContaining(ADVISORY)
    })
  })

  test.for([
    { fixed: null, label: 'no patched release', message: '', status: 0 },
    {
      fixed: '6.6.12',
      label: 'a patched release',
      message:
        `\`${ADVISORY}\` has a patched release, so delete it from \`AUDIT_IGNORE\` ` +
        'in .mise/config.toml and lift to `engine.io` 6.6.12\n',
      status: 1
    }
  ])(
    'sets an ignored package advisory aside only with $label',
    async ({ fixed, message, status }, { expect, scratch }) => {
      const run = await audit(scratch, {
        audit: { 'tests/plugin/homebridge': FOUND },
        ignore: `${ADVISORY} Waits on a release\n`,
        live: { [`advisories/${ADVISORY}`]: PATCHED(fixed) }
      })

      expect(run).toMatchObject({ looked: [`advisories/${ADVISORY}`], status, stderr: message })
    }
  )

  test.for([
    { fixed: [], message: '', status: 0 },
    {
      fixed: ['1.8.3', '1.9.0'],
      message:
        '`GO-2026-0001` has a patched release, so delete it from `AUDIT_IGNORE` ' +
        'in .mise/config.toml and lift to `jq` 1.8.3, 1.9.0\n',
      status: 1
    }
  ])(
    'sets an ignored tool advisory aside only while it lists fixes $fixed',
    async ({ fixed, message, status }, { expect, scratch }) => {
      const run = await audit(scratch, {
        ignore: 'GO-2026-0001 Waits on a release\n',
        mise: json({ ...REPORT, vulnerabilities: [{ ...TOOL, fixed }] }, 1)
      })

      expect(run).toMatchObject({ looked: [], status, stderr: message })
    }
  )

  test.for([
    { dir: 'tests/plugin/homebridge', id: ADVISORY, name: 'engine.io', status: 0 },
    { dir: 'tests/plugin/homebridge', id: 'GHSA-dddd-eeee-ffff', name: 'engine.io', status: 1 },
    { dir: 'tests/plugin/homebridge', id: ADVISORY, name: 'socket.io', status: 1 },

    ...PACKAGES.filter(dir => dir !== 'tests/plugin/homebridge').map(dir => ({
      dir,
      id: ADVISORY,
      name: 'engine.io',
      status: 1
    }))
  ])(
    'exits $status on an accepted advisory list given $id against $name in $dir',
    async ({ dir, id, name, status }, { expect, scratch }) => {
      const found = {
        [name]: [{ url: `https://github.com/advisories/${id}`, vulnerable_versions: '<6.6.12' }]
      }
      const run = await audit(scratch, {
        accept: `\n${ADVISORY} engine.io tests/plugin/homebridge Reaches only a developer's machine\n`,
        audit: { [dir]: found }
      })

      expect(run).toMatchObject({
        looked: [],
        status: status,
        stderr: status ? `\`${id}\` advises against \`${name}\` in ${dir}, affecting <6.6.12\n${STALE}` : ''
      })
    }
  )

  test('sets an advisory aside before its entry expires', async ({ expect, scratch }) => {
    const run = await audit(scratch, {
      accept: `${ADVISORY} engine.io tests/plugin/homebridge expires=2099-12-31T23:59:59Z Waits on a release`,
      audit: { 'tests/plugin/homebridge': FOUND }
    })

    expect(run).toMatchObject({ status: 0, stderr: '' })
  })

  test('reports the advisory and names the expired entry to remove', async ({ expect, scratch }) => {
    const key = `${ADVISORY} engine.io tests/plugin/homebridge`
    const run = await audit(scratch, {
      accept: `${key} expires=2000-01-01T00:00:00Z Waits on a release`,
      audit: { 'tests/plugin/homebridge': FOUND }
    })

    expect(run).toMatchObject({
      status: 1,
      stderr:
        `\`${key}\` expired at 2000-01-01T00:00:00Z, so lift the package and delete the entry from ` +
        '`AUDIT_ACCEPT` in .mise/config.toml\n' +
        `\`${ADVISORY}\` advises against \`engine.io\` in tests/plugin/homebridge, affecting <6.6.12\n`
    })
  })

  test.for([
    'expires = 2000-01-01T00:00:00Z',
    'expires',
    'expires=',
    'expires=invalid',
    'expires=2099-02-29T00:00:00Z',
    'expires=2099-12-31T23:59:59',
    'Expires=2000-01-01T00:00:00Z',
    'expires:2000-01-01T00:00:00Z',
    'expires2000-01-01T00:00:00Z',
    'Waits on a release expires=2000-01-01T00:00:00Z',
    'expires=2099-12-31T23:59:59Z expires=2000-01-01T00:00:00Z'
  ])('reports the line with a malformed expiry of "%s"', async (expiry, { expect, scratch }) => {
    const key = `${ADVISORY} engine.io tests/plugin/homebridge`
    const run = await audit(scratch, {
      accept: `\n${key} ${expiry} Waits on a release`,
      audit: { 'tests/plugin/homebridge': FOUND }
    })

    expect(run).toMatchObject({
      status: 1,
      stderr:
        `\`${key}\` has an invalid expiry on line 2 of \`AUDIT_ACCEPT\`, ` +
        'so use expires=YYYY-MM-DDTHH:MM:SSZ in .mise/config.toml\n' +
        `\`${ADVISORY}\` advises against \`engine.io\` in tests/plugin/homebridge, affecting <6.6.12\n`
    })
  })

  test('fails on a stale accepted entry, whose advisory no lockfile reports', async ({ expect, scratch }) => {
    const run = await audit(scratch, {
      accept: `${ADVISORY} engine.io tests/plugin/homebridge Reaches only a developer's machine\n`
    })

    expect(run).toMatchObject({ status: 1, stderr: STALE })
  })

  test('fails on an extra accepted entry beside one that matches', async ({ expect, scratch }) => {
    const run = await audit(scratch, {
      accept:
        `${ADVISORY} engine.io tests/plugin/homebridge Reaches only a developer's machine\n` +
        `${ADVISORY} socket.io tests/plugin/homebridge Matches nothing\n`,
      audit: { 'tests/plugin/homebridge': FOUND }
    })

    expect(run).toMatchObject({ status: 1, stderr: STALE.replace('engine.io', 'socket.io') })
  })

  test.for([
    { label: 'a lockfile', setup: { audit: { 'tests/plugin/homebridge': [] } }, status: 1 },
    { label: 'the pinned tools', setup: { mise: { status: 1, stdout: 'error' } }, status: 5 }
  ])(
    'calls no accepted entry stale where the audit of $label fails',
    async ({ setup, status }, { expect, scratch }) => {
      const run = await audit(scratch, {
        ...setup,
        accept: `${ADVISORY} engine.io tests/plugin/homebridge Reaches only a developer's machine\n`
      })

      expect(run).toMatchObject({ status, stderr: expect.not.stringContaining('matches no advisory') })
    }
  )

  test('fails an advisory the list leaves out though it ignores another', async ({ expect, scratch }) => {
    const run = await audit(scratch, {
      audit: { 'tests/plugin/homebridge': FOUND },
      ignore: 'GHSA-dddd-eeee-ffff Waits on a release\n'
    })

    expect(run).toMatchObject({
      status: 1,
      stderr: expect.stringContaining(`\`${ADVISORY}\` advises against`)
    })
  })
})
