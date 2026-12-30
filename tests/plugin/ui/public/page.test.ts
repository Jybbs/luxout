/** @vitest-environment happy-dom */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setImmediate } from 'node:timers/promises'

import { RequestError } from '@homebridge/plugin-ui-utils'
import type { PluginConfig } from '@homebridge/plugin-ui-utils/ui.interface'
import { MockHomebridgePluginUi } from '@homebridge/plugin-ui-utils/ui.mock'
import { screen } from '@testing-library/dom'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

import schema from '../../../../config.schema.json' with { type: 'json' }
import { Geocoder } from '../../../../src/ui/geocoder.js'
import { LocationService } from '../../../../src/ui/location.js'
import { LocationPage } from '../../../../src/ui/public/page.js'
import { answering } from '../../common/fetch.js'
import { boston } from '../../common/places.js'
import search from '../fixtures/search.json' with { type: 'json' }

const ADDISON = 'Addison, Texas, United States'
const BOSTON = {
  latitude: boston.latitude,
  longitude: boston.longitude,
  name: 'Daylight',
  place: { country: 'United States', name: 'Boston', region: 'Massachusetts' },
  platform: 'Luxout'
}
const LOUVRE = 'Paris 01 Louvre, Île-de-France Region, France'
const PARIS = 'Paris, Île-de-France Region, France'
const markup = join(import.meta.dirname, '../../../../src/ui/public/index.html')

/**
 * Stands in for the `window.homebridge` the Homebridge UI injects, answering
 * each path the server script registers through the location service it runs
 * and rejecting a failed request with the message and the error the UI hands
 * the page, or with `Not Found` for a path the server script never registers.
 */
class Homebridge extends MockHomebridgePluginUi {
  readonly #language: string
  readonly #service: LocationService

  constructor(blocks: PluginConfig[], fetch: typeof globalThis.fetch, language: string) {
    super()
    this.#language = language
    this.#service = new LocationService(new Geocoder(fetch))
    this.mockPluginConfig = blocks
    this.mockPluginSchema = schema
  }

  override async i18nCurrentLang(): Promise<string> {
    return this.#language
  }

