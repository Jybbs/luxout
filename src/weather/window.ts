import * as v from '@badrap/valita'

import { Place } from '../config/place.js'

/**
 * The indices of the two steps an instant falls between.
 */
type Bracket = readonly [before: number, after: number]

type Measurements = readonly (number | null)[]
type Steps        = v.Infer<typeof forecastBody>['minutely_15']

/**
 * The `minutely_15` variables a window holds beside the step times.
 */
export const FORECAST_FIELDS = [
  'dew_point_2m',
  'diffuse_radiation_instant',
  'direct_normal_irradiance_instant',
  'shortwave_radiation_instant'
] as const
const STEP        = 900  // The seconds between two `minutely_15` steps
const storedPlace = v.object({ latitude: v.number(), longitude: v.number() })
  .map(({ latitude, longitude }) => new Place(latitude, longitude))
const finite       = v.number().assert(Number.isFinite)
const measurements = v.array(finite.nullable())
const forecastBody = v.object({
  minutely_15: v.object({
    dew_point_2m                     : measurements,
    diffuse_radiation_instant        : measurements,
    direct_normal_irradiance_instant : measurements,
    shortwave_radiation_instant      : measurements,
    time                             : v.array(finite)
  })
    .assert(
      (steps) => FORECAST_FIELDS.every((field) => steps[field].length === steps.time.length),
      'the step times and the forecast fields differ in length'
    )
    .assert(
      ({ time }) => time.every((seconds, index, [first]) => seconds - index * STEP === first),
      'the steps sit other than 900 seconds apart'
    )
})

/**
 * Holds the shortwave, diffuse, and direct normal irradiance Open-Meteo
 * forecasts at the ground for a place, beside its dew point, one value per
 * 15-minute step. A missing measurement keeps its slot as `null`.
 */
export class ForecastWindow {
  readonly dewPoints   : Measurements       // Degrees Celsius
  readonly diffuses    : Measurements       // Watts per square meter on a horizontal surface
  readonly directs     : Measurements       // Watts per square meter normal to the sun's rays
  readonly irradiances : Measurements       // Watts per square meter on a horizontal surface
  readonly place       : Place
  readonly times       : readonly number[]  // Milliseconds since the Unix epoch, one per step

  /**
   * Parses a body Open-Meteo returned for `place`, ignoring every field beside
   * `minutely_15`.
   */
  static parse(body: unknown, place: Place): v.ValitaResult<ForecastWindow> {
    const parsed = forecastBody.try(body, { mode: 'strip' })

    return parsed.ok ? v.ok(new ForecastWindow(place, parsed.value.minutely_15)) : parsed
  }

  /**
   * Parses the shape `toJSON` gives a window, taking its place from the
   * coordinates stored beside the steps.
   */
  static restore(stored: unknown): v.ValitaResult<ForecastWindow> {
    const place = storedPlace.try(stored, { mode: 'strip' })

    return place.ok ? ForecastWindow.parse(stored, place.value) : place
  }

  private constructor(place: Place, steps: Steps) {
    this.dewPoints   = steps.dew_point_2m
    this.diffuses    = steps.diffuse_radiation_instant
    this.directs     = steps.direct_normal_irradiance_instant
    this.irradiances = steps.shortwave_radiation_instant
    this.place       = place
    this.times       = steps.time.map((seconds) => seconds * 1000)
  }

  /**
   * Finds two adjacent steps with shortwave irradiance that bracket `instant`.
   * At an exact step either pair can qualify, including when a calculation
   * needs additional inputs at both steps.
   */
  bracket(instant: Date, usable?: (index: number) => boolean): Bracket | undefined {
    const time  = instant.getTime()
    const has   = (index: number) => this.irradiances[index] !== null && (!usable || usable(index))
    const index = this.times.findIndex((step, i) =>
      step <= time && time <= (this.times[i + 1] ?? -Infinity) && has(i) && has(i + 1)
    )

    return index < 0 ? undefined : [index, index + 1]
  }

  /** Whether usable pairs cover the whole interval, including its endpoints. */
  covers(instant: Date, through?: Date): boolean {
    if (!this.bracket(instant)) return false
    if (!through) return true

    return this.bracket(through) !== undefined && this.times.every((time, index) =>
      time < instant.getTime() || time > through.getTime() || this.irradiances[index] !== null
    )
  }

  /**
   * Returns this window with each missing measurement taken from `held` wherever
   * it has that measurement at the same step.
   */
  filledFrom(held: ForecastWindow): ForecastWindow {
    const indices = new Map(held.times.map((time, index) => [time, index]))
    const at      = this.times.map((time) => indices.get(time) ?? -1)
    const filled  = (values: Measurements, spares: Measurements) =>
      values.map((value, index) => value ?? spares[at[index] ?? -1] ?? null)

    return new ForecastWindow(this.place, {
      dew_point_2m                     : filled(this.dewPoints, held.dewPoints),
      diffuse_radiation_instant        : filled(this.diffuses, held.diffuses),
      direct_normal_irradiance_instant : filled(this.directs, held.directs),
      shortwave_radiation_instant      : filled(this.irradiances, held.irradiances),
      time                             : this.times.map((time) => time / 1000)
    })
  }

  /**
   * Shapes the window as the body Open-Meteo returns, its step times in Unix
   * seconds, beside the coordinates of its place.
   */
  toJSON() {
    return {
      latitude    : this.place.latitude,
      longitude   : this.place.longitude,
      minutely_15 : {
        dew_point_2m                     : this.dewPoints,
        diffuse_radiation_instant        : this.diffuses,
        direct_normal_irradiance_instant : this.directs,
        shortwave_radiation_instant      : this.irradiances,
        time                             : this.times.map((time) => time / 1000)
      }
    }
  }
}
