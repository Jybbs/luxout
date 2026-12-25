import { join } from 'node:path'

import { $ } from 'bun'
import { describe, expect, it } from 'vitest'

import type { Answer, Gh } from '../../.github/scripts/gh.ts'
import { PROJECT } from '../../.github/scripts/release-project.ts'
import type { Shipped } from '../../.github/scripts/release.ts'
import * as github from './common/github.ts'
import { ROOT } from './common/root.ts'
import { scratchOf } from './common/scratch.ts'

const API = 'repos/{owner}/{repo}'
const HEAD = 'a'.repeat(40)
const [tarball, settings] = PROJECT.checks
const [workflow, npm] = PROJECT.confirms

const manifest = {
  description: 'A sensor',
  files: ['dist/', 'config.schema.json'],
  homepage: 'https://luxout.fyi',
  keywords: ['homebridge', 'supports-hap'],
  main: 'dist/index.js',
  name: 'homebridge-luxout',
  version: '0.2.0'
}

/**
 * Plants a checkout declaring `manifest`, whose `plugin:pack`, a stand-in
 * `mise` answering that call alone, writes a tarball holding `files` under a
 * manifest naming `version`, or exits with `code`.
 */
const packed = async (files: string[], version = '0.2.0', code = 0) => {
  const root = await scratchOf('pack-')
  await Bun.write(join(root, 'package.json'), JSON.stringify(manifest))
  for (const file of files) await Bun.write(join(root, 'package', file), '')
  await Bun.write(join(root, 'package/package.json'), JSON.stringify({ ...manifest, version }))
  await $`tar -czf built.tgz package`.cwd(root).quiet()
  const pack = `echo broken >&2\ncp built.tgz homebridge-luxout-0.2.0.tgz\nexit ${code}`
  await github.stubbed(`[ "$*" = "run plugin:pack" ] || exit 64\n${pack}`, 'mise')
  return root
}

/**
 * GitHub holding what the tracked files declare, except where `changed` sets
 * the answer to a path.
 */
const live = async (changed: Record<string, Answer> = {}): Promise<Gh> => {
  const { graphql, ...tables } = Bun.TOML.parse(
    await Bun.file(join(ROOT, '.github/settings.toml')).text()
  ) as Record<string, Record<string, unknown>> & {
    graphql: { updateRepository: { hasDiscussionsEnabled: boolean } }
  }
  const { description, homepage, keywords } = await Bun.file(join(ROOT, 'package.json')).json()
  const rulesets = await Promise.all(
    ['main', 'tags'].map(name => Bun.file(join(ROOT, `.github/rulesets/${name}.json`)).json())
  )
  const routes: Record<string, Answer> = {
    ...Object.fromEntries(Object.entries(tables).map(([path, body]) => [path, github.found(body)])),
    [API]: github.found({
      ...tables[API],
      description,
      has_discussions: graphql.updateRepository.hasDiscussionsEnabled,
      homepage: homepage.replace('https://', '')
    }),
    [`${API}/topics`]: github.found({
      names: keywords.filter((each: string) => each !== 'supports-hap').toReversed()
    }),
    [`${API}/automated-security-fixes`]: github.missing(),
    [`${API}/vulnerability-alerts`]: github.answer(),
    [`${API}/rulesets?includes_parents=false`]: github.found(rulesets.map(({ name }, id) => ({ id, name }))),
    ...Object.fromEntries(rulesets.map((body, id) => [`${API}/rulesets/${id}`, github.found(body)])),
    ...changed
  }
  return github.routed(
    Object.fromEntries(Object.entries(routes).map(([path, held]) => [`api ${path}`, held]))
  )
}

/**
 * What a step confirming `0.2.0` is handed, its commands answered in turn by
 * `answers` and recorded in `ran`.
 */
const shippedOf = (answers: Answer[], ran: string[] = [], gh: Gh = github.routed({})): Shipped => ({
  commit: HEAD,
  gh,
  run: async command => {
    ran.push(command.join(' '))
    return answers.shift()!
  },
  tag: '0.2.0',
  version: '0.2.0'
})