  override async request(path: string, body?: unknown): Promise<{}> {
    try {
      switch (path) {
        case '/check':
          return structuredClone(this.#service.check(body))
        case '/search':
          return structuredClone(await this.#service.search(body))
        default:
          throw { message: 'Not Found', path }
      }
    } catch (error) {
      throw error instanceof RequestError ? { error: error.requestError, message: error.message } : error
    }
  }
}

beforeEach(async () => {
  document.body.classList.remove('dark-mode')
  document.body.innerHTML = await readFile(markup, 'utf8')
})

it.each([
  ['light', '#1a1a1a', '#1a1a1a'],
  ['dark', '#f2f1ee', null]
] as const)('shows the %s symbol when the settings open', async (scheme, ink, edge) => {
  document.body.classList.toggle('dark-mode', scheme === 'dark')
  const style = document.createElement('style')

  style.textContent = await readFile(join(import.meta.dirname, '../../../../src/ui/public/index.css'), 'utf8')
  document.body.append(style)
  await open()

  const svg = screen.getByRole('img', { name: 'Luxout' })
  const visible = svg.querySelector(`g.${scheme}`)!
  const hidden = svg.querySelector(`g:not(.${scheme})`)!
  const paths = visible.querySelectorAll('path')

  expect(svg.querySelectorAll('g')).toHaveLength(2)
  expect(getComputedStyle(visible).display).not.toBe('none')
  expect(getComputedStyle(hidden).display).toBe('none')
  expect(paths).toHaveLength(4)
  expect(paths[0]!.getAttribute('fill')).toBe(ink)
  expect(paths[3]!.getAttribute('stroke')).toBe(edge)

  document.body.classList.toggle('dark-mode')
  expect(getComputedStyle(visible).display).toBe('none')
  expect(getComputedStyle(hidden).display).not.toBe('none')
})

it.each(['light', 'dark'])('keeps the %s symbol’s outlines in drawing order', async scheme => {
  await open()

  const svg = screen.getByRole('img', { name: 'Luxout' })
  const group = svg.querySelector(`g.${scheme}`)!
  const paths = Array.from(group.querySelectorAll('path'), path => path.getAttribute('d')!.split(/(?=[A-Z])/))

  expect(svg.getAttribute('viewBox')).toBe('0 0 32 32')
  expect(group.getAttribute('transform')).toBe('scale(.5) translate(-3.5 0)')
  expect(paths).toMatchInlineSnapshot(`
    [
      [
        "M9.2 12",
        "C9.2 5.8 16.5 2 25.5 2",
        "C31 2 34.2 3.2 33.4 6",
        "L24.7 38",
        "C21.7 49 31 54.4 47 54",
        "C54 53.5 59 49.5 62 43",
        "C61.5 55 54 62 45 62",
        "C34 62 27 55 18 55",
        "C14 55 11 56.5 8.5 59",
        "C11.5 54 13 45 15.5 35",
        "L22.3 10",
        "C22.8 7 16.4 5.4 16.4 12",
        "A3.6 3.6 0 0 1 9.2 12",
        "Z",
      ],
      [
        "M60.4 16.9",
        "A1 1 0 0 0 58.67 15.9",
        "L47.28 33.02",
        "A2.3 2.3 0 1 0 51.26 35.32",
        "Z",
      ],
      [
        "M41.98 25.11",
        "A1 1 0 0 0 40.02 25.11",
        "L38.74 31.66",
        "A2.3 2.3 0 1 0 43.26 31.66",
        "Z",
        "M61.75 37.66",
        "A1 1 0 0 0 60.77 35.96",
        "L54.45 38.13",
        "A2.3 2.3 0 1 0 56.71 42.04",
        "Z",
      ],
      [
        "M30 48.5",
        "A11 11 0 0 1 52 48.5",
        "Z",
      ],
    ]
  `)
})

it('shows the generated form below the page as it opens', async () => {
  const { form } = await open()

  expect(form).toHaveBeenCalledOnce()
})

it('shows the coordinates and the place the block keeps as the page opens', async () => {
  await open()

  expect(kept()).toStrictEqual({
    latitude: '42.36',
    longitude: '−71.06',
    place: 'Boston, Massachusetts, United States'
  })
  expect(screen.getByText('No place kept yet').hidden).toBe(true)
})

it('shows the hint in place of the coordinates where the block keeps none', async () => {
  await open({ blocks: [] })

  expect(kept()).toStrictEqual({ latitude: '', longitude: '', place: '' })
  expect(screen.getByText('No place kept yet').hidden).toBe(false)
})

it('hands the UI nothing as it opens, so the block stands as the form holds it', async () => {
  const { update } = await open()

  expect(update).not.toHaveBeenCalled()
})

it('holds the UI’s spinner until a search answers, then lists each match by its label', async () => {
  const pending = Promise.withResolvers<Response>()
  const { hide, show, submit } = await open({ fetch: vi.fn<typeof fetch>().mockReturnValue(pending.promise) })

  await submit('75001')

  expect(show).toHaveBeenCalledOnce()
  expect(hide).not.toHaveBeenCalled()

  pending.resolve(Response.json(search))

  expect(await labels()).toStrictEqual([PARIS, ADDISON, LOUVRE])
  expect(hide).toHaveBeenCalledOnce()
  expect(screen.getByText('Matches appear here').hidden).toBe(true)
})

it('sends no search for an empty query', async () => {
  const fetch = answering(Response.json(search))
  const { submit, toast } = await open({ fetch })

  await submit(' ')

  expect(fetch).not.toHaveBeenCalled()
  expect(toast).not.toHaveBeenCalled()
})

it.each(['answers', 'fails'])(
  'keeps the spinner and list with the new search while the previous one %s',
  async outcome => {
    const first = Promise.withResolvers<Response>()
    const second = Promise.withResolvers<Response>()
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const { hide, submit, toast, user } = await open({ fetch })

    await submit('Old')
    await user.clear(screen.getByRole('searchbox'))
    await submit('New')
    first.resolve(Response.json(outcome === 'answers' ? search : {}))
    await setImmediate()

    expect(hide).not.toHaveBeenCalled()
    expect(toast).not.toHaveBeenCalled()
    expect(screen.queryByRole('listbox')).toBeNull()

    second.resolve(Response.json({ results: [search.results[1]] }))
    expect(await labels()).toEqual([ADDISON])
    expect(hide).toHaveBeenCalledOnce()
  }
)

it('ignores earlier matches arriving after the latest search has finished', async () => {
  const first = Promise.withResolvers<Response>()
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce(Response.json({ results: [search.results[1]] }))
  const { hide, submit, user } = await open({ fetch })

  await submit('Old')
  await user.clear(screen.getByRole('searchbox'))
  await submit('New')
  expect(await labels()).toEqual([ADDISON])
  first.resolve(Response.json(search))
  await setImmediate()

  expect(await labels()).toEqual([ADDISON])
  expect(hide).toHaveBeenCalledOnce()
})

it('retires a pending search and its spinner as soon as coordinates are submitted', async () => {
  const pending = Promise.withResolvers<Response>()
  const fetch = vi.fn<typeof globalThis.fetch>().mockReturnValue(pending.promise)
  const { hide, submit, user } = await open({ fetch })

  await submit('Old')
  await user.clear(screen.getByRole('searchbox'))
  await submit('1, 2')
  expect(hide).toHaveBeenCalledOnce()
  pending.resolve(Response.json(search))
  await setImmediate()

  expect(screen.queryByRole('listbox')).toBeNull()
  expect(kept()).toEqual({ latitude: '1', longitude: '2', place: '' })
  expect(hide).toHaveBeenCalledOnce()
})

it('searches in the language the Homebridge UI runs in', async () => {
  const fetch = answering(Response.json(search))
  const { submit } = await open({ fetch, language: 'pt-BR' })

  await submit('Paris')
  await labels()

  expect(fetch.mock.calls[0]?.[0]).toContain('&language=pt&')
})

it('shows a failed search’s message through the UI’s toast and lists no match', async () => {
  const { hide, submit, toast } = await open({ fetch: answering(Response.json({})) })

  await submit('SW1A 1AA')

  await setImmediate()
  expect(toast).toHaveBeenCalledExactlyOnceWith(
    'No place matches “SW1A 1AA”, so search by the city’s name instead'
  )
  expect(hide).toHaveBeenCalledOnce()
  expect(screen.getByText('Matches appear here').hidden).toBe(false)
  expect(screen.queryByRole('listbox')).toBeNull()
})

it('keeps the match the user clicks, through the check, in the whole block it hands the UI', async () => {
  const { update, user } = await searched()

  await user.click(option(ADDISON))

  await setImmediate()
  expect(update).toHaveBeenCalledExactlyOnceWith([
    {
      ...BOSTON,
      latitude: 32.96,
      longitude: -96.83,
      place: { country: 'United States', name: 'Addison', region: 'Texas' }
    }
  ])
  expect(option(ADDISON).getAttribute('aria-selected')).toBe('true')
  expect(kept()).toStrictEqual({ latitude: '32.96', longitude: '−96.83', place: ADDISON })
})

it.each([
  { keys: '{ArrowDown}', selected: ADDISON },
  { keys: '{ArrowDown}{ArrowUp}', selected: PARIS },
  { keys: '{End}', selected: LOUVRE },
  { keys: '{End}{ArrowDown}', selected: LOUVRE },
  { keys: '{End}{Home}', selected: PARIS },
  { keys: '{Enter}', selected: PARIS },
  { keys: '[Space]', selected: PARIS }
])('keeps the match $keys selects from the option the Tab key highlights', async ({ keys, selected }) => {
  const { update, user } = await searched()
  const listbox = screen.getByRole('listbox')

  await user.tab()
  await user.tab()

  expect(document.activeElement).toBe(listbox)
  expect(listbox.getAttribute('aria-activedescendant')).toBe(option(PARIS).id)

  await user.keyboard(keys)

  expect(listbox.getAttribute('aria-activedescendant')).toBe(option(selected, true).id)
  expect([...document.querySelectorAll('.list-group-item-highlight')]).toStrictEqual([option(selected, true)])
  await setImmediate()
  expect(kept().place).toBe(selected)
  expect(update).toHaveBeenLastCalledWith([
    expect.objectContaining({ place: expect.objectContaining({ name: selected.split(',')[0] }) })
  ])
})

it('stops the Up Arrow at the first option, keeping nothing', async () => {
  const { update, user } = await searched()

  await user.tab()
  await user.tab()
  await user.keyboard('{ArrowUp}')

  expect(screen.getByRole('listbox').getAttribute('aria-activedescendant')).toBe(option(PARIS).id)
  expect(screen.queryByRole('option', { selected: true })).toBeNull()
  expect(update).not.toHaveBeenCalled()
})

it('clears the option a search selected once the next search lists its matches', async () => {
  const { submit, user } = await searched({ fetch: vi.fn<typeof fetch>(async () => Response.json(search)) })

  await user.click(option(ADDISON))
  await user.clear(screen.getByRole('searchbox'))
  await submit('75001')
  await labels()

  expect(screen.queryByRole('option', { selected: true })).toBeNull()
  expect(document.querySelector('.list-group-item-highlight')).toBeNull()
})

it('highlights a typed letter’s match without selecting it, so Tab keeps nothing', async () => {
  const { update, user } = await searched()

  await user.tab()
  await user.tab()
  await user.keyboard('{a}')

  expect(screen.getByRole('listbox').getAttribute('aria-activedescendant')).toBe(option(ADDISON).id)

  await user.tab()

  expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Weather data by Open-Meteo.com' }))
  expect(screen.queryByRole('option', { selected: true })).toBeNull()
  expect(update).not.toHaveBeenCalled()
})

it('keeps the place the block holds in view while a new search lists its matches', async () => {
  await searched()

  expect(kept()).toStrictEqual({
    latitude: '42.36',
    longitude: '−71.06',
    place: 'Boston, Massachusetts, United States'
  })
})

it('clears the matches a search listed once the user types coordinates', async () => {
  const { submit, user } = await searched()

  await user.clear(screen.getByRole('searchbox'))
  await submit('48.85, 2.35')

  expect(screen.queryByRole('listbox')).toBeNull()
  expect(screen.getByText('Matches appear here').hidden).toBe(false)
})

it.each(['42.35843, -71.05977', '42.35843 -71.05977', '42.35843,-71.05977', ' +42.35843 , −71.05977 '])(
  'keeps the typed coordinates %j without a search, clearing the kept place',
  async typed => {
    const fetch = answering(Response.json(search))
    const { submit, update } = await open({ fetch })

    await submit(typed)

    await setImmediate()
    expect(update).toHaveBeenCalledExactlyOnceWith([{ ...BOSTON, place: undefined }])
    expect(fetch).not.toHaveBeenCalled()
    expect(kept().place).toBe('')
  }
)

it('fails typed coordinates past the bounds with the check’s message, keeping the block', async () => {
  const { submit, toast, update } = await open()

  await submit('91, 0')

  await setImmediate()
  expect(toast).toHaveBeenCalledExactlyOnceWith(
    'Coordinates take a latitude from -90 to 90 and a longitude from -180 to 180'
  )
  expect(update).not.toHaveBeenCalled()
  expect(kept().latitude).toBe('42.36')
})

it('writes back each change the form below the page reported before the page’s own', async () => {
  const { homebridge, update, user } = await searched()

  homebridge.dispatchEvent(new MessageEvent('configChanged', { data: [{ ...BOSTON, name: 'Outdoors' }] }))
  await user.click(option(PARIS))

  await setImmediate()
  expect(update).toHaveBeenCalledExactlyOnceWith([
    expect.objectContaining({ latitude: 48.85, longitude: 2.35, name: 'Outdoors' })
  ])
})

it.each(['answers', 'fails'])(
  'discards an earlier match’s validation when it %s after a newer choice',
  async outcome => {
    const { homebridge, toast, update, user } = await searched()
    const pending = Promise.withResolvers<{}>()

    vi.spyOn(homebridge, 'request').mockReturnValueOnce(pending.promise)
    await user.click(option(PARIS))
    await user.click(option(ADDISON))
    if (outcome === 'answers') pending.resolve({ latitude: 48.85, longitude: 2.35 })
    else pending.reject(new Error('late failure'))
    await setImmediate()

    expect(toast).not.toHaveBeenCalled()
    expect(update).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ latitude: 32.96 })])
    expect(kept().place).toBe(ADDISON)
  }
)

