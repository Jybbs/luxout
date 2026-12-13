import { expect, it } from 'vitest'

import type { Pair }                       from '../../../../.mise/backtest/replay.ts'
import { ALTITUDES, CLOUDS, score, table } from '../../../../.mise/backtest/score.ts'

const pair = (altitude: number, reading: number, lux: number, cloud?: number): Pair =>
  ({ altitude, clearSky: reading, cloud, day: 0, estimate: reading, factor: 1, lux, reading })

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
  const high = { ...pair(70, 100_000, 100_000), clearSky: 120_000, estimate: 120_000 }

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
