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

it('fits each half on the other half’s days and names the half it scored', () => {
  const all = trials(week((factor) => CLEAR * factor ** 0.5).map((each) =>
    (Date.parse(each.day) / 86_400_000) % 2 === 1 ? each : { ...each, lux: CLEAR * each.factor ** 0.8 }))

  expect(all.map(({ half, power }) => [half, power]))
    .toEqual([[0, 0.5], [0, 0.5], [0, 0.5], [1, 0.8], [1, 0.8], [1, 0.8]])
  expect(verdict(all)).toContain('| -6° to 5° | Even days | 0.50 |')
})

it('takes the standard error of the change across the scored days', () => {
  const at = (day: number, factor: number, power: number): Pair =>
    ({ ...pair(day, 11, 0, () => 0), cloud: undefined, factor, lux: CLEAR * factor ** power })
  const [even] = trials([at(0, 0.25, 1), at(1, 0.25, 0.5), at(2, 0.64, 1), at(3, 0.64, 0.5)])

  expect(even?.power).toBe(0.5)
  expect(even?.error).toBeCloseTo(Math.log(0.64 / 0.25) / 4)
})

it('keeps the current cloud factor where a band falls by less than twice its standard error', () => {
  const trial = { after: 0, before: 0, band: '', cells: [], change: -0.03, error: 0.02, half: 0, power: 0.5 }

  expect(adopted(BANDS.flatMap(() => [trial, { ...trial, half: 1 }]))).toBe(false)
})

it('sets each cloud quarter’s error under the current and the fitted cloud factor in a table', () => {
  const report = verdict(trials(week((factor) => CLEAR * factor ** 0.5)))

  expect(report).toContain('| -6° to 5° | Even days | 0% to 25% | 0.735 | 0.000 |')
  expect(report).toContain('| 10° to 20° | Odd days | 75% to 100% | 0.087 | 0.000 |')
  expect(report.match(/\| (?:Even|Odd) days \| \d+% to \d+% \|/gu)).toHaveLength(24)
})

it('keeps the current cloud factor where a band has no pairs to score', () => {
  expect(adopted(trials(week((factor) => CLEAR * factor ** 0.5).filter(({ altitude }) => altitude > 0))))
    .toBe(false)
})
