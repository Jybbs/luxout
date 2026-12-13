import * as v from '@badrap/valita'

import type { Place }                       from '../config/place.js'
import { FetchFailure }                     from './failure.js'
import { FORECAST_FIELDS, ForecastWindow } from './window.js'

type Tuning = typeof REQUEST_TUNING

const ENDPOINT              = 'https://api.open-meteo.com/v1/forecast'
const OFF_GRID              = 'No data is available for this location'  // What a request for RRFS answers off its grid
const RRFS                  = 'ncep_rrfs_conus_15min'
export const REQUEST_TUNING = {
  forecast : 24,     // The 15-minute steps a request covers from the current one on
  past     : 4,      // The 15-minute steps a request covers before the current one
  timeout  : 10_000  // The milliseconds a request runs before it times out
}
const errorBody = v.object({ reason: v.string() })

/**
 * Sends requests to one of Open-Meteo's APIs with no API key, each bounded by a
 * timeout, returning every failure as a `FetchFailure` rather than throwing it.
 */
export abstract class OpenMeteoClient {
  readonly #endpoint : string
  readonly #fetch    : typeof fetch
  readonly #timeout  : number

  constructor(endpoint: string, fetch: typeof globalThis.fetch, timeout: number) {
    this.#endpoint = endpoint
    this.#fetch    = fetch
    this.#timeout  = timeout
  }

  /**
   * Requests the endpoint with `query` within the timeout, resolving to what
   * `parse` reads off the body or to the failure that kept it from arriving.
   */
  protected async request<T>(
    parse  : (body: unknown) => v.ValitaResult<T>,
    query  : Record<string, string>,
    signal : AbortSignal = new AbortController().signal
  ): Promise<FetchFailure | T> {
    try {
      const response = await this.#fetch(`${this.#endpoint}?${new URLSearchParams(query).toString()}`, {
        signal: AbortSignal.any([AbortSignal.timeout(this.#timeout), signal])
      })

      if (!response.ok) {
        const error  = errorBody.try(await response.json().catch(() => undefined), { mode: 'strip' })
        const status = `status ${response.status}`

        return error.ok
          ? new FetchFailure('status', `${status}, ${error.value.reason}`, error.value.reason)
          : new FetchFailure('status', status)
      }

      const parsed = parse(await response.json())

      return parsed.ok ? parsed.value : new FetchFailure('body', parsed.message)
    } catch (error) {
      return FetchFailure.from(error)
    }
  }
}

/**
 * Requests Open-Meteo's forecast of the irradiance at the ground and the dew
 * point, one value of each per 15-minute step.
 *
 * A place's first request names the RRFS 15-minute model. Open-Meteo refuses
 * that request off the model's grid over the contiguous United States, so the
 * client then asks for Best Match, and it remembers the place's answer, sending
 * each later fetch for the place as one request.
 */
export class ForecastClient extends OpenMeteoClient {
  readonly #offGrid = new Set<string>()
  readonly #tuning  : Tuning

  constructor(fetch: typeof globalThis.fetch = globalThis.fetch, tuning: Tuning = REQUEST_TUNING) {
    super(ENDPOINT, fetch, tuning.timeout)
    this.#tuning = tuning
  }

  /**
   * Fetches the window for `place` within the tuning's timeout, resolving to
   * the failure that kept it from arriving, or to `undefined` once `signal`
   * aborts.
   */
  async fetch(
    place  : Place,
    signal : AbortSignal = new AbortController().signal
  ): Promise<FetchFailure | ForecastWindow | undefined> {
    const key   = `${place.latitude},${place.longitude}`
    let outcome = await this.#send(place, !this.#offGrid.has(key), signal)

    if (outcome instanceof FetchFailure && outcome.reason === OFF_GRID) {
      this.#offGrid.add(key)
      outcome = await this.#send(place, false, signal)
    }

    return signal.aborted ? undefined : outcome
  }

  #send(place: Place, rrfs: boolean, signal: AbortSignal): Promise<FetchFailure | ForecastWindow> {
    const query = {
      forecast_minutely_15 : String(this.#tuning.forecast),
      latitude             : String(place.latitude),
      longitude            : String(place.longitude),
      minutely_15          : FORECAST_FIELDS.join(','),
      ...rrfs ? { models: RRFS } : {},
      past_minutely_15     : String(this.#tuning.past),
      timeformat           : 'unixtime'
    }

    return this.request((body) => ForecastWindow.parse(body, place), query, signal)
  }
}
