import { DEG2RAD } from 'astronomy-engine'

import type { ForecastWindow } from '../weather/window.js'
import type { ClearSky }       from './clear-sky.js'
import { perezEfficacy }       from './perez.js'
import type { Sun }            from './sun.js'

/**
 * The cloud factor at an instant between two steps, beside those two steps.
 */
export interface Interpolation {
  factor : number
  steps  : readonly [StepFactor, StepFactor]
}

/**
 * The cloud factor a step of the forecast takes, beside the step's time in
 * milliseconds since the Unix epoch.
 */
interface StepFactor {
  factor : number
  time   : number
}

/**
 * A step holding both inputs to the Perez reading.
 */
interface PerezStep {
  efficacy   : number
  irradiance : number
  time       : number
}

type Tuning = typeof CLOUD_TUNING

export const CLOUD_TUNING = {
  ahead   : 14_400_000,  // Four hours in milliseconds, the span after a step below the floor
  behind  : 43_200_000,  // Twelve hours in milliseconds, the span before it
  floor   : 5,           // The refracted altitude in degrees below which the ratio carries no signal
  nearest : 4            // The count of daylight steps whose mean factor a step below the floor takes
}
const HAURWITZ_ATTENUATION = 0.057  // The attenuation coefficient of equation 18 in SAND2012-2389
const HAURWITZ_PEAK        = 1098   // The irradiance that equation scales by cos z, in watts per square meter

/**
 * Derives the cloud factor at each step of a forecast window, as the ratio of
 * the forecast irradiance to the clear-sky irradiance of the Haurwitz model,
 * clamped between 0 and 1. The model takes the constants of equation 18 in
 * Sandia report SAND2012-2389 and runs at the refracted altitude `ClearSky`
 * applies.
 *
 * A step whose refracted altitude sits below the floor, or whose irradiance is
 * 0 or less, since the sky never gives no sunlight at or above the floor, takes
 * the mean factor of the daylight steps closest to it, as many as the tuning's
 * `nearest`, from `behind` before it to `ahead` after it, and 1 where none lies
 * in that span. Each daylight step comes from this window, or from `earlier` where it
 * precedes this window's first step and `earlier`'s window holds the same
 * place.
 */
export class CloudFactor {
  readonly #daylight : readonly StepFactor[]
  readonly #perez    : readonly (PerezStep | undefined)[]
  readonly #steps    : readonly (StepFactor | undefined)[]
  readonly #tuning   : Tuning
  readonly #window   : ForecastWindow

  constructor(
    sky      : ClearSky,
    sun      : Sun,
    window   : ForecastWindow,
    earlier? : CloudFactor,
    tuning   : Tuning = CLOUD_TUNING
  ) {
    const first     = window.times[0] ?? Infinity
    const carried   = earlier !== undefined && earlier.#window.place.equals(window.place)
                    ? earlier.#daylight
                    : []
    const altitudes = window.times.map((time) => sun.altitude(new Date(time)))
    const daylight  = window.times.map((time, index) => {
      const altitude   = sky.refracted(altitudes[index]!)
      const irradiance = window.irradiances[index]

      if (typeof irradiance !== 'number' || altitude < tuning.floor || irradiance <= 0) return undefined

      const share = irradiance / haurwitz(altitude)

      return { factor: Math.min(Math.max(share, 0), 1), time }
    })

    this.#perez = window.times.map((time, index) => {
      const irradiance = window.irradiances[index]

      if (typeof irradiance !== 'number') return undefined

      const efficacy = perezEfficacy({
        altitude : altitudes[index]!,
        dewPoint : window.dewPoints[index] ?? null,
        diffuse  : window.diffuses[index] ?? null,
        direct   : window.directs[index] ?? null,
        time
      })

      return efficacy === undefined ? undefined : { efficacy, irradiance, time }
    })
    this.#tuning   = tuning
    this.#window   = window
    this.#daylight = [
      ...carried.filter(({ time }) => time < first && time >= first - tuning.behind),
      ...daylight.filter((step) => step !== undefined)
    ]
    this.#steps = window.times.map((time, index) => {
      if (window.irradiances[index] === null) return undefined

      return daylight[index] ?? { factor: meanFactor(this.nearest(time)), time }
    })
  }

  /** The factors the window supplies, each at its original step time. */
  get steps(): readonly StepFactor[] {
    return this.#steps.filter((step) => step !== undefined)
  }

  /**
   * Interpolates the cloud factor linearly between the two steps on either side
   * of `instant`.
   *
   * Returns:
   *   The interpolation, or `undefined` where the window does not cover
   *   `instant`.
   */
  at(instant: Date): Interpolation | undefined {
    const [before, after] = this.#window.bracket(instant)?.map((index) => this.#steps[index]) ?? []

    if (before === undefined || after === undefined) return undefined

    const fraction = (instant.getTime() - before.time) / (after.time - before.time)

    return { factor: lerp(before.factor, after.factor, fraction), steps: [before, after] }
  }

  /**
   * Interpolates the forecast's global irradiance and the Perez efficacy
   * linearly between the two steps on either side of `instant`, and multiplies
   * them.
   *
   * Returns:
   *   The illuminance in lux, or `undefined` where the window does not cover
   *   `instant` or either step holds no efficacy.
   */
  perez(instant: Date): number | undefined {
    const bracket = this.#window.bracket(instant, (index) => this.#perez[index] !== undefined)

    if (bracket === undefined) return undefined

    const before     = this.#perez[bracket[0]]!
    const after      = this.#perez[bracket[1]]!
    const fraction   = (instant.getTime() - before.time) / (after.time - before.time)
    const irradiance = lerp(before.irradiance, after.irradiance, fraction)

    return irradiance * lerp(before.efficacy, after.efficacy, fraction)
  }

  /**
   * Finds the daylight steps nearest `time`, closest first, within the span the
   * tuning sets around it.
   */
  nearest(time: number): readonly StepFactor[] {
    const { ahead, behind, nearest } = this.#tuning
    const offset                     = (step: StepFactor): number => step.time - time

    return this.#daylight.filter((step) => offset(step) >= -behind && offset(step) <= ahead)
      .toSorted((one, other) => Math.abs(offset(one)) - Math.abs(offset(other)))
      .slice(0, nearest)
  }
}

const lerp = (from: number, to: number, fraction: number): number => from + (to - from) * fraction

function meanFactor(steps: readonly StepFactor[]): number {
  return steps.length === 0 ? 1 : steps.reduce((sum, step) => sum + step.factor, 0) / steps.length
}

/**
 * Computes the clear-sky irradiance of the Haurwitz model in watts per square
 * meter, for the sun at the refracted `altitude` in degrees.
 */
export function haurwitz(altitude: number): number {
  const cosine = Math.sin(altitude * DEG2RAD)

  return HAURWITZ_PEAK * cosine * Math.exp(-HAURWITZ_ATTENUATION / cosine)
}
