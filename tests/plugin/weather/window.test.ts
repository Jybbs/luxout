import { fc, test }   from '@fast-check/vitest'
import { expect, it } from 'vitest'

import { Place }                           from '../../../src/config/place.js'
import { FORECAST_FIELDS, ForecastWindow } from '../../../src/weather/window.js'
import { parsed, spaced }                  from '../common/window.js'
import forecast                            from './fixtures/forecast.json' with { type: 'json' }

const DAY      = 86_400_000
const FIRST    = Date.parse('2026-10-04T10:15:00Z')
const LAST     = Date.parse('2026-10-04T17:00:00Z')
const place    = new Place(42.35843, -71.05977)
const readings = fc.array(fc.double({ max: 1400, min: 0, noNaN: true }))
const starts   = fc.integer({ max: 2_000_000_000, min: 0 })
const steps    = forecast.minutely_15
const around   = fc.integer({ max: LAST + DAY, min: FIRST - DAY })
const inside   = fc.integer({ max: LAST, min: FIRST })
const window   = parsed(forecast, place)

it('holds one time in milliseconds, three irradiances, and a dew point per step of the forecast', () => {
  expect(window).toMatchObject({
    dewPoints   : steps.dew_point_2m,
    diffuses    : steps.diffuse_radiation_instant,
    directs     : steps.direct_normal_irradiance_instant,
    irradiances : steps.shortwave_radiation_instant,
    place       : place,
    times       : steps.time.map((seconds) => seconds * 1000)
  })
})

it('ignores every field Open-Meteo sends beside the steps', () => {
  const body = {
    ...forecast,
    generationtime_ms : 0.047,
    latitude          : 42.365166,
    minutely_15       : { ...steps, cloud_cover: steps.time.map(() => 100) },
    minutely_15_units : { shortwave_radiation_instant: 'W/m²', time: 'unixtime' }
  }

  expect(parsed(body, place)).toEqual(window)
})

it('fails a body missing minutely_15', () => {
  expect(ForecastWindow.parse({}, place)).toMatchObject({
    message : 'missing_value at .minutely_15 (missing value)',
    ok      : false
  })
})

it.each([
  {
    message : 'missing_value at .minutely_15.dew_point_2m (missing value) (+ 3 other issues)',
    name    : 'steps missing the forecast fields',
    steps   : { time: steps.time }
  },
  {
    message : 'missing_value at .minutely_15.diffuse_radiation_instant (missing value)',
    name    : 'steps missing the diffuse sunlight',
    steps   : without('diffuse_radiation_instant')
  },
  {
    message : 'missing_value at .minutely_15.time (missing value)',
    name    : 'steps missing the times',
    steps   : without('time')
  },
  {
    message : 'custom_error at .minutely_15 (the step times and the forecast fields differ in length)',
    name    : 'arrays that differ in length',
    steps   : { ...steps, time: steps.time.slice(1) }
  },
  {
    message : 'custom_error at .minutely_15 (the steps sit other than 900 seconds apart)',
    name    : 'steps 1800 seconds apart',
    steps   : { ...steps, time: steps.time.map((seconds, index) => seconds + index * 900) }
  },
  {
    message : 'custom_error at .minutely_15 (the steps sit other than 900 seconds apart)',
    name    : 'one step a second late',
    steps   : { ...steps, time: steps.time.map((seconds, index) => index === 5 ? seconds + 1 : seconds) }
  },
  {
    message : 'invalid_type at .minutely_15.time.5 (expected number)',
    name    : 'a timestamp that is null',
    steps   : { ...steps, time: nulled(steps.time, 5) }
  },
  {
    message : 'invalid_type at .minutely_15.time.0 (expected number) (+ 27 other issues)',
    name    : 'step times written as strings',
    steps   : { ...steps, time: steps.time.map(String) }
  }
])('fails $name', ({ message, steps }) => {
  expect(ForecastWindow.parse({ minutely_15: steps }, place)).toMatchObject({ message, ok: false })
})

it.each(FORECAST_FIELDS)('keeps a null %s in place across a stored round trip', (field) => {
  const minutely_15 = { ...steps, [field]: nulled(steps[field], 5) }
  const gapped      = parsed({ minutely_15 }, place)

  expect(gapped.times).toEqual(window.times)
  expect(gapped.toJSON().minutely_15).toEqual(minutely_15)
  expect(ForecastWindow.restore(gapped.toJSON())).toEqual({ ok: true, value: gapped })
})

