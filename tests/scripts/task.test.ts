import { readFile, symlink } from 'node:fs/promises'
import { delimiter, join } from 'node:path'

import { $ } from 'bun'
import { describe, expect, it, vi } from 'vitest'

import * as github from './common/github.ts'
import { ROOT } from './common/root.ts'
import { scratchOf } from './common/scratch.ts'

const MANIFEST = {
  description: 'A stand-in',
  files: [],
  homepage: 'https://example.com',
  keywords: [],
  main: 'index.js',
  name: 'homebridge-luxout',
  version: '0.2.0'
}
const NEXT = /What will the next version be\? \[0\.2\.1\]/
const NOTES = /Approve these notes\? \[y\/N\]/
const PRESS = /Publish 0\.2\.0 at [0-9a-f]+\? \[y\/N\]/
const READS = /^(api (?!.*--(input|method))|run list )/
const TASK = join(ROOT, '.mise/tasks/repo/release')

/**
 * Runs the task at a pseudo-terminal, from a scratch checkout of one commit
 * with stand-ins for `gh` and `mise` first on `PATH`, typing each reply once
 * its question is printed, and returns the exit status, the questions never
 * printed, and each `gh` call that is no read.
 */
const atTerminal = async (replies: Map<RegExp, string>) => {
  const checkout = await scratchOf('release-task-')
  const manifest = JSON.stringify(MANIFEST)
  await Bun.write(join(checkout, 'package.json'), manifest)
  await Bun.write(join(checkout, 'package/package.json'), manifest)
  await Bun.write(join(checkout, 'package', MANIFEST.main), '')
  await $`tar -czf ${`${MANIFEST.name}-${MANIFEST.version}.tgz`} package`.cwd(checkout).quiet()
  const settings = '[graphql.updateRepository]\nhasDiscussionsEnabled = false\n'
  await Bun.write(join(checkout, '.github/settings.toml'), settings)
  await symlink(join(ROOT, '.github/scripts'), join(checkout, '.github/scripts'))
  const author = ['-c', 'user.name=Releaser', '-c', 'user.email=releaser@example.com']
  await $`git init --quiet`.cwd(checkout).quiet()
  await $`git ${author} commit --allow-empty --no-gpg-sign -m seed`.cwd(checkout).quiet()

  // The script's tarball check packs through `mise`, and the tarball is already here
  await github.stubbed('exit 0', 'mise')
  vi.stubEnv('PATH', [join(import.meta.dirname, 'fixtures'), process.env.PATH].join(delimiter))
  const calls = join(checkout, 'calls.log')
  const decoder = new TextDecoder()
  let printed = ''
  const child = Bun.spawn([TASK], {
    cwd: checkout,
    env: { ...process.env, GH_CALLS: calls },
    terminal: {
      data: (terminal, bytes) => {
        printed += decoder.decode(bytes, { stream: true })
        for (const [question, reply] of replies) {
          if (!question.test(printed)) continue
          replies.delete(question)
          terminal.write(reply)
        }
      }
    }
  })
  const status = await child.exited
  child.terminal!.close()
  const writes = (await readFile(calls, 'utf8'))
    .trim()
    .split('\n')
    .filter(call => !READS.test(call))
  return { status, unasked: [...replies.keys()], writes }
}

describe('repo:release at a terminal', () => {
  it.each<[string, [RegExp, string][]]>([
    [
      'the notes',
      [
        [NEXT, '\r'],
        [NOTES, 'n\r']
      ]
    ],
    [
      'publishing',
      [
        [NEXT, '\r'],
        [NOTES, 'y\r'],
        [PRESS, 'n\r']
      ]
    ]
  ])('asks up to %s, and sends no write on a no', async (_, replies) => {
    expect(await atTerminal(new Map(replies))).toEqual({ status: 11, unasked: [], writes: [] })
  })
})
