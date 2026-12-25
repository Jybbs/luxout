import { chmod } from 'node:fs/promises'
import { delimiter, join } from 'node:path'

import { vi } from 'vitest'

import type { Answer, Gh } from '../../../.github/scripts/gh.ts'
import { scratchOf } from './scratch.ts'

/**
 * A `gh` call that exits with `code`, printing `stdout` and `stderr`.
 */
export const answer = (code = 0, stdout = '', stderr = ''): Answer => ({ code, stderr, stdout })

/**
 * A `gh` answering every call with `answer(...parts)`.
 */
export const answered =
  (...parts: Parameters<typeof answer>): Gh =>
  async () =>
    answer(...parts)

/**
 * A successful `gh` call printing `body` as JSON.
 */
export const found = (body: unknown) => answer(0, JSON.stringify(body))

/**
 * A `gh` call GitHub answered with a 404.
 */
export const missing = () => answer(1, '', 'gh: Not Found (HTTP 404)')

/**
 * A `gh` answering only the calls `routes` lists, each under its arguments
 * joined by spaces, and throwing on any other.
 */
export const routed =
  (routes: Record<string, Answer>): Gh =>
  async args => {
    const line = args.join(' ')
    const held = routes[line]
    if (!held) throw new Error(`No stand-in for gh ${line}`)
    return held
  }

/**
 * Puts first on `PATH`, for one test, a `command` (`gh` by default) that runs
 * the shell `script`.
 */
export const stubbed = async (script: string, command = 'gh') => {
  const bin = await scratchOf(`${command}-`)
  await Bun.write(join(bin, command), `#!/bin/sh\n${script}\n`)
  await chmod(join(bin, command), 0o755)
  vi.stubEnv('PATH', `${bin}${delimiter}${process.env.PATH}`)
}
