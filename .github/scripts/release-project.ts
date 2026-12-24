/**
 * What this repository sets for `release.ts`, whose run it starts: the version
 * `package.json` names on `main`, the form a version takes and the bare tag it
 * carries, the draft workflow and its name, the milestone a minor's first
 * release closes, the checks on the packed tarball and on GitHub's settings,
 * the steps confirming that npm serves the release, and the words and command
 * of the pull request that numbers the next release, which merges on its own.
 */
import { join } from 'node:path'

import { type Gh, ghOf, jsonOf, notFound, outputOf } from './gh.ts'
import * as release from './release.ts'

interface Manifest {
  description: string
  files: string[]
  homepage: string
  keywords: string[]
  main: string
  name: string
  version: string
}

interface Settings {
  graphql: { updateRepository: { hasDiscussionsEnabled: boolean } }
  [path: string]: object
}

interface WorkflowRun {
  conclusion: string
  databaseId: number
  headBranch: string
  status: string
  url: string
}

const PACKAGE = 'homebridge-luxout'
const REPOSITORY = 'repos/{owner}/{repo}'
const RUN_FIELDS = 'conclusion,databaseId,headBranch,status,url'
const SETTINGS = '.github/settings.toml'
/**
 * The codes npm ends on where the registry does not hold a version yet.
 */
const UNSERVED = /\b(?:E404|ETARGET)\b/

/**
 * Whether `live` holds every value `declared` sets, reading a list as the same
 * entries in any order.
 */
const holds = (live: unknown, declared: unknown): boolean => {
  if (Array.isArray(declared)) {
    if (!Array.isArray(live) || live.length !== declared.length) return false
    return declared.every(each => live.some(other => holds(other, each)))
  }
  if (typeof declared !== 'object' || declared === null) return live === declared
  if (typeof live !== 'object' || live === null) return false
  const held = live as Record<string, unknown>
  return Object.entries(declared).every(([key, value]) => holds(held[key], value))
}

/**
 * What GitHub holds at `path`, where a switch that is off answers 404 and one
 * that is on may answer with no body.
 */
const liveOf = async (gh: Gh, path: string) => {
  const answer = await gh(['api', path])
  if (answer.code && notFound(answer.stderr)) return { enabled: false }
  const body = outputOf(answer, ['gh', 'api', path]).trim()
  return { enabled: true, ...(body ? (JSON.parse(body) as object) : {}) }
}

/**
 * Where GitHub differs from what `.github/settings.toml`, the rulesets, and
 * the About box in `package.json` declare.
 */
const driftOf = async (gh: Gh, root: string) => {
  const { graphql, ...tables } = Bun.TOML.parse(await Bun.file(join(root, SETTINGS)).text()) as Settings
  const { description, homepage, keywords } = (await Bun.file(join(root, 'package.json')).json()) as Manifest
  const declared: Record<string, object> = {
    ...tables,
    [REPOSITORY]: {
      ...tables[REPOSITORY],
      description,
      has_discussions: graphql.updateRepository.hasDiscussionsEnabled,
      homepage: homepage.replace('https://', '')
    },
    [`${REPOSITORY}/topics`]: { names: keywords.filter(keyword => keyword !== 'supports-hap') }
  }
  const found: string[] = []
  for (const [path, settings] of Object.entries(declared)) {
    const live = await liveOf(gh, path)
    for (const [key, value] of Object.entries(settings)) {
      if (!holds((live as Record<string, unknown>)[key], value)) {
        found.push(`${key} at ${path} differs from what is declared`)
      }
    }
  }
  const rulesets = `${REPOSITORY}/rulesets`
  const listed = await jsonOf<{ id: number; name: string }[]>(gh, [
    'api',
    `${rulesets}?includes_parents=false`
  ])
  for await (const file of new Bun.Glob('.github/rulesets/*.json').scan({ cwd: root, dot: true })) {
    const ruleset = (await Bun.file(join(root, file)).json()) as { name: string }
    const id = listed.find(each => each.name === ruleset.name)?.id
    if (id === undefined) found.push(`${file} declares ${ruleset.name}, which is not live`)
    else if (!holds(await liveOf(gh, `${rulesets}/${id}`), ruleset)) {
      found.push(`${ruleset.name} differs from ${file}`)
    }
  }
  return found
}

/**
 * Packs the package through `plugin:pack`, which checks and installs the
 * tarball, then holds it to the files and the version `package.json` declares.
 */