describe('the tarball check', () => {
  const whole = ['dist/index.js', 'config.schema.json']

  it('passes a tarball holding what the manifest declares at its version', async () => {
    expect(await tarball!.problems(github.routed({}), await packed(whole))).toEqual([])
  })

  it('names a declared file the tarball lacks, and a version it differs on', async () => {
    const root = await packed(['dist/index.js'], '0.1.0')
    expect(await tarball!.problems(github.routed({}), root)).toEqual([
      'homebridge-luxout-0.2.0.tgz holds no config.schema.json',
      'homebridge-luxout-0.2.0.tgz names 0.1.0 rather than 0.2.0'
    ])
  })

  it('reports a pack that fails', async () => {
    const root = await packed(whole, '0.2.0', 1)
    expect(await tarball!.problems(github.routed({}), root)).toEqual([
      '`mise run plugin:pack` failed: broken'
    ])
  })
})

describe('the settings check', () => {
  it('passes where GitHub holds what the tracked files declare', async () => {
    expect(await settings!.problems(await live(), ROOT)).toEqual([])
  })

  it('names each setting, switch, and ruleset that differs', async () => {
    const gh = await live({
      [`${API}/immutable-releases`]: github.found({ enabled: false }),
      [`${API}/vulnerability-alerts`]: github.missing(),
      [`${API}/rulesets/1`]: github.found({ name: 'release tag protection', rules: [] })
    })
    expect(await settings!.problems(gh, ROOT)).toEqual([
      `enabled at ${API}/immutable-releases differs from what is declared`,
      `enabled at ${API}/vulnerability-alerts differs from what is declared`,
      'release tag protection differs from .github/rulesets/tags.json'
    ])
  })

  it('names a ruleset that is not live', async () => {
    const gh = await live({ [`${API}/rulesets?includes_parents=false`]: github.found([]) })
    expect((await settings!.problems(gh, ROOT)).toSorted()).toEqual([
      '.github/rulesets/main.json declares main branch protection, which is not live',
      '.github/rulesets/tags.json declares release tag protection, which is not live'
    ])
  })

  it('throws where GitHub fails a read', async () => {
    const gh = github.answered(1, '', 'gh: Bad Gateway (HTTP 502)')
    await expect(settings!.problems(gh, ROOT)).rejects.toThrow('Bad Gateway')
  })
})

describe('the release-workflow step', () => {
  const run = { conclusion: '', databaseId: 9, headBranch: '0.2.0', status: 'queued', url: 'u' }
  const listed =
    `run list --workflow release.yml --commit ${HEAD} --event release ` +
    '--json conclusion,databaseId,headBranch,status,url'
  const verdict = (...runs: object[]) =>
    workflow!.verdict(shippedOf([], [], github.routed({ [listed]: github.found(runs) })))

  it('waits for the run of this tag to start', async () => {
    expect(await verdict({ ...run, headBranch: '0.1.0' })).toEqual({
      state: 'waiting',
      for: 'the Release workflow to start'
    })
  })

  it('waits on a run that has not finished, naming it', async () => {
    expect(await verdict(run)).toEqual({
      state: 'waiting',
      for: 'the Release workflow',
      runId: 9,
      url: 'u'
    })
  })

  it.each([
    ['success', { state: 'done' }],
    ['failure', { state: 'failed', why: 'the Release workflow ended in failure at u' }]
  ])('reads a run ending in %s', async (conclusion, expected) => {
    expect(await verdict({ ...run, conclusion, status: 'completed' })).toEqual(expected)
  })
})

