import { mkdir, readdir, rename, writeFile } from 'node:fs/promises'
import { dirname, join }                     from 'node:path'

import { expect, vi } from 'vitest'

import { Place }       from '../../../src/config/place.js'
import { WindowStore } from '../../../src/weather/store.js'
import { boston }      from '../common/places.js'
import { test }        from '../common/scratch.js'
import { parsed }      from '../common/window.js'
import forecast        from './fixtures/forecast.json' with { type: 'json' }

vi.mock(import('node:fs/promises'), async (original) => {
  const fs = await original()

  return {
    ...fs,
    rename    : vi.fn<typeof fs.rename>(fs.rename),
    writeFile : vi.fn<typeof fs.writeFile>(fs.writeFile)
  }
})

const FILE   = 'luxout-forecast.json'
const other  = new Place(40.71, -74.01)
const window = parsed(forecast, boston)

test('reads back the window it writes', async ({ scratch }) => {
  const store = new WindowStore(scratch)

  await store.write(window)

  await expect(store.read(boston)).resolves.toEqual(window)
})

test('writes one file under the storage directory and nothing beside it', async ({ scratch }) => {
  await new WindowStore(scratch).write(window)

  await expect(readdir(scratch)).resolves.toEqual([FILE])
})

test('flushes concurrent writes to distinct files beside the destination', async ({ scratch }) => {
  const store   = new WindowStore(scratch)
  const windows = [window, parsed(forecast, other)]

  await Promise.all(windows.map((value) => store.write(value)))

  const writes = vi.mocked(writeFile).mock.calls.slice(-2)

  expect(new Set(writes.map(([file]) => file)).size).toBe(2)
  for (const [file, contents, options] of writes) {
    expect(typeof file === 'string' && dirname(file)).toBe(scratch)
    expect(file).not.toBe(join(scratch, FILE))
    expect(windows.map((value) => JSON.stringify(value))).toContain(contents)
    expect(options).toMatchObject({ flush: true })
    expect(rename).toHaveBeenCalledWith(file, join(scratch, FILE))
  }
  await expect(readdir(scratch)).resolves.toEqual([FILE])
  expect([await store.read(boston), await store.read(other)]).toEqual(
    expect.arrayContaining([expect.anything(), undefined])
  )
})

test('cleans up a failed rename and preserves the previous file', async ({ scratch }) => {
  const store = new WindowStore(scratch)

  await store.write(window)
  vi.mocked(rename).mockRejectedValueOnce(new Error('rename failed'))

  await expect(store.write(parsed(forecast, other))).rejects.toThrow('rename failed')
  await expect(store.read(boston)).resolves.toEqual(window)
  await expect(readdir(scratch)).resolves.toEqual([FILE])
})

test('keeps the previous window when a write stops partway', async ({ scratch }) => {
  const store    = new WindowStore(scratch)
  const write    = vi.mocked(writeFile)
  const original = write.getMockImplementation()

  await store.write(window)
  write.mockImplementationOnce(async (file) => {
    await original?.(file, '{"latitude":40.71,"longitude":-74.01,"minu')
    throw new Error('ENOSPC: no space left on device, write')
  })

  await expect(store.write(parsed(forecast, other))).rejects.toThrow('ENOSPC')
  await expect(store.read(boston)).resolves.toEqual(window)
  await expect(readdir(scratch)).resolves.toEqual([FILE])
})

test('reads no window from a storage directory holding none', async ({ scratch }) => {
  await expect(new WindowStore(scratch).read(boston)).resolves.toBeUndefined()
})

test.for([
  { contents: '{"latitude":42.36,', name: 'a file that is not JSON' },
  { contents: '{}', name: 'JSON that holds no window' },
  {
    contents : JSON.stringify({ ...window.toJSON(), minutely_15: { time: [] } }),
    name     : 'a window missing its irradiances'
  }
])('reads no window from $name', async ({ contents }, { scratch }) => {
  await writeFile(join(scratch, FILE), contents)

  await expect(new WindowStore(scratch).read(boston)).resolves.toBeUndefined()
})

test('reads no window fetched for other coordinates', async ({ scratch }) => {
  const store = new WindowStore(scratch)

  await store.write(window)

  await expect(store.read(other)).resolves.toBeUndefined()
})

test('rejects on a read error other than a missing file', async ({ scratch }) => {
  await mkdir(join(scratch, FILE))

  await expect(new WindowStore(scratch).read(boston)).rejects.toMatchObject({ code: 'EISDIR' })
})
