import type { Place }     from '../../../src/config/place.js'
import { ForecastWindow } from '../../../src/weather/window.js'

/**
 * Parses `body` for `place`, throwing a `ValitaError` that names the issues
 * where the body fails.
 */
export function parsed(body: unknown, place: Place): ForecastWindow {
  const result = ForecastWindow.parse(body, place)

  return result.ok ? result.value : result.throw()
}

/**
 * Parses a window for `place` holding one step per irradiance, with a diffuse
 * share, a direct normal irradiance, and a dew point to match, the first at
 * `start`, a date string or milliseconds since the Unix epoch, and each 900
 * seconds after the one before.
 */
export function spaced(
  irradiances : readonly (number | null)[],
  place       : Place,
  start       : number | string
): ForecastWindow {
  const time = irradiances.map((_, index) => new Date(start).getTime() / 1000 + index * 900)

  return parsed({
    minutely_15: {
      dew_point_2m                     : irradiances.map(() => 5),
      diffuse_radiation_instant        : irradiances.map((value) => value === null ? null : value * 0.3),
      direct_normal_irradiance_instant : irradiances.map((value) => value === null ? null : value * 1.2),
      shortwave_radiation_instant      : irradiances,
      time
    }
  }, place)
}
