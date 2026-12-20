import { join } from 'node:path'

import type { Place }           from '../../src/config/place.ts'
import { FORECAST_FIELDS }      from '../../src/weather/window.ts'
import { cached }     from './cache.ts'

/**
 * The 15-minute steps of a past forecast in Unix seconds, beside the irradiance
 * each step forecasts in watts per square meter and its dew point in degrees
 * Celsius.
 */
export type Steps = Record<(typeof FORECAST_FIELDS)[number] | 'time', number[]>

export type Fetch = (url: string) => Promise<Response>

/**
 * The forecast model every past forecast comes from, which Open-Meteo's
 * Historical Forecast API archives as HRRR over the contiguous United States.
 */
export const MODEL = {
  api  : 'https://historical-forecast-api.open-meteo.com/v1/forecast',
  id   : 'ncep_hrrr_conus',
  name : 'NOAA HRRR'
} as const

const DAY = 86_400_000

/**
 * Reads the past forecasts of one model for a place, from the cache or from
 * Open-Meteo's Historical Forecast API.
 */
export async function archived(
  place   : Pick<Place, 'latitude' | 'longitude'>,
  from    : string,
  to      : string,
  cache   : string,
  fetcher : Fetch = fetch
): Promise<Steps> {
  const start = new Date(Date.parse(from) - DAY).toISOString().slice(0, 10)
  const end   = new Date(Date.parse(to) + 2 * DAY).toISOString().slice(0, 10)
  const file  = join(cache, `${MODEL.id}-${place.latitude}-${place.longitude}-${start}-${end}-perez.json`)
  return cached(file, async () => {
    const query    = new URLSearchParams({
      end_date    : end,
      latitude    : String(place.latitude),
      longitude   : String(place.longitude),
      minutely_15 : FORECAST_FIELDS.join(','),
      models      : MODEL.id,
      start_date  : start,
      timeformat  : 'unixtime'
    })
    const response = await fetcher(`${MODEL.api}?${query.toString()}`)

    if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}: ${await response.text()}`)

    return (await response.json() as { minutely_15: Steps }).minutely_15
  })
}