it.each(['0', NaN, Infinity])('rejects an irradiance of %j', (value) => {
  const short       = [value, ...steps.shortwave_radiation_instant.slice(1)]
  const minutely_15 = { ...steps, shortwave_radiation_instant: short }

  expect(ForecastWindow.parse({ minutely_15 }, place).ok).toBe(false)
})

it.each([
  { bracket: [0, 1],    minutes: 15 },
  { bracket: undefined, minutes: 16 },
  { bracket: undefined, minutes: 30 },
  { bracket: undefined, minutes: 44 },
  { bracket: [3, 4],    minutes: 45 },
  { bracket: [3, 4],    minutes: 60 }
])('requires adjacent shortwave readings at minute $minutes around a gap', ({ bracket, minutes }) => {
  const gapped  = spaced([0, 1, null, 3, 4], place, FIRST)
  const instant = new Date(FIRST + minutes * 60_000)

  expect(gapped.bracket(instant)).toEqual(bracket)
  expect(gapped.covers(instant)).toBe(bracket !== undefined)
})

it.each([
  { bracket: undefined, instant: '2026-10-04T10:14:59Z', name: 'a second before the first step' },
  { bracket: [0, 1],    instant: '2026-10-04T10:15:00Z', name: 'the first step' },
  { bracket: [0, 1],    instant: '2026-10-04T10:20:00Z', name: 'a minute between the first two steps' },
  { bracket: [0, 1],    instant: '2026-10-04T10:30:00Z', name: 'the second step' },
  { bracket: [1, 2],    instant: '2026-10-04T10:30:01Z', name: 'a second after the second step' },
  { bracket: [26, 27],  instant: '2026-10-04T16:59:59Z', name: 'a second before the last step' },
  { bracket: [26, 27],  instant: '2026-10-04T17:00:00Z', name: 'the last step' },
  { bracket: undefined, instant: '2026-10-04T17:00:01Z', name: 'a second after the last step' }
])('brackets $name with $bracket', ({ bracket, instant }) => {
  expect(window.bracket(new Date(instant))).toEqual(bracket)
})

test.prop([inside])('brackets an instant in the window by two adjacent steps', (time) => {
  const [before = NaN, after = NaN] = window.bracket(new Date(time)) ?? []

  expect(after - before).toBe(1)
  expect(window.times[before]).toBeLessThanOrEqual(time)
  expect(window.times[after]).toBeGreaterThanOrEqual(time)
})

test.prop([around])('covers the instants from the first step to the last', (time) => {
  expect(window.covers(new Date(time))).toBe(time >= FIRST && time <= LAST)
})

it.each([
  { irradiances: [],  name: 'no step' },
  { irradiances: [0], name: 'one step' }
])('covers no instant in a window holding $name', ({ irradiances }) => {
  expect(spaced(irradiances, place, FIRST).covers(new Date(FIRST))).toBe(false)
})

it('shapes the window as the body it parsed, beside the coordinates of its place', () => {
  expect(window.toJSON()).toEqual({ latitude: 42.36, longitude: -71.06, ...forecast })
})

test.prop([starts, readings])('restores every window from the shape it stores', (start, irradiances) => {
  const stored = spaced(irradiances, place, start * 1000)

  expect(ForecastWindow.restore(stored.toJSON())).toEqual({ ok: true, value: stored })
})

it('fills each gap with the value another window holds for the same step', () => {
  const held = spaced([100, null], place, '2026-10-04T10:15:00Z')
  const next = spaced([null, null, null, 200], place, '2026-10-04T10:00:00Z')

  expect(next.filledFrom(held)).toEqual(spaced([null, 100, null, 200], place, '2026-10-04T10:00:00Z'))
})

it.each(FORECAST_FIELDS)('fills a %s missing alone, keeping every value it holds', (field) => {
  const gapped = parsed({ minutely_15: { ...steps, [field]: nulled(steps[field], 1) } }, place)

  expect(gapped.filledFrom(window)).toEqual(window)
  expect(window.filledFrom(gapped)).toEqual(window)
})

it('fails a stored window missing the coordinates of its place', () => {
  expect(ForecastWindow.restore(forecast)).toMatchObject({
    message : 'missing_value at .latitude (missing value) (+ 1 other issue)',
    ok      : false
  })
})

function nulled(values: number[], index: number): (number | null)[] {
  return values.map((value, at) => at === index ? null : value)
}

function without(field: keyof typeof steps): Record<string, unknown> {
  return Object.fromEntries(Object.entries(steps).filter(([key]) => key !== field))
}
