import { readFile } from 'node:fs/promises'
import { join }     from 'node:path'

import { expect, it } from 'vitest'
import { parse }      from 'yaml'

import manifest     from '../../package.json' with { type: 'json' }
import { PACKAGES } from './common/mise.js'
import { root }     from './common/paths.js'

interface Selection {
  packages? : string
  tools     : string
}

interface Step {
  uses? : string
  with? : Record<string, string>
}

const provision = ({ uses }: Step) => uses === '$/.github/actions/provision'
const read      = async (file: string) => parse(await readFile(join(root, file), 'utf8'))

it('names in the bug form’s version field the package package.json declares', async () => {
  const { body } = await read('.github/ISSUE_TEMPLATE/bug.yml')

  expect(body.find(({ id }: { id?: string }) => id === 'luxout')?.attributes).toMatchObject({
    description : expect.stringContaining(`\`Loaded plugin: ${manifest.name}@…\``),
    label       : `${manifest.name} version`
  })
})

it('links the release environment to the npm page of the package package.json declares', async () => {
  const { jobs } = await read('.github/workflows/release.yml')

  expect(jobs.publish.environment.url).toBe(`https://www.npmjs.com/package/${manifest.name}`)
})

it('warms each selection CI restores, including both older Node lines and the gate', async () => {
  const { jobs }         = await read('.github/workflows/ci.yml')
  const { jobs: warmer } = await read('.github/workflows/warm.yml')
  const rows             = ['repo', 'plugin', 'site'].flatMap((job): Selection[] =>
    jobs[job].strategy.matrix.include)
  const single           = ['press', 'brief'].map((job): Selection =>
    jobs[job].steps.find(provision).with)
  const requested        = new Set([...rows, ...single].map(({ tools }) => tools))
  const warmed           = warmer.warm.strategy.matrix.include as Selection[]
  const downloads        = warmed.flatMap(({ packages }) => packages ?? [])

  expect(warmed.map(({ tools }) => tools).toSorted()).toEqual([...requested].toSorted())
  expect(downloads.toSorted()).toEqual(['floor', 'homebridge', 'pinned', 'root'])
})

it('restores downloads for every lockfile the advisory task checks', async () => {
  const { runs } = await read('.github/actions/provision/action.yml')
  const packages = runs.steps
    .filter(({ uses }: Step) => uses === '$/.github/actions/downloads')
    .map((step: Step) => step.with?.package)

  expect(packages).toEqual(PACKAGES)
})

it('leaves publication uncached and restricts pull requests to restores', async () => {
  const { inputs } = await read('.github/actions/provision/action.yml')

  expect(inputs.cache.default).toBe('off')

  for (const workflow of ['ci', 'release', 'draft', 'deploy']) {
    const { jobs } = await read(`.github/workflows/${workflow}.yml`)
    const steps    = Object.values(jobs as Record<string, { steps: Step[] }>).flatMap((job) => job.steps)
    const modes    = steps.filter(provision).map((step) => step.with?.cache ?? inputs.cache.default)

    expect(new Set(modes)).toEqual(new Set([workflow === 'ci' ? 'restore' : 'off']))
  }
})