const packedProblems = async (_: Gh, root: string) => {
  const command = ['mise', 'run', 'plugin:pack']
  const packed = await release.shellOf(command, root)
  if (packed.code) {
    const tail = packed.stderr.trim().split('\n').slice(-3).join(' ')
    return [`\`${command.join(' ')}\` failed: ${tail}`]
  }
  const { files, main, name, version } = (await Bun.file(join(root, 'package.json')).json()) as Manifest
  const tarball = `${name}-${version}.tgz`
  const read = async (...args: string[]) => outputOf(await release.shellOf(['tar', ...args], root), args)
  const held = (await read('-tzf', tarball)).split('\n').map(path => path.replace(/^package\//, ''))
  const inside = JSON.parse(await read('-xzOf', tarball, 'package/package.json')) as Manifest
  const holding = (path: string) =>
    held.some(each => (path.endsWith('/') ? each.startsWith(path) : each === path))
  return [
    ...[main, ...files].filter(path => !holding(path)).map(path => `${tarball} holds no ${path}`),
    ...(inside.version === version ? [] : [`${tarball} names ${inside.version} rather than ${version}`])
  ]
}

/**
 * Whether the run of the Release workflow that publishing `tag` started has
 * passed.
 */
const releaseWorkflow = async ({ commit, gh, tag }: release.Shipped): Promise<release.Verdict> => {
  const of = ['--workflow', 'release.yml', '--commit', commit, '--event', 'release']
  const runs = await jsonOf<WorkflowRun[]>(gh, ['run', 'list', ...of, '--json', RUN_FIELDS])
  const run = runs.find(each => each.headBranch === tag)
  if (!run) return { state: 'waiting', for: 'the Release workflow to start' }
  const { conclusion, databaseId: runId, status, url } = run
  if (status !== 'completed') return { state: 'waiting', for: 'the Release workflow', runId, url }
  if (conclusion === 'success') return { state: 'done' }
  return { state: 'failed', why: `the Release workflow ended in ${conclusion} at ${url}` }
}

/**
 * Installs `version` from npm into the step's own folder and imports it,
 * waiting while the registry does not serve it yet.
 */
const npmInstall = async ({ run, version }: release.Shipped): Promise<release.Verdict> => {
  const wanted = `${PACKAGE}@${version}`
  const waiting: release.Verdict = { state: 'waiting', for: `npm to serve ${wanted}` }
  const served = await run(['npm', 'view', wanted, 'version', '--prefer-online'])
  if (served.code ? UNSERVED.test(served.stderr) : !served.stdout.trim()) return waiting
  if (served.code) return { state: 'failed', why: `npm view ${wanted} failed: ${served.stderr}` }
  // A release age set on this machine would hide a version published moments ago.
  const flags = ['--prefer-online', '--min-release-age=0', '--ignore-scripts', '--no-audit', '--no-fund']
  const installed = await run(['npm', 'install', ...flags, '--prefix', '.', wanted])
  if (installed.code) {
    if (UNSERVED.test(installed.stderr)) return waiting
    return { state: 'failed', why: `npm install ${wanted} failed: ${installed.stderr}` }
  }
  const load = `await import('${PACKAGE}')`
  const loaded = await run(['node', '--input-type=module', '--eval', load])
  if (loaded.code) return { state: 'failed', why: `${wanted} did not load: ${loaded.stderr}` }
  return { state: 'done' }
}

export const PROJECT: release.Project = {
  branch: 'main',
  draftName: 'Draft',
  draftWorkflow: 'draft.yml',
  manifest: 'package.json',
  readsAlerts: true,
  repository: REPOSITORY,
  tagPrefix: '',
  versionForm: /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/,
  versionIn: manifest => (JSON.parse(manifest) as Manifest).version,

  bump: {
    auto: true,
    command: next => ['mise', 'run', 'bump', next],
    label: '🗜️ build',
    template: '.github/PULL_REQUEST_TEMPLATE.md',

    body: next =>
      [
        'The version `main` names has published, so the `🔆 Draft` workflow fails on every push. ' +
          `Moving the version to \`${next}\` lets it open the next draft.`,
        '',
        '### Requirements',
        '',
        `1. Move \`version\` in \`package.json\` to \`${next}\``,
        '2. Change nothing else'
      ].join('\n'),

    commit: next =>
      `chore(build): bump version to ${next}\n\n- Move the version in \`package.json\` to ${next}`,

    sections: next => ({
      'Quick Summary':
        `Numbers the next release \`${next}\`, so no change lands under a version ` + 'already published.',
      'Key Changes': `- \`package.json\` names \`${next}\`, so the next draft release carries that version.`
    })
  },

  checks: [
    {
      pass: 'The tarball packs, installs, and holds what `package.json` declares.',
      step: 'tarball',
      problems: packedProblems
    },
    {
      pass: 'GitHub matches the declared settings.',
      step: 'settings',
      problems: driftOf
    }
  ],

  confirms: [
    { pass: 'The Release workflow passed.', step: 'release-workflow', verdict: releaseWorkflow },
    { pass: 'npm serves the release, which installs and loads.', step: 'npm', verdict: npmInstall }
  ],

  lineOf: version => {
    const [major, minor, patch] = partsOf(version)
    return patch === 0 ? `${major}.${minor}` : undefined
  },

  nextLineOf: version => {
    const [major, minor] = partsOf(version)
    return `${major}.${minor + 1}`
  },

  releases: async gh => {
    const args = ['api', '--paginate', '--slurp', `${REPOSITORY}/releases`]
    return (await jsonOf<release.ListedRelease[][]>(gh, args)).flat()
  }
}

/**
 * The major, minor, and patch numbers of `version`.
 */
const partsOf = (version: string) => version.split('.').map(Number) as [number, number, number]

if (import.meta.main) {
  process.exitCode = await release.release(
    process.argv.slice(2),
    ghOf,
    release.gitOf('.'),
    console.log,
    PROJECT,
    '.',
    release.confirmOf(),
    { ask: release.askOf() }
  )
}