it('checks the form again before writing a choice even without a change event', async () => {
  const { homebridge, submit, update } = await open()
  const edited = { ...BOSTON, name: 'Kitchen', thresholds: [{ name: 'Hall' }] }

  homebridge.mockPluginConfig = [edited]
  await submit('10, 20')

  expect(update).toHaveBeenCalledExactlyOnceWith([
    {
      ...edited,
      latitude: 10,
      longitude: 20,
      place: undefined
    }
  ])
})

it('keeps newer form values alongside edits reported only by a change event', async () => {
  const { homebridge, submit, update } = await open()
  const thresholds = [{ name: 'Hall' }]
  const data = [{ ...BOSTON, name: 'Garden', thresholds }]

  homebridge.dispatchEvent(new MessageEvent('configChanged', { data }))
  homebridge.mockPluginConfig = [{ ...BOSTON, _bridge: { port: 51827 }, name: 'Kitchen' }]
  await submit('10, 20')

  expect(update).toHaveBeenCalledExactlyOnceWith([
    {
      ...BOSTON,
      _bridge: { port: 51827 },
      latitude: 10,
      longitude: 20,
      name: 'Kitchen',
      place: undefined,
      thresholds
    }
  ])
})

it('prefers a change event that arrives while the current form is being read', async () => {
  const { homebridge, submit, update } = await open()
  const read = Promise.withResolvers<PluginConfig[]>()
  const data = [{ ...BOSTON, name: 'Kitchen' }]

  vi.spyOn(homebridge, 'getPluginConfig').mockReturnValueOnce(read.promise)
  await submit('10, 20')
  homebridge.dispatchEvent(new MessageEvent('configChanged', { data }))
  read.resolve([{ ...BOSTON, _bridge: { port: 51827 }, name: 'Garden' }])
  await setImmediate()

  expect(update).toHaveBeenCalledExactlyOnceWith([
    expect.objectContaining({ _bridge: { port: 51827 }, latitude: 10, longitude: 20, name: 'Kitchen' })
  ])
})

