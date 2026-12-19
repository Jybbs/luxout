import { DEG2RAD } from 'astronomy-engine'

const EXTINCTION     = 0.21       // Circular 171's extinction coefficient of the direct rays per air mass
const RADIUS         = 753.66156  // Circular 171's Earth radius over the homogeneous atmosphere's height
const SKYLIGHT       = 0.0289     // Circular 171's coefficient of the empirical skylight term
const SKY_EXTINCTION = 0.042      // Circular 171's extinction coefficient of the skylight term per air mass
const SUNLIGHT       = 133775     // Circular 171's sun illuminance at the top of the atmosphere, in lux
/**
 * The sun's geometric altitudes in degrees at sunset, where the sun's upper
 * edge meets the horizon, and at the end of civil, nautical, and astronomical
 * twilight.
 */
export const TWILIGHT = { astronomical: -18, civil: -6, nautical: -12, sunset: -5 / 6 } as const
const UNREFRACTED     = -5 / 6  // Circular 171's altitude in degrees below which no refraction is added
/**
 * The altitudes in degrees between which the curve bridges the circular's step,
 * from the lower limit of civil twilight to the refraction cutoff.
 */
export const BRIDGE_SPAN = [TWILIGHT.civil, UNREFRACTED] as const
/**
 * The median natural logarithm of the curve over the clear-minute illuminance of
 * the photometer at Golden, Colorado, over 2023 to 2025, in each 1° band of
 * geometric altitude from -6° to 5°, listed from the band centered at -5.5°.
 */
export const TWILIGHT_BIAS = [
  -0.080, -0.235, -0.347, -0.310, -0.070, 0.120, 0.029, -0.063, -0.158, -0.259, -0.387
] as const
/**
 * The altitudes in degrees between which `TWILIGHT_BIAS` corrects the curve,
 * from the lower limit of civil twilight to the top of the highest band the
 * photometer measured.
 */
export const CORRECTION_SPAN = [TWILIGHT.civil, 5] as const
const FIRST_CENTER           = CORRECTION_SPAN[0] + 0.5  // Degrees

/**
 * Evaluates the sun illuminance model of U.S. Naval Observatory Circular 171
 * under its sky condition 1, an average clear sky, bridging the step its
 * refraction makes at -5/6 degrees. The model gives the light of the sun and
 * the sky together on a horizontal surface at sea level.
 */
export class ClearSky {
  readonly #high = this.#circular(BRIDGE_SPAN[1])
  readonly #low  = this.#circular(BRIDGE_SPAN[0])

  /**
   * Computes the unclamped illuminance in lux for the sun at the geometric
   * `altitude` in degrees.
   *
   * From -6 degrees, the lower limit of civil twilight, up to -5/6 degrees, the
   * logarithm of the illuminance runs linearly in altitude between the
   * circular's values at those two altitudes, so the curve climbs through -5/6
   * degrees without the step the circular's refraction makes there.
   */
  illuminance(altitude: number): number {
    const [from, to] = BRIDGE_SPAN

    if (altitude <= from || altitude >= to) return this.#circular(altitude)

    return this.#low * (this.#high / this.#low) ** ((altitude - from) / (to - from))
  }

  /**
   * Computes the clear-sky illuminance in lux for the sun at the geometric
   * `altitude` in degrees, multiplying `illuminance` by e^-c from -6° to 5°,
   * where c is `TWILIGHT_BIAS` interpolated linearly in altitude between the
   * band centers and held at the end ones. Outside that span it is
   * `illuminance`.
   */
  corrected(altitude: number): number {
    const [from, to] = CORRECTION_SPAN
    const curve      = this.illuminance(altitude)

    if (altitude < from || altitude > to) return curve

    const last  = TWILIGHT_BIAS.length - 1
    const place = Math.min(Math.max(altitude - FIRST_CENTER, 0), last)
    const index = Math.min(Math.floor(place), last - 1)
    const bias  = TWILIGHT_BIAS[index]!
                + (TWILIGHT_BIAS[index + 1]! - TWILIGHT_BIAS[index]!) * (place - index)

    return curve * Math.exp(-bias)
  }

  /**
   * Adds the circular's refraction, its modification of Bennett's formula, to
   * the sun's geometric `altitude` in degrees. Below -5/6 degrees it adds none,
   * so the result steps by about 0.61 degrees there.
   */
  refracted(altitude: number): number {
    return altitude < UNREFRACTED
         ? altitude
         : altitude + 1 / Math.tan((altitude + 8.6 / (altitude + 4.42)) * DEG2RAD) / 60
  }

  /**
   * Computes the circular's illuminance in lux for the sun at the geometric
   * `altitude` in degrees, attenuated through the air mass at the refracted
   * altitude.
   */
  #circular(altitude: number): number {
    const apparent = this.refracted(altitude) * DEG2RAD
    const sine     = Math.sin(apparent)
    const mass     = Math.sqrt((RADIUS + 1) ** 2 - (RADIUS * Math.cos(apparent)) ** 2) - RADIUS * sine
    const direct   = Math.exp(-EXTINCTION * mass) * sine
    const sky      = SKYLIGHT * Math.exp(-SKY_EXTINCTION * mass) * (1 + (apparent + Math.PI / 2) * sine)

    return SUNLIGHT * (direct + sky)
  }
}
