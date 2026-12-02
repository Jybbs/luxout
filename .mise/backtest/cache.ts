import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname }                    from 'node:path'

/**
 * Reads the JSON `file` keeps, passing each value through `reviver`, or else
 * writes what `produce` returns to it and returns that.
 */
export async function cached<T>(
  file     : string,
  produce  : () => Promise<T>,
  reviver? : (key: string, value: unknown) => unknown
): Promise<T> {
  const kept = await readFile(file, 'utf8').catch(() => undefined)

  if (kept !== undefined) return JSON.parse(kept, reviver)

  const value = await produce()

  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify(value))

  return value
}