it('serializes writes and takes edits reported while the previous save is pending', async () => {
  const { homebridge, update, user } = await searched()
  const first = Promise.withResolvers<PluginConfig[]>()
  const edited = { ...BOSTON, _bridge: { port: 51827 }, name: 'Garden', thresholds: [{ name: 'Dusk' }] }

  update.mockReturnValueOnce(first.promise)
  await user.click(option(PARIS))
  await user.click(option(LOUVRE))
  await user.click(option(ADDISON))
  expect(update).toHaveBeenCalledOnce()
  expect(kept().latitude).toBe('42.36')
  homebridge.dispatchEvent(new MessageEvent('configChanged', { data: [edited] }))
  first.resolve(update.mock.calls[0]![0])
  await setImmediate()

  expect(update).toHaveBeenCalledTimes(2)
  expect(update).toHaveBeenLastCalledWith([
    {
      ...edited,
      latitude: 32.96,
      longitude: -96.83,
      place: { country: 'United States', name: 'Addison', region: 'Texas' }
    }
  ])
  expect(kept().place).toBe(ADDISON)
})

it('keeps a form edit when the first save reports its own older settings before a queued save', async () => {
  const { homebridge, update, user } = await searched()
  const first = Promise.withResolvers<PluginConfig[]>()
  const data = [{ ...BOSTON, name: 'Garden', thresholds: [{ name: 'Dusk' }] }]

  update.mockReturnValueOnce(first.promise)
  await user.click(option(PARIS))
  await user.click(option(ADDISON))
  homebridge.dispatchEvent(new MessageEvent('configChanged', { data }))
  homebridge.mockPluginConfig = update.mock.calls[0]![0]
  homebridge.dispatchEvent(new MessageEvent('configChanged', { data: homebridge.mockPluginConfig }))
  first.resolve(homebridge.mockPluginConfig)
  await setImmediate()

  expect(update).toHaveBeenLastCalledWith([
    expect.objectContaining({ latitude: 32.96, name: 'Garden', thresholds: [{ name: 'Dusk' }] })
  ])
})

