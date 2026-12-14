import { Place }            from '../../src/config/place.ts'
import type { CloudFactor } from '../../src/daylight/cloud-factor.ts'
import type { Estimator }   from '../../src/daylight/estimator.ts'
import { REQUEST_TUNING }   from '../../src/weather/client.ts'
import { ForecastWindow }   from '../../src/weather/window.ts'
import type { Steps }       from './archive.ts'
import { MST, type Minute } from './station.ts'

/**
 * One minute's reading beside the photometer's lux for it.
 */
export interface Pair {
  altitude  : number
  clearSky  : number                // The clear-sky efficacy's reading, clamped
  cloud     : number | undefined
  curve     : number                // The clear-sky illuminance at the sun's altitude, corrected from -6° to 5°, in lux
  day       : string                // The station's day, as `YYYY-MM-DD`
  estimate  : number
  factor    : number                // The interpolated cloud factor, before its power
  lux       : number
  reading   : number                // The Perez efficacy's reading from 20° of sun, clamped
}

const HOUR = 3_600_000
const STEP = 900_000

/**
 * The steps a live fetch requests, from `past_minutely_15` before the current
 * step to `forecast_minutely_15` steps after it.
 */
const REACH = { ahead: REQUEST_TUNING.forecast, behind: REQUEST_TUNING.past }

/**
 * The range `CurrentAmbientLightLevel` accepts, held here because HAP's package
 * asserts a cipher at load that Bun's crypto lacks; a test reads it from HAP.
 */
export const RANGE = { max: 100_000, min: 0.0001 }

export const clamp = (lux: number): number => Math.min(Math.max(lux, RANGE.min), RANGE.max)

/**
 * Replays the estimator over a span of minutes as the plugin would have read
 * each one live, fetching at the top of every hour a window of the past
 * forecast's steps and deriving each hour's cloud factor from the one before.
 */
export async function replay(
  estimator : Estimator,
  place     : Place,
  steps     : Steps,
  minutes   : readonly Minute[]
): Promise<Pair[]> {
  const hours = Map.groupBy(minutes, ({ instant }) => Math.floor(instant.getTime() / HOUR) * HOUR)
  const first = Math.min(...hours.keys())
  const last  = Math.max(...hours.keys())
  const pairs : Pair[] = []
  let factor  : CloudFactor | undefined

  for (let hour = first; hour <= last; hour += HOUR) {
    const current = Math.floor((hour - (steps.time[0] ?? 0) * 1000) / STEP)
    const from    = Math.max(current - REACH.behind, 0)
    const slice   = {
      minutely_15: Object.fromEntries(
        Object.entries(steps).map(([field, values]) => [field, values.slice(from, current + REACH.ahead)])
      )
    }
    const parsed  = ForecastWindow.parse(slice, place)

    if (!parsed.ok) {
      throw new Error(`The forecast at ${new Date(hour).toISOString()} fails validation: ${parsed.message}`)
    }

    factor = estimator.derive(parsed.value, factor)

    for (const { cloud, instant, lux } of hours.get(hour) ?? []) {
      const estimate = estimator.estimate(instant, factor)

      pairs.push({
        altitude : estimate.altitude,
        clearSky : clamp(estimate.lux),
        cloud,
        curve    : estimate.clearSky,
        day      : new Date(instant.getTime() - MST).toISOString().slice(0, 10),
        estimate : estimate.reading,
        factor   : estimate.factor,
        lux,
        reading  : clamp(estimate.reading)
      })
    }
  }

  return pairs
}