describe('the npm step', () => {
  const ok = github.answer()
  const served = github.answer(0, '0.2.0\n')
  const unserved = github.answer(1, '', 'npm error code E404')

  it('installs the version into its folder and loads it', async () => {
    const ran: string[] = []
    expect(await npm!.verdict(shippedOf([served, ok, ok], ran))).toEqual({ state: 'done' })
    expect(ran).toEqual([
      'npm view homebridge-luxout@0.2.0 version --prefer-online',
      'npm install --prefer-online --min-release-age=0 --ignore-scripts --no-audit --no-fund ' +
        '--prefix . homebridge-luxout@0.2.0',
      "node --input-type=module --eval await import('homebridge-luxout')"
    ])
  })

  it.each([
    ['answers no version', [ok]],
    ['answers that it holds none', [unserved]],
    ['has not reached the install', [served, github.answer(1, '', 'npm error code ETARGET')]]
  ])('waits while the registry %s', async (_, answers) => {
    expect(await npm!.verdict(shippedOf(answers))).toEqual({
      state: 'waiting',
      for: 'npm to serve homebridge-luxout@0.2.0'
    })
  })

  const broke = github.answer(1, '', 'broke')

  it.each([
    ['npm view homebridge-luxout@0.2.0 failed: broke', [broke]],
    ['npm install homebridge-luxout@0.2.0 failed: broke', [served, broke]],
    ['homebridge-luxout@0.2.0 did not load: broke', [served, ok, broke]]
  ])('fails: %s', async (why, answers) => {
    expect(await npm!.verdict(shippedOf([...answers]))).toEqual({ state: 'failed', why })
  })
})

describe('the record', () => {
  it('reads the bare tags and versions this repository releases', () => {
    expect(PROJECT.tagPrefix).toBe('')
    expect(['0.2.1', '0.2.01', 'v0.2.1'].map(each => PROJECT.versionForm.test(each))).toEqual([
      true,
      false,
      false
    ])
  })

  it.each([
    [
      'check',
      PROJECT.checks,
      [
        ['tarball', 'The tarball packs, installs, and holds what `package.json` declares.'],
        ['settings', 'GitHub matches the declared settings.']
      ]
    ],
    [
      'confirming step',
      PROJECT.confirms,
      [
        ['release-workflow', 'The Release workflow passed.'],
        ['npm', 'npm serves the release, which installs and loads.']
      ]
    ]
  ])('names each %s in turn with the line it passes on', (_, entries, expected) => {
    expect(entries.map(({ pass, step }) => [step, pass])).toEqual(expected)
  })

  it('commits a bump under the build scope, naming the version moved', () => {
    expect(PROJECT.bump.commit('0.2.1')).toBe(
      'chore(build): bump version to 0.2.1\n\n- Move the version in `package.json` to 0.2.1'
    )
  })

  it('requires the version of the manifest moved and nothing else', () => {
    expect(PROJECT.bump.body('0.2.1').split('\n')).toEqual([
      'The version `main` names has published, so the `🔆 Draft` workflow fails on every push. ' +
        'Moving the version to `0.2.1` lets it open the next draft.',
      '',
      '### Requirements',
      '',
      '1. Move `version` in `package.json` to `0.2.1`',
      '2. Change nothing else'
    ])
  })

  it('fills the sections of the pull request with the next version', () => {
    expect(PROJECT.bump.sections('0.2.1')).toEqual({
      'Key Changes': '- `package.json` names `0.2.1`, so the next draft release carries that version.',
      'Quick Summary':
        'Numbers the next release `0.2.1`, so no change lands under a version already published.'
    })
  })

  it('writes a section under headings the pull request template has', async () => {
    const template = await Bun.file(join(ROOT, PROJECT.bump.template)).text()
    for (const heading of Object.keys(PROJECT.bump.sections('0.2.1'))) {
      expect(template).toContain(` ${heading}\n`)
    }
  })

  it('labels the bump with a label the repository declares', async () => {
    const labels = Bun.TOML.parse(await Bun.file(join(ROOT, '.github/labels.toml')).text())
    expect(Object.keys(labels)).toContain(PROJECT.bump.label)
  })

  it('leaves the milestone of a bump to its line, so a patch takes none', () => {
    expect([PROJECT.bump.milestoneOf, PROJECT.lineOf('0.2.1')]).toEqual([undefined, undefined])
  })
})
