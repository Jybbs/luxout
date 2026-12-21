/** @module-tag spawns */
import { cp, readFile } from 'node:fs/promises'
import { join }         from 'node:path'

import { describe } from 'vitest'

import { PACKAGES, VET }      from '../../../common/mise.js'
import { plant, test }        from '../../../common/scratch.js'
import { type SyncRun, sync } from '../../../common/sync.js'
import { root }               from '../../../common/paths.js'

interface Drift {
  config?  : (text: string) => string
  env?     : Record<string, string>
  lines?   : (text: string) => string
  lock?    : (text: string) => string
  windows? : Partial<Record<string, string | null>>
}

const AGE      = 'JSON.stringify(require("./" + process.argv[1]).install?.minimumReleaseAge)'
const NESTED   = PACKAGES.filter((dir) => dir !== '.')
const AGES     = NESTED.map((dir) => ['bun', '--print', AGE, `${dir}/bunfig.toml`])
const PINS     = [
  'Object.entries(require("./.mise/config.toml").tools ?? {})',
  '.flatMap(([tool, pins]) =>',
  ' [pins].flat().map((pin) => `${tool}@${pin.version ?? pin}`))',
  '.join("\\n")'
].join('')
const LOCKED   = [
  'bun', '--print', 'JSON.stringify(Bun.TOML.parse(await Bun.file(".mise/mise.lock").text()).tools ?? {})'
]
const DECLARED = ['bun', '--print', PINS]
const BLOCK    = /^\[\[tools\.jq\]\]\n[\s\S]*?(?=^\[\[tools\.)/m
const BUN      = PACKAGES.map((dir) => [
  'bun', '--no-orphans', 'install', '--cwd', dir, '--dry-run', '--frozen-lockfile'
])
const COMMANDS = [...AGES, ...BUN, LOCKED, DECLARED]
const EXTRA    = '[[tools.jq]]\nversion = "1.0.0"\nbackend = "aqua:jqlang/jq"\nspecifiers = ["1.0.0"]\n'
const LINE     = /^tools\s*=\s*\{ node = "(?<release>[^"]+)" \}\n/gm
const PIN      = (tool: string): RegExp => new RegExp(`^${tool}\\s*=\\s*"(?<release>[^"]+)"\\n`, 'm')
const PLATFORM = /^\[tools\.watchexec\."platforms\.linux-x64"\]\n(?:.+\n)+\n/m
const WINDOW   = '[install]\nminimumReleaseAge = 259200\n'

const read    = (file: string): Promise<string> => readFile(join(root, '.mise', file), 'utf8')
const release = (text: string, pin: RegExp): string | undefined => pin.exec(text)?.groups?.release

const [CONFIG, LINES] = await Promise.all([read('config.toml'), read('tasks/plugin/lines.toml')])

/**
 * Runs the task over scratch copies of `.mise/config.toml`, `.mise/mise.lock`,
 * and `.mise/tasks/`, the last so the check counts each tool a task declares,
 * where `config`, `lock`, and `lines` edit the config, the lockfile, and
 * `.mise/tasks/plugin/lines.toml`, and `windows` replaces the `bunfig.toml` of
 * each package directory it keys, or leaves it out where it holds `null`. The real
 * `mise lock --check` and `mise tasks ls` read the copies offline, with no GitHub
 * token set.
 *
 * Returns:
 *   The run, whose `commands` hold each call the stand-ins received, in order.
 */
async function check(
  scratch : string,
  { config = String, env = {}, lines = String, lock = String, windows = {} } : Drift
): Promise<SyncRun> {
  await cp(join(root, '.mise', 'tasks'), join(scratch, '.mise', 'tasks'), { recursive: true })
  const bunfigs = NESTED.map((dir): [string, string | null | undefined] => [
    `${dir}/bunfig.toml`,
    dir in windows ? windows[dir] : WINDOW
  ])

  await plant(scratch, {
    ...VET,
    ...Object.fromEntries(bunfigs.filter(([, text]) => text !== null)),
    '.mise/config.toml'             : config(CONFIG),
    '.mise/mise.lock'               : lock(await read('mise.lock')),
    '.mise/tasks/plugin/lines.toml' : lines(LINES)
  })

  return sync(scratch, 'lock:check', {
    canned : Object.fromEntries(BUN.map((call) => [call.join(' '), {}])),
    env    : {
      GH_TOKEN                  : '',
      GITHUB_TOKEN              : '',
      MISE_CONFIG_DIR           : join(scratch, 'tmp', 'mise', 'config'),
      MISE_OFFLINE              : '1',
      MISE_QUIET                : '1',
      MISE_TRUSTED_CONFIG_PATHS : scratch,
      ...env
    }
  })
}

describe.concurrent('lock:check', () => {
  test('passes where each lockfile matches its manifest and the lock holds nothing stale', async ({
    expect,
    scratch
  }) => {
    expect(await check(scratch, {})).toMatchObject({ commands: COMMANDS, status: 0 })
  })

  test('passes where a pin is an inline table with a trailing comment', async ({ expect, scratch }) => {
    const config = (text: string): string => text.replace(
      PIN('jq'),
      `jq = { version = "${release(text, PIN('jq'))}" } # reads JSON\n`
    )

    expect(await check(scratch, { config })).toMatchObject({
      commands : COMMANDS,
      status   : 0
    })
  })

  test('passes where a tool version is set in the environment', async ({ expect, scratch }) => {
    const env = { MISE_JQ_VERSION: '0.0.1' }

    expect(await check(scratch, { env })).toMatchObject({ commands: COMMANDS, status: 0 })
  })

  test('passes where a pin lists each version the lockfile holds', async ({ expect, scratch }) => {
    const pinned = release(CONFIG, PIN('jq')) ?? ''
    const config = (text: string): string => text.replace(PIN('jq'), `jq = ["${pinned}", "1.0.0"]\n`)
    const lock   = (text: string): string => `${text}\n${BLOCK.exec(text)?.[0].replaceAll(pinned, '1.0.0')}`

    expect(await check(scratch, { config, lock })).toMatchObject({
      commands : COMMANDS,
      status   : 0
    })
  })

  test.for([
    { found: 'no file bun can read', windows: { 'tests/plugin/homebridge': null } },
    { found: 'no setting', windows: { 'tests/plugin/vet/floor': '[install]\n' } },
    { found: '86400', windows: { 'tests/plugin/vet/floor': '[install]\nminimumReleaseAge = 86400\n' } },
    { found: '"259200"', windows: { 'tests/plugin/vet/pinned': '[install]\nminimumReleaseAge = "259200"\n' } }
  ])('fails before any install where a package holds the window as $found', async ({ found, windows }, {
    expect,
    scratch
  }) => {
    const [dir] = Object.keys(windows)

    expect(await check(scratch, { windows })).toMatchObject({
      commands : AGES,
      status   : 1,
      stderr   : `${dir}/bunfig.toml sets no \`minimumReleaseAge\` of 259200 seconds under \`[install]\`, `
               + `found ${found}\n`
    })
  })

  test.for([
    {
      drift  : { config: (text: string) => text.replace(PIN('watchexec'), 'watchexec = "0.0.1"\n') },
      kind   : 'a pin in .mise/config.toml changed with no lockfile change',
      reason : 'watchexec@0.0.1 is not in the lockfile'
    },
    {
      drift  : { lock: (text: string) => text.replace(PLATFORM, '') },
      kind   : 'a platform entry removed from .mise/mise.lock',
      reason : 'No lockfile URL found for watchexec@'
    }
  ])('fails through mise lock --check on $kind', async ({ drift, reason }, { expect, scratch }) => {
    expect(await check(scratch, drift)).toMatchObject({
      commands : [...AGES, ...BUN],
      status   : 1,
      stderr   : expect.stringContaining(reason)
    })
  })

  test.for([
    {
      drift : { config: (text: string) => text.replace(PIN('watchexec'), '').replace(PIN('zizmor'), '') },
      kind  : 'each version of a tool the config no longer declares',
      stale : ['watchexec', 'zizmor'].map((tool) => `${tool}@${release(CONFIG, PIN(tool))}`)
    },
    {
      drift : { lines: (text: string) => text.replaceAll(LINE, '') },
      kind  : 'each version left once the tasks drop their tools tables',
      stale : [...LINES.matchAll(LINE)].map(({ groups }) => `node@${groups?.release}`)
    },
    {
      drift : { lock: (text: string) => text + EXTRA.replace('["1.0.0"]', '[\n  "1.0.0", # old\n]') },
      kind  : 'an extra release in a multiline TOML array with a comment',
      stale : ['jq@1.0.0']
    },
    {
      drift : { lock: (text: string) => `${text}\n${EXTRA}` },
      kind  : 'a version the lockfile holds beside the one the config declares',
      stale : ['jq@1.0.0']
    }
  ])('fails naming $kind', async ({ drift, stale }, { expect, scratch }) => {
    expect(await check(scratch, drift)).toMatchObject({
      commands : COMMANDS,
      status   : 1,
      stderr   : `.mise/mise.lock locks ${stale.join(', ')}, which nothing in .mise/ declares any `
               + 'longer, so run `mise run relock`\n'
    })
  })
})
