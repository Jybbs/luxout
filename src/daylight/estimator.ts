import type { ForecastWindow }             from '../weather/window.js'
import type { ClearSky }                   from './clear-sky.js'
import { CloudFactor, type Interpolation } from './cloud-factor.js'
import { PEREZ_FLOOR }                     from './perez.js'
import type { Sun }                        from './sun.js'

/**
 * The power that raises the cloud factor of a reading whose sun's geometric
 * altitude in degrees lies below `below` and at or above the `below` before it.
 */
export interface CloudPower {
  below : number
  power : number
}

/**
 * The power each band of sun altitude below 20° raises the cloud factor to,
 * from the lowest band up. A power of 1 leaves the factor as it is.
 */
export const CLOUD_POWERS: readonly CloudPower[] = [
  { below: 5, power: 1 },
  { below: 10, power: 1 },
  { below: PEREZ_FLOOR, power: 1 }
]

/**
 * Holds the estimate of the outdoor illuminance at an instant beside the values
 * it is built from. Where no window covers the instant, the cloud factor is 1
 * and the steps it was interpolated between are `undefined`.
 */
class Estimate {
  readonly altitude : number  // The sun's geometric altitude in degrees
  readonly clearSky : number  // The clear-sky illuminance at that altitude, corrected from -6° to 5°, in lux
  readonly factor   : number  // The interpolated cloud factor, before its power
  readonly perez    : number | undefined  // The forecast's global sunlight times the Perez efficacy, in lux
  readonly power    : number  // The power the altitude's band raises the factor to
  readonly steps    : Interpolation['steps'] | undefined

  constructor(
    altitude       : number,
    clearSky       : number,
    power          : number,
    interpolation? : Interpolation,
    perez?         : number
  ) {
    this.altitude = altitude
    this.clearSky = clearSky
    this.factor   = interpolation?.factor ?? 1
    this.perez    = perez
    this.power    = power
    this.steps    = interpolation?.steps
  }

  /**
   * Scales the clear-sky illuminance by the cloud factor raised to its power,
   * in lux and before any clamp.
   */
  get lux(): number {
    return this.clearSky * this.factor ** this.power
  }

  /**
   * Takes the Perez illuminance from `PEREZ_FLOOR` degrees of sun upward, in
   * lux and before any clamp, `undefined` below it or where the forecast gives
   * none.
   */
  get perezReading(): number | undefined {
    return this.altitude >= PEREZ_FLOOR ? this.perez : undefined
  }

  /**
   * Takes `perezReading` where it holds a value and `lux` otherwise, in lux and
   * before any clamp.
   */
  get reading(): number {
    return this.perezReading ?? this.lux
  }
}

/**
 * Estimates the outdoor illuminance from the sun's altitude and the cloud
 * factor of a forecast window.
 */
export class Estimator {
  readonly #powers : readonly CloudPower[]
  readonly #sky    : ClearSky
  readonly #sun    : Sun

  constructor(sky: ClearSky, sun: Sun, powers: readonly CloudPower[] = CLOUD_POWERS) {
    this.#powers = powers
    this.#sky    = sky
    this.#sun    = sun
  }

  /**
   * Derives the cloud factor of `window` under the sun and the clear sky the
   * estimator reads, carrying daylight steps over from `earlier` as
   * `CloudFactor` does.
   */
  derive(window: ForecastWindow, earlier?: CloudFactor): CloudFactor {
    return new CloudFactor(this.#sky, this.#sun, window, earlier)
  }

  /**
   * Estimates the illuminance at `instant` from the sun's altitude and from the
   * cloud factor that `factor` interpolates there, raised to the power of the
   * altitude's band and left as it is from 20° up.
   */
  estimate(instant: Date, factor?: CloudFactor): Estimate {
    const altitude = this.#sun.altitude(instant)
    const clearSky = this.#sky.corrected(altitude)
    const power    = this.#powers.find(({ below }) => altitude < below)?.power ?? 1

    return new Estimate(altitude, clearSky, power, factor?.at(instant), factor?.perez(instant))
  }
}