it('keeps queued edits when the first change arrives during the second form read', async () => {
  const { homebridge, submit, update, user } = await open()
  const first = Promise.withResolvers<PluginConfig[]>()
  const read = Promise.withResolvers<PluginConfig[]>()

  update.mockReturnValueOnce(first.promise)
  await submit('1, 2')
  await user.clear(screen.getByRole('searchbox'))
  await submit('3, 4')

  const data = update.mock.calls[0]![0]
  const edits = { name: 'Garden', thresholds: [{ name: 'Dusk' }] }
  const getConfig = vi.spyOn(homebridge, 'getPluginConfig').mockReturnValueOnce(read.promise)

  homebridge.dispatchEvent(new MessageEvent('configChanged', { data: [{ ...BOSTON, ...edits }] }))
  first.resolve(data)
  await setImmediate()
  expect(getConfig).toHaveBeenCalledOnce()
  homebridge.dispatchEvent(new MessageEvent('configChanged', { data }))
  read.resolve(data)
  await setImmediate()

  expect(update).toHaveBeenCalledTimes(2)
  expect(update).toHaveBeenLastCalledWith([expect.objectContaining({ ...edits, latitude: 3, longitude: 4 })])
  expect(kept()).toEqual({ latitude: '3', longitude: '4', place: '' })
})

