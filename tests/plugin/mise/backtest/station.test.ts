import { join } from 'node:path'

import { expect, it, vi } from 'vitest'

import { BMS, Station } from '../../../../.mise/backtest/station.ts'
import { test }         from '../../common/scratch.js'

const HEADER = 'Year,DOY,MST,Global Photometric LI-210 [klux],Total Cloud Cover [%]'
const csv    = (...rows: string[]): string => [HEADER, ...rows].join('\n')

const answer = (text: string) => vi.fn<(url: string) => Promise<Response>>(async () => new Response(text))

it('reads each minute the photometer holds above zero, at its time in UTC', () => {
  expect(Station.parse(csv('2025,166,1200,62.5,40', '2025,166,5,0.004,-1', '2025,1,0,1.5,100')))
    .toEqual([
      { cloud: 40, instant: new Date('2025-06-15T19:00:00Z'), lux: 62500 },
      { cloud: undefined, instant: new Date('2025-06-15T07:05:00Z'), lux: 4 },
      { cloud: 100, instant: new Date('2025-01-01T07:00:00Z'), lux: 1500 }
    ])
})

it('carries an evening minute of the station’s day into the next UTC day', () => {
  expect(Station.parse(csv('2025,166,1700,10,40')).map(({ instant }) => instant))
    .toEqual([new Date('2025-06-16T00:00:00Z')])
})

it('leaves out a minute the photometer reads at zero, below, or as the missing code', () => {
  expect(Station.parse(csv('2025,166,1200,0,40', '2025,166,1201,-0.002,40', '2025,166,1202,-7999,40')))
    .toEqual([])
})

it('reads a cloud cover outside 0 to 100 as no value', () => {
  expect(Station.parse(csv('2025,166,1200,10,-7999', '2025,166,1201,10,101')).map(({ cloud }) => cloud))
    .toEqual([undefined, undefined])
})

it('leaves out a minute whose time is no number', () => {
  expect(Station.parse(csv('2025,166,,10,50'))).toEqual([])
})

it('fails naming the column a header lacks', () => {
  expect(() => Station.parse('Year,DOY\n2025,1'))
    .toThrow('The station\'s header holds no "Total Cloud Cover [%]" column')
})

test('requests one day from the API and keeps it, so a second read sends nothing', async ({ scratch }) => {
  const fetch   = answer(csv('2025,166,1200,62.5,40'))
  const station = new Station(join(scratch, 'cache'), fetch)
  const first   = await station.day('20250615')

  expect(await new Station(join(scratch, 'cache'), fetch).day('20250615')).toEqual(first)
  expect(fetch.mock.calls).toEqual([[`${BMS.api}?site=BMS&begin=20250615&end=20250615`]])
})

test('fails naming the status the API answered', async ({ scratch }) => {
  const station = new Station(scratch, async () => new Response('', { status: 503 }))

  await expect(station.day('20250615')).rejects.toThrow('The station answered 503 for 20250615')
})

test('reads each day of a span in order, both ends included', async ({ scratch }) => {
  const fetch = answer(csv('2025,166,1200,62.5,40'))

  await new Station(scratch, fetch).span('2025-01-30', '2025-02-02')

  expect(fetch.mock.calls.map(([url]) => url.slice(-8)))
    .toEqual(['20250130', '20250131', '20250201', '20250202'])
})
