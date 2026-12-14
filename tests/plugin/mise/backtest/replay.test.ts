import { Characteristic } from '@homebridge/hap-nodejs'
import { expect, it }     from 'vitest'

import { RANGE, replay } from '../../../../.mise/backtest/replay.ts'
import type { Steps }  from '../../../../.mise/backtest/archive.ts'
import type { Minute } from '../../../../.mise/backtest/station.ts'
import { Place }       from '../../../../src/config/place.js'
import { ClearSky }    from '../../../../src/daylight/clear-sky.js'
import { Estimator }   from '../../../../src/daylight/estimator.js'
import { PEREZ_FLOOR } from '../../../../src/daylight/perez.js'
import { Sun }         from '../../../../src/daylight/sun.js'

const { maxValue, minValue } = new Characteristic.CurrentAmbientLightLevel().props
const START     = Date.UTC(2025, 5, 14)
const place     = new Place(39.7423, -105.1785)
const estimator = new Estimator(new ClearSky(), new Sun(place))
const flat      = (value: number): number[] => Array.from({ length: 192 }, () => value)
const steps     = (irradiance: number): Steps => ({
  dew_point_2m                     : flat(5),
  diffuse_radiation_instant        : flat(irradiance * 0.3),
  direct_normal_irradiance_instant : flat(irradiance * 1.2),
  shortwave_radiation_instant      : flat(irradiance),
  time                             : Array.from({ length: 192 }, (_, index) => START / 1000 + index * 900)
})
const minute = (hour: number, lux: number): Minute =>
  ({ cloud: 50, instant: new Date(START + (hour * 60 + 5) * 60_000), lux })

it('reads the forecast at every minute of the hour, its last quarter included', async () => {
  const late   = { cloud: 50, instant: new Date(START + (43 * 60 + 55) * 60_000), lux: 1 }
  const [pair] = await replay(estimator, place, steps(1e-9), [late])

  expect(pair?.reading).toBe(minValue)
})

it('holds the clamp to the range HomeKit’s ambient light level declares', () => {
  expect(RANGE).toEqual({ max: maxValue, min: minValue })
})

it('reads the clear sky under a forecast far above it, clamped to the top of the range', async () => {
  const [noon] = await replay(estimator, place, steps(5000), [minute(43, 90_000)])

  expect(noon).toMatchObject({ clearSky: maxValue, cloud: 50, lux: 90_000, reading: maxValue })
  expect(noon?.altitude).toBeGreaterThan(60)
  expect(noon?.estimate ?? 0).toBeGreaterThan(RANGE.max)
})

it('keeps the clear-sky illuminance and the cloud factor before its power beside each reading', async () => {
  const [pair] = await replay(estimator, place, steps(300), [minute(43, 1)])

  expect(pair?.curve).toBe(new ClearSky().illuminance(pair?.altitude ?? NaN))
  expect(pair?.clearSky).toBe(Math.min((pair?.curve ?? NaN) * (pair?.factor ?? NaN), RANGE.max))
})

it('reads the floor of the range at night and under a forecast of next to nothing by day', async () => {
  const night = await replay(estimator, place, steps(5000), [minute(33, 1)])
  const day   = await replay(estimator, place, steps(1e-9), [minute(43, 1)])

  expect([night[0]?.reading, day[0]?.reading]).toEqual([minValue, minValue])
})

it('replays each hour of the span in order whatever order the minutes come in', async () => {
  const pairs = await replay(estimator, place, steps(5000), [minute(45, 3), minute(42, 1), minute(43, 2)])

  expect(pairs.map(({ lux }) => lux)).toEqual([1, 2, 3])
})

it('derives each hour’s cloud factor from the daylight steps of the hours before it', async () => {
  const evening = Date.UTC(2025, 5, 15, 2) / 1000
  const dusk    = {
    ...steps(0),
    shortwave_radiation_instant: steps(0).time.map((time) => time < evening ? 10 : 0)
  }
  const twilight = (await replay(estimator, place, dusk, [minute(24, 1), minute(27, 1)])).at(-1)

  expect(twilight?.altitude).toBeLessThan(0)
  expect(twilight?.reading).toBeLessThan(1)
})

it('fails naming the hour whose window the forecast steps do not make', async () => {
  const bad = {
    dew_point_2m                     : [5, 5, 5],
    diffuse_radiation_instant        : [1, 1, 1],
    direct_normal_irradiance_instant : [1, 1, 1],
    shortwave_radiation_instant      : [1, 1, 1],
    time                             : [START / 1000, START / 1000 + 900, START / 1000 + 5000]
  }

  await expect(replay(estimator, place, bad, [minute(0, 1)]))
    .rejects.toThrow('The forecast at 2025-06-14T00:00:00.000Z fails validation')
})

it('reads the Perez efficacy from 5° of sun and the clear-sky efficacy below it', async () => {
  const [low, mid, high] = await replay(
    estimator, place, steps(600), [minute(35.5, 1000), minute(36.5, 1000), minute(38, 90_000)]
  )

  expect(high?.altitude).toBeGreaterThan(20)
  expect(high?.reading).not.toBe(high?.clearSky)
  expect(mid?.altitude).toBeGreaterThan(PEREZ_FLOOR)
  expect(mid?.altitude).toBeLessThan(20)
  expect(mid?.reading).not.toBe(mid?.clearSky)
  expect(low?.altitude).toBeLessThan(PEREZ_FLOOR)
  expect(low?.reading).toBe(low?.clearSky)
})

it('dates each minute by the station’s day', async () => {
  const pairs = await replay(estimator, place, steps(600), [minute(26, 90_000), minute(43, 90_000)])

  expect(pairs.map(({ day }) => day)).toEqual(['2025-06-14', '2025-06-15'])
})