it.each(['during the second write', 'after the third write'])(
  'keeps form edits when the first save reports its old settings %s',
  async arrival => {
    const { homebridge, submit, update, user } = await open()
    const first = Promise.withResolvers<PluginConfig[]>()
    const second = Promise.withResolvers<PluginConfig[]>()
    const edits = { name: 'Garden', thresholds: [{ name: 'Dusk' }] }
    const changed = (data: PluginConfig[]) =>
      homebridge.dispatchEvent(new MessageEvent('configChanged', { data }))

    update.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    await submit('1, 2')
    await user.clear(screen.getByRole('searchbox'))
    await submit('3, 4')
    changed([{ ...BOSTON, ...edits }])

    const one = update.mock.calls[0]![0]

    homebridge.mockPluginConfig = one
    first.resolve(one)
    await setImmediate()

    const two = update.mock.calls[1]![0]

    expect(two).toEqual([expect.objectContaining({ ...edits, latitude: 3, longitude: 4 })])
    if (arrival === 'during the second write') changed(one)
    homebridge.mockPluginConfig = two
    second.resolve(two)
    await setImmediate()
    await user.clear(screen.getByRole('searchbox'))
    await submit('5, 6')
    await setImmediate()

    const three = update.mock.calls[2]![0]

    expect(three).toEqual([expect.objectContaining({ ...edits, latitude: 5, longitude: 6 })])
    changed(three)
    changed([{ ...three[0], name: 'Kitchen' }])
    if (arrival === 'after the third write') changed(one)
    changed([Object.fromEntries(Object.entries(two[0]!).toReversed())])
    expect(kept()).toEqual({ latitude: '5', longitude: '6', place: '' })

    await user.clear(screen.getByRole('searchbox'))
    await submit('7, 8')
    await setImmediate()
    expect(update).toHaveBeenLastCalledWith([
      expect.objectContaining({ ...edits, latitude: 7, longitude: 8, name: 'Kitchen' })
    ])
  }
)

it.each(['while a save is in flight', 'after a save that sent no notification'])(
  'writes back no form edit the user undid %s',
  async moment => {
    const { homebridge, submit, update, user } = await open()
    const changed = (data: PluginConfig[]) =>
      homebridge.dispatchEvent(new MessageEvent('configChanged', { data }))
    const saved = Promise.withResolvers<PluginConfig[]>()

    update.mockReturnValueOnce(saved.promise)
    await submit('1, 2')
    await setImmediate()

    const one = update.mock.calls[0]![0]

    homebridge.mockPluginConfig = one
    if (moment.startsWith('after')) saved.resolve(one)
    await setImmediate()

    changed([{ ...one[0], name: 'Edited' }])
    changed(one)
    saved.resolve(one)
    await setImmediate()
    await user.clear(screen.getByRole('searchbox'))
    await submit('3, 4')
    await setImmediate()

    expect(update).toHaveBeenLastCalledWith([
      expect.objectContaining({ latitude: 3, longitude: 4, name: BOSTON.name })
    ])
  }
)

it('cancels a pending location check as soon as a new search starts', async () => {
  const { homebridge, submit, update, user } = await searched()
  const pending = Promise.withResolvers<{}>()

  vi.spyOn(homebridge, 'request').mockReturnValueOnce(pending.promise)
  await user.click(option(PARIS))
  await user.clear(screen.getByRole('searchbox'))
  await submit('75001')
  pending.resolve({ latitude: 48.85, longitude: 2.35 })
  await setImmediate()

  expect(update).not.toHaveBeenCalled()
  expect(kept().latitude).toBe('42.36')
})

