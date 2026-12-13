import { expect, it } from 'vitest'

import { BANDS, adopted, fit, trials, verdict } from '../../../../.mise/backtest/adopt.ts'
import { RANGE, type Pair }                     from '../../../../.mise/backtest/replay.ts'
import { CLOUDS }                               from '../../../../.mise/backtest/score.ts'

const CLEAR = 1000

const pair = (day: number, altitude: number, quarter: number, lux: (factor: number) => number): Pair => {
  const factor = 0.2 + quarter * 0.2 + day * 0.01

  return {
    altitude,
    clearSky : CLEAR * factor,
    cloud    : (CLOUDS[quarter]?.from ?? NaN) + 1,
    curve    : CLEAR,
    day      : new Date(day * 86_400_000).toISOString().slice(0, 10),
    estimate : CLEAR * factor,
    factor,
    lux      : lux(factor),
    reading  : CLEAR * factor
  }
}

const week = (lux: (factor: number, quarter: number) => number): Pair[] =>
  Array.from({ length: 8 }, (_, day) => BANDS.flatMap(({ from }) =>
    CLOUDS.map((_cloud, quarter) => pair(day, from + 1, quarter, (factor) => lux(factor, quarter))))).flat()

it('holds a band for each limit the sensor raises the cloud factor below', () => {
  expect(BANDS.map(({ from, to }) => [from, to])).toEqual([[-6, 5], [5, 10], [10, 20]])
})

it('fits the power that the photometer’s readings follow', () => {
  expect(fit(week((factor) => CLEAR * factor ** 0.5))).toBe(0.5)
})

it('scores a reading past the top of the range as the top of the range', () => {
  expect(fit([{ ...pair(0, 0, 0, () => RANGE.max), curve: 10 * RANGE.max }])).toBe(0.2)
})

it('fits a power of 1 to no pairs', () => {
  expect(fit([])).toBe(1)
})

it('adopts the fitted powers where each band improves in both halves and no cloud quarter worsens', () => {
  const all = trials(week((factor) => CLEAR * factor ** 0.5))

  expect(all.map(({ band, half, power }) => [band, half, power])).toEqual([
    ['-6° to 5°', 0, 0.5], ['5° to 10°', 0, 0.5], ['10° to 20°', 0, 0.5],
    ['-6° to 5°', 1, 0.5], ['5° to 10°', 1, 0.5], ['10° to 20°', 1, 0.5]
  ])
  expect(adopted(all)).toBe(true)
  expect(verdict(all)).toContain('Fitted powers replace the current cloud factor: yes')
})

it('keeps the current cloud factor where the readings follow it already', () => {
  const all = trials(week((factor) => CLEAR * factor))

  expect(all.map(({ power }) => power)).toEqual([1, 1, 1, 1, 1, 1])
  expect(adopted(all)).toBe(false)
  expect(verdict(all)).toContain('Fitted powers replace the current cloud factor: no')
})

it('keeps the current cloud factor, naming the quarter, where one quarter of cloud reads worse', () => {
  const all = trials(week((factor, quarter) => CLEAR * (quarter === 3 ? factor : factor ** 0.5)))

  expect(adopted(all)).toBe(false)
  expect(verdict(all)).toContain('| 75% to 100% |')
})

it('keeps the current cloud factor where a band has no pairs to score', () => {
  expect(adopted(trials(week((factor) => CLEAR * factor ** 0.5).filter(({ altitude }) => altitude > 0))))
    .toBe(false)
})
