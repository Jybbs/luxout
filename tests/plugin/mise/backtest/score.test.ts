import { expect, it } from 'vitest'

import type { Pair }                       from '../../../../.mise/backtest/replay.ts'
import {
  ALTITUDES, CLOUDS, compare, comparison, holds, score, table
} from '../../../../.mise/backtest/score.ts'

const pair = (altitude: number, reading: number, lux: number, cloud?: number): Pair =>
  ({ altitude, clearSky: reading, cloud, day: '2025-06-14', estimate: reading, lux, perez: reading, reading })

it('scores each band by the median ratio and the median absolute log ratio', () => {
  const scores = score(
    [pair(10, 200, 100), pair(12, 100, 100), pair(14, 25, 100), pair(70, 100, 100)],
    ALTITUDES,
    ({ altitude }) => altitude
  )

  expect(scores).toEqual([
    { bias: 1, error: Math.log(2), label: '5° to 15°', minutes: 3 },
    { bias: 1, error: 0, label: 'Above 60°', minutes: 1 }
  ])
})

it('scores what `read` takes from a pair in place of its clamped reading', () => {
  const high = { ...pair(70, 100_000, 100_000), estimate: 120_000 }

  expect(score([high], ALTITUDES, ({ altitude }) => altitude, ({ estimate }) => estimate))
    .toEqual([{ bias: 1.2, error: Math.log(1.2), label: 'Above 60°', minutes: 1 }])
})

it('holds a band’s lower edge and leaves its upper edge to the next band', () => {
  expect(score([pair(5, 1, 1), pair(-6, 1, 1), pair(-6.1, 1, 1)], ALTITUDES, ({ altitude }) => altitude)
    .map(({ label, minutes }) => [label, minutes]))
    .toEqual([['-6° to 5°', 1], ['5° to 15°', 1]])
})

it('leaves a minute with no cloud cover out of every cloud band', () => {
  expect(score([pair(40, 1, 1, 100), pair(40, 1, 1), pair(40, 1, 1, 25)], CLOUDS, ({ cloud }) => cloud)
    .map(({ label, minutes }) => [label, minutes]))
    .toEqual([['25% to 50%', 1], ['75% to 100%', 1]])
})

it('sets the scores out as a table with the error as a factor', () => {
  expect(table('Sun altitude', [{ bias: 0.5, error: Math.log(2), label: 'Above 60°', minutes: 1234 }]))
    .toBe([
      '| **Sun altitude** | **Minutes** | **Bias** | **Error** | **Off by a factor of** |',
      '|---|---|---|---|---|',
      '| Above 60° | 1,234 | 0.50 | 0.69 | 2.00 |'
    ].join('\n'))
})

const days = (clearSky: number, perez: number, count: number, altitude = 40, cloud = 80): Pair[] =>
  Array.from({ length: count * 10 }, (_, index) => ({
    ...pair(altitude, clearSky, 100, cloud),
    day   : `2025-06-${String(1 + Math.floor(index / 10)).padStart(2, '0')}`,
    perez : perez * (index % 20 < 10 ? 1 : 1.5) // the days differ, so the standard error is not zero
  }))

it('compares the two readings per band beside the standard error of the clear-sky error across days', () => {
  const [band] = compare(days(100, 100, 4), ALTITUDES, ({ altitude }) => altitude)

  expect(band).toMatchObject({ days: 4, label: '30° to 60°', minutes: 40 })
  expect(band?.clearSky).toBe(0)
  expect(band?.standardError).toBe(0)
})

it('leaves a day holding fewer than ten minutes of a band out of the standard error', () => {
  const pairs  = [...days(100, 100, 2), pair(40, 100, 100, 80)]
  const [band] = compare(pairs, ALTITUDES, ({ altitude }) => altitude)

  expect(band).toMatchObject({ days: 2, minutes: 21 })
})

it.each([
  { clouds: [[60, 80, 120]], expected: true,  name: 'a Perez error that falls in a cloud band above 50%' },
  { clouds: [[60, 80, 80]],  expected: false, name: 'a Perez error that holds in a cloud band above 50%' },
  { clouds: [[10, 80, 120]], expected: true,  name: 'a Perez error that holds below 50%, where it may hold' }
])('weighs $name', ({ clouds, expected }) => {
  const bands = clouds.map(([from, clearSky, perez]) =>
    ({ clearSky: Math.log(100 / (clearSky ?? 1)), days: 5, from: from ?? 0, label: '', minutes: 50,
       perez: Math.log(100 / (perez ?? 1)), standardError: 0.01 }))

  expect(holds([], bands)).toBe(expected)
})

it('fails a band whose error rises by more than its standard error', () => {
  const band = { clearSky: 0.2, days: 5, from: 0, label: '', minutes: 50, perez: 0.25, standardError: 0.01 }

  expect(holds([band], [{ ...band, from: 75, perez: 0.1 }])).toBe(false)
  expect(holds([{ ...band, perez: 0.205 }], [{ ...band, from: 75, perez: 0.1 }])).toBe(true)
})

it('sets the comparisons out as a table', () => {
  const band = {
    clearSky      : 0.21,
    days          : 262,
    from          : 0,
    label         : '0% to 25%',
    minutes       : 5,
    perez         : 0.1,
    standardError : 0.009
  }

  expect(comparison('Total cloud cover', [band])).toBe([
    '| **Total cloud cover** | **Days** | **Clear-sky error** | **Perez error** | **Change** '
    + '| **Standard error** |',
    '|---|---|---|---|---|---|',
    '| 0% to 25% | 262 | 0.21 | 0.10 | -0.1100 | 0.0090 |'
  ].join('\n'))
})