it('shows the saved location after a newer choice fails validation', async () => {
  const { homebridge, submit, toast, update, user } = await open()
  const first = Promise.withResolvers<PluginConfig[]>()

  update.mockReturnValueOnce(first.promise)
  await submit('1, 2')
  await user.clear(screen.getByRole('searchbox'))
  await submit('91, 4')
  expect(toast).toHaveBeenCalledOnce()

  homebridge.mockPluginConfig = update.mock.calls[0]![0]
  first.resolve(homebridge.mockPluginConfig)
  await setImmediate()

  expect(update).toHaveBeenCalledOnce()
  expect(kept()).toEqual({ latitude: '1', longitude: '2', place: '' })
})

it('keeps the previous location after a failed save and allows the next one', async () => {
  const { toast, update, user } = await searched()
  const original = kept()

  update.mockRejectedValueOnce(new Error('Save failed'))
  await user.click(option(PARIS))
  await setImmediate()
  expect(kept()).toEqual(original)
  expect(toast).toHaveBeenCalledExactlyOnceWith('Save failed')

  await user.click(option(ADDISON))
  await setImmediate()
  expect(update).toHaveBeenCalledTimes(2)
  expect(kept().place).toBe(ADDISON)
})

it('runs the queued write even when the first one fails', async () => {
  const { toast, update, user } = await searched()
  const first = Promise.withResolvers<PluginConfig[]>()

  update.mockReturnValueOnce(first.promise)
  await user.click(option(PARIS))
  await user.click(option(ADDISON))
  expect(update).toHaveBeenCalledOnce()
  first.reject(new Error('Save failed'))
  await setImmediate()

  expect(toast).not.toHaveBeenCalled()
  expect(update).toHaveBeenCalledTimes(2)
  expect(kept().place).toBe(ADDISON)
})

it('reflects external coordinates, names and removal, ignoring malformed messages', async () => {
  const { homebridge, update } = await open()
  const changed = (data: unknown) => homebridge.dispatchEvent(new MessageEvent('configChanged', { data }))

  changed([{ ...BOSTON, latitude: 1, longitude: -2, place: { name: 'New' } }])
  homebridge.dispatchEvent(new Event('configChanged'))
  for (const invalid of [null, BOSTON, [null], [42], [{ ...BOSTON, latitude: 120 }], [{ latitude: 1 }]]) {
    changed(invalid)
  }
  expect(kept()).toEqual({ latitude: '1', longitude: '−2', place: 'New' })
  changed([])
  expect(kept()).toEqual({ latitude: '', longitude: '', place: '' })
  expect(screen.getByText('No place kept yet').hidden).toBe(false)
  expect(update).not.toHaveBeenCalled()
})

it('reflects an external return to the saved location when the save sent no notification', async () => {
  const { homebridge, submit } = await open()

  await submit('1, 2')
  await setImmediate()
  homebridge.dispatchEvent(new MessageEvent('configChanged', { data: [BOSTON] }))
  expect(kept().latitude).toBe('42.36')
  homebridge.dispatchEvent(new MessageEvent('configChanged', { data: homebridge.mockPluginConfig }))
  expect(kept().latitude).toBe('1')
})

it('keeps a new external location when a pending save finishes', async () => {
  const { homebridge, update, user } = await searched()
  const first = Promise.withResolvers<PluginConfig[]>()
  const data = [{ ...BOSTON, latitude: 1, longitude: 2, place: undefined }]

  update.mockReturnValueOnce(first.promise)
  await user.click(option(PARIS))
  homebridge.dispatchEvent(new MessageEvent('configChanged', { data }))
  first.resolve(update.mock.calls[0]![0])
  await setImmediate()

  expect(kept()).toEqual({ latitude: '1', longitude: '2', place: '' })
})

it('writes back a change the form below reported while the check answered', async () => {
  const { homebridge, update, user } = await searched()
  const request = homebridge.request.bind(homebridge)

  vi.spyOn(homebridge, 'request').mockImplementation(async (path, body) => {
    homebridge.dispatchEvent(new MessageEvent('configChanged', { data: [{ ...BOSTON, name: 'Outdoors' }] }))

    return request(path, body)
  })
  await user.click(option(PARIS))

  await setImmediate()
  expect(update).toHaveBeenCalledExactlyOnceWith([
    expect.objectContaining({ latitude: 48.85, longitude: 2.35, name: 'Outdoors' })
  ])
})

it('builds a block on the platform the schema names where the plugin has none yet', async () => {
  const { update, user } = await searched({ blocks: [] })

  await user.click(option(ADDISON))

  await setImmediate()
  expect(update).toHaveBeenCalledExactlyOnceWith([
    {
      latitude: 32.96,
      longitude: -96.83,
      place: { country: 'United States', name: 'Addison', region: 'Texas' },
      platform: schema.pluginAlias
    }
  ])
})

