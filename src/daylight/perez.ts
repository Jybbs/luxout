import { DEG2RAD } from 'astronomy-engine'

/**
 * The sun's geometric altitude in degrees from which a reading takes the Perez
 * efficacy, below which it keeps the clear-sky efficacy.
 */
export const PEREZ_FLOOR = 5

/**
 * What one forecast step gives the efficacy, in the units Open-Meteo returns
 * them and for the sun's geometric `altitude` in degrees at the step's `time`
 * in milliseconds since the Unix epoch.
 */
interface Sky {
  altitude : number
  dewPoint : number | null  // Degrees Celsius
  diffuse  : number | null  // Watts per square meter, on a horizontal surface
  direct   : number | null  // Watts per square meter, normal to the sun's rays
  time     : number
}

const AIR_MASS_OFFSET  = 93.885  // Kasten and Young's zenith angle in degrees where the air mass diverges
const AIR_MASS_RATE    = 0.15    // Kasten and Young's coefficient of the zenith angle's power
const AIR_MASS_POWER   = -1.253  // Kasten and Young's exponent of the zenith angle
const DEW_POINT_OFFSET = 0.075   // The offset of the exponent turning the dew point into precipitable water
const DEW_POINT_RATE   = 0.07    // The slope of that exponent per degree Celsius
const ECCENTRICITY     = 0.033   // The yearly swing of the Earth's distance from the sun, as a share
const KAPPA            = 1.041   // Perez et al.'s coefficient of the cubed zenith angle in radians
const SOLAR_CONSTANT   = 1367    // Perez et al.'s extraterrestrial normal irradiance, in W/m²
const YEAR             = 365

/**
 * The lower edge of each clearness bin, with its coefficients `a`, `b`, `c`, and
 * `d` for the efficacy of global sunlight in lumens per watt.
 */
const BINS = [
  { a: 96.63,  b: -0.47, c: 11.5,  d: -9.16,  from: 1 },
  { a: 107.54, b: 0.79,  c: 1.79,  d: -1.19,  from: 1.065 },
  { a: 98.73,  b: 0.7,   c: 4.4,   d: -6.95,  from: 1.23 },
  { a: 92.72,  b: 0.56,  c: 8.36,  d: -8.31,  from: 1.5 },
  { a: 86.73,  b: 0.98,  c: 7.1,   d: -10.94, from: 1.95 },
  { a: 88.34,  b: 1.39,  c: 6.06,  d: -7.6,   from: 2.8 },
  { a: 78.63,  b: 1.47,  c: 4.93,  d: -11.37, from: 4.5 },
  { a: 99.65,  b: 1.86,  c: -4.46, d: -3.15,  from: 6.2 }
] as const

/**
 * Computes the luminous efficacy of global sunlight from Perez, Ineichen,
 * Seals, Michalsky, and Stewart's 1990 model, in lumens per watt, from the
 * sky's clearness `ε`, its brightness `Δ`, and the precipitable water `W` in
 * centimeters that the dew point gives, as `a + b·W + c·cos Z + d·ln Δ` with
 * the coefficients of the clearness bin `ε` falls in.
 *
 * Returns:
 *   The efficacy, or `undefined` where a measurement is missing, the step
 *   holds no diffuse sunlight or the sun stands at or below the horizon.
 */
export function perezEfficacy({ altitude, dewPoint, diffuse, direct, time }: Sky): number | undefined {
  if (dewPoint === null || diffuse === null || direct === null || diffuse <= 0 || altitude <= 0) {
    return undefined
  }

  const zenith     = (90 - altitude) * DEG2RAD
  const cubed      = KAPPA * zenith ** 3
  const clearness  = ((diffuse + direct) / diffuse + cubed) / (1 + cubed)
  const degrees    = AIR_MASS_OFFSET - 90 + altitude
  const mass       = 1 / (Math.cos(zenith) + AIR_MASS_RATE * degrees ** AIR_MASS_POWER)
  const brightness = diffuse * mass / extraterrestrial(time)
  const water      = Math.exp(DEW_POINT_RATE * dewPoint - DEW_POINT_OFFSET)
  const bin        = BINS.findLast(({ from }) => clearness >= from) ?? BINS[0]
  const efficacy   = bin.a + bin.b * water + bin.c * Math.cos(zenith) + bin.d * Math.log(brightness)

  return Number.isFinite(efficacy) && efficacy > 0 ? efficacy : undefined
}

/**
 * Computes the extraterrestrial normal irradiance at `time` in watts per
 * square meter, the solar constant scaled by the day of the year for the Earth's
 * distance from the sun.
 */
function extraterrestrial(time: number): number {
  const date = new Date(time)
  const day  = (time - Date.UTC(date.getUTCFullYear(), 0, 0)) / 86_400_000

  return SOLAR_CONSTANT * (1 + ECCENTRICITY * Math.cos(2 * Math.PI * day / YEAR))
}