it('sets the name of a match apart in semibold, in its option and in the place kept', async () => {
  const { user } = await searched()

  await user.click(option(ADDISON))

  await setImmediate()
  expect(kept().place).toBe(ADDISON)

  const names = [option(ADDISON), screen.getByRole('status', { name: 'Place' })].map(
    node => node.querySelector('strong.fw-semibold')?.textContent
  )

  expect(names).toStrictEqual(['Addison', 'Addison'])
})

it('writes each name a search returns as text, whatever markup it holds', async () => {
  const name = '<img src=x onerror=alert(1)>'
  const body = { results: [{ ...search.results[0], name }] }
  const { submit } = await open({ fetch: answering(Response.json(body)) })

  await submit('Paris')

  expect(await labels()).toStrictEqual([`${name}, Île-de-France Region, France`])
  expect(document.querySelector('img')).toBeNull()
})

it.each([
  { credit: 'Open-Meteo', href: 'https://open-meteo.com/', name: 'Weather data by Open-Meteo.com' },
  { credit: 'Open-Meteo', href: 'https://creativecommons.org/licenses/by/4.0/', name: 'CC BY 4.0' },
  { credit: 'GeoNames', href: 'https://www.geonames.org/', name: 'Location data from GeoNames' },
  { credit: 'GeoNames', href: 'https://creativecommons.org/licenses/by/4.0/', name: 'CC BY 4.0' }
])('credits $credit with a link to $href opening apart from the settings', async ({ credit, href, name }) => {
  await open()

  const links = screen
    .getAllByRole('link', { name })
    .filter(link => link.parentElement?.textContent.includes(credit))

  expect(links).toMatchObject([{ href, rel: 'noopener', target: '_blank' }])
})

it('links the stylesheet plugin:build copies beside the page', () => {
  expect(document.querySelector('link[rel="stylesheet"]')?.getAttribute('href')).toBe('index.css')
})

it('fails to open on markup missing a part of the page, naming the part', async () => {
  document.getElementById('unkept')?.remove()

  await expect(open()).rejects.toThrow(new TypeError('The page holds no #unkept'))
})

/**
 * Reads the latitude, the longitude, and the place the page shows as kept.
 */
function kept(): Record<'latitude' | 'longitude' | 'place', string> {
  const read = (name: string): string => screen.getByRole('status', { name }).textContent.trim()

  return { latitude: read('Latitude'), longitude: read('Longitude'), place: read('Place') }
}

/**
 * Waits for the listbox and reads the label of each option it lists.
 */
async function labels(): Promise<string[]> {
  const options = await screen.findAllByRole('option')

  return options.map(option => option.textContent.trim())
}

/**
 * Opens the page on `blocks`, answering each search through `fetch` in
 * `language`, with a spy on each call to the Homebridge UI a case reads.
 */
async function open({
  blocks = [BOSTON] as PluginConfig[],
  fetch = answering(Response.json(search)),
  language = 'en'
} = {}) {
  const homebridge = new Homebridge(blocks, fetch, language)
  const spies = {
    form: vi.spyOn(homebridge, 'showSchemaForm'),
    hide: vi.spyOn(homebridge, 'hideSpinner'),
    show: vi.spyOn(homebridge, 'showSpinner'),
    toast: vi.spyOn(homebridge.toast, 'error'),
    update: vi.spyOn(homebridge, 'updatePluginConfig')
  }

  await LocationPage.open(document, homebridge)

  const user = userEvent.setup()

  return {
    ...spies,
    homebridge: homebridge,
    submit: (text: string) => user.type(screen.getByRole('searchbox'), `${text}{Enter}`),
    user: user
  }
}

/**
 * Finds the option whose text reads `label`, selected where `selected` says so.
 */
function option(label: string, selected?: boolean): HTMLElement {
  return screen.getByRole('option', { name: (_, element) => element.textContent.trim() === label, selected })
}

/**
 * Opens the page and searches for `75001`, which the fixture answers with
 * Paris, Addison, and the Louvre.
 */
async function searched(options: Parameters<typeof open>[0] = {}) {
  const opened = await open(options)

  await opened.submit('75001')
  await labels()

  return opened
}
