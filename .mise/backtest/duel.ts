import { join } from 'node:path'

import { bisectLeft, deviation, median } from 'd3-array'

import type { Place }                      from '../../src/config/place.ts'
import type { CloudFactor }                from '../../src/daylight/cloud-factor.ts'
import type { Estimator }                  from '../../src/daylight/estimator.ts'
import { FORECAST_FIELDS, ForecastWindow } from '../../src/weather/window.ts'
import type { Fetch, Steps }               from './archive.ts'
import { cached }                          from './cache.ts'
import { clamp }                           from './replay.ts'
import { TWILIGHT, within, type Band }     from './score.ts'
import { MST, type Minute }                from './station.ts'

/**
 * One photometer minute that both models forecast at one lead, with the
 * absolute natural logarithm of each model's reading over the measured lux.
 */
export interface Matched {
  altitude : number
  cloud    : number | undefined
  day      : string             // The station's day, as `YYYY-MM-DD`
  hrrr     : number
  lead     : number             // 0 for a run at most 3 hours before the minute, 1 for 3 hours earlier
  rrfs     : number
}

/**
 * The two models' median errors in one band at one lead, beside the standard
 * error of the difference between them from a bootstrap over days.
 */
interface Gap {
  days          : number
  hrrr          : number
  label         : string
  minutes       : number
  rrfs          : number
  standardError : number  // Of the RRFS error less the HRRR error, over resamples of the band's days
}

/**
 * The API that serves the runs of each model at a place, beside the first and
 * last day it serves them for RRFS, in the station's time.
 */
export const SINGLE = {
  api  : 'https://single-runs-api.open-meteo.com/v1/forecast',
  from : '2026-09-27',
  to   : '2026-12-10'
} as const

const DRAWS  = 1000
const HOUR   = 3_600_000
const LEAD   = 6 * HOUR
const MODELS = { hrrr: 'ncep_hrrr_conus', rrfs: 'ncep_rrfs_conus_15min' } as const
const NEXT   = 12  // The step 3 hours after a run, which the next run opens on
const RUN    = 3 * HOUR
const SEED   = 216
const STEP   = 900_000
const STEPS  = 25  // The 15-minute steps from a run's time through 6 hours after it

type Model = keyof typeof MODELS

/**
 * Replays the estimator over the station's minutes once under each model, as
 * each run of the Single Runs API served it, deriving the cloud factor of each
 * run from the run 3 hours before it as a fetch would. A run whose first step
 * RRFS leaves empty takes the step the run 3 hours earlier forecast for that
 * time, and an empty dew point takes the other model's. It keeps each minute
 * with the sun at civil twilight or higher, once for each lead at which both
 * models hold a whole run.
 */
export async function matched(
  estimator : Estimator,
  place     : Place,
  minutes   : readonly Minute[],
  cache     : string,
  fetcher   : Fetch
): Promise<Matched[]> {
  const times = minutes.map(({ instant }) => instant.getTime())
  const first = Math.floor(((times[0] ?? Infinity) - LEAD) / RUN) * RUN + RUN
  const last  = Math.floor((times.at(-1) ?? -Infinity) / RUN) * RUN
  const count = Math.max((last - first) / RUN + 1, 0)
  const runs  = Array.from({ length: count }, (_, index) => first + index * RUN)
    .filter((run) => Array.from({ length: STEPS }, (_, step) => run + step * STEP)
      .some((time) => estimator.estimate(new Date(time)).altitude >= TWILIGHT))
  const served = {
    hrrr : await serve('hrrr', runs, place, cache, fetcher),
    rrfs : await serve('rrfs', runs, place, cache, fetcher)
  }
  const read = (model: Model, other: Model) => replay(
    estimator,
    place,
    times,
    runs.map((run) => [run, whole(filled(served[model].get(run), served[other].get(run)))] as const)
  )
  const readings = { hrrr: read('hrrr', 'rrfs'), rrfs: read('rrfs', 'hrrr') }

  return minutes.flatMap(({ cloud, instant, lux }) => {
    const altitude = estimator.estimate(instant).altitude
    const time     = instant.getTime()
    const near     = Math.floor(time / RUN) * RUN

    if (altitude < TWILIGHT) return []

    return [0, 1].flatMap((lead) => {
      const hrrr = readings.hrrr.get(near - lead * RUN)?.get(time)
      const rrfs = readings.rrfs.get(near - lead * RUN)?.get(time)

      return hrrr === undefined || rrfs === undefined ? [] : [{
        altitude,
        cloud,
        day  : new Date(time - MST).toISOString().slice(0, 10),
        hrrr : miss(hrrr, lux),
        lead,
        rrfs : miss(rrfs, lux)
      }]
    })
  })
}

/**
 * Scores the two models in each band of `bands` at `lead`, by the `measure` it
 * reads off a minute, leaving out a band no minute falls in.
 */
export function against(
  rows    : readonly Matched[],
  bands   : readonly Band[],
  measure : (row: Matched) => number | undefined,
  lead    : number
): Gap[] {
  return bands.flatMap((band) => {
    const held = rows.filter((row) => row.lead === lead && within(band, measure(row)))

    if (held.length === 0) return []

    const days  = [...Map.groupBy(held, ({ day }) => day).values()]
    const draw  = random(SEED)
    const moves = Array.from({ length: DRAWS }, () => {
      const chosen = Array.from(days, () => days[Math.floor(draw() * days.length)] ?? []).flat()

      return error(chosen, 'rrfs') - error(chosen, 'hrrr')
    })

    return [{
      days          : days.length,
      hrrr          : error(held, 'hrrr'),
      label         : band.label,
      minutes       : held.length,
      rrfs          : error(held, 'rrfs'),
      standardError : deviation(moves) ?? NaN
    }]
  })
}

/**
 * Sets the gaps out as a Markdown table under `heading`.
 */
export function gaps(heading: string, scores: readonly Gap[]): string {
  return [
    `| **${heading}** | **Days** | **Minutes** | **HRRR error** | **RRFS error** | **Change** `
      + '| **Standard error** |',
    '|---|---|---|---|---|---|---|',
    ...scores.map(({ days, hrrr, label, minutes, rrfs, standardError }) => {
      const cells = [
        label,
        days,
        minutes.toLocaleString('en-US'),
        hrrr.toFixed(4),
        rrfs.toFixed(4),
        (rrfs - hrrr).toFixed(4),
        standardError.toFixed(4)
      ]

      return `| ${cells.join(' | ')} |`
    })
  ].join('\n')
}

const error = (rows: readonly Matched[], model: Model): number => median(rows, (row) => row[model]) ?? NaN

/** Keeps `steps` where it holds every step with a number in each field. */
const whole = (steps: Steps | undefined): Steps | undefined =>
  steps?.time.length === STEPS
  && FORECAST_FIELDS.every((field) => steps[field].every((x) => typeof x === 'number'))
    ? steps
    : undefined

/** Fills each empty dew point of `steps` from `other` at the same step. */
const filled = (steps: Steps | undefined, other: Steps | undefined): Steps | undefined =>
  steps && other?.time.join() === steps.time.join()
    ? { ...steps, dew_point_2m: steps.dew_point_2m.map((x, index) => x ?? other.dew_point_2m[index]!) }
    : steps

const iso = (time: number): string => new Date(time).toISOString().slice(0, 13)

const miss = (reading: number, lux: number): number => Math.abs(Math.log(reading / lux))

/** A generator of numbers from 0 up to 1 that `seed` fixes, so a report repeats. */
function random(seed: number): () => number {
  let state = seed

  return () => {
    state = (state + 0x6D2B79F5) | 0

    const mixed  = Math.imul(state ^ (state >>> 15), state | 1)
    const spread = mixed ^ (mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61))

    return ((spread ^ (spread >>> 14)) >>> 0) / 4_294_967_296
  }
}

/**
 * Derives the cloud factor of each run from the one 3 hours before it, then
 * reads each minute within 6 hours after the run, clamped into the range
 * HomeKit accepts.
 */
function replay(
  estimator : Estimator,
  place     : Place,
  times     : readonly number[],
  windows   : readonly (readonly [number, Steps | undefined])[]
): Map<number, Map<number, number>> {
  const readings = new Map<number, Map<number, number>>()
  let earlier    : CloudFactor | undefined
  let previous   = -Infinity

  for (const [run, steps] of windows) {
    if (steps === undefined) continue

    const parsed = ForecastWindow.parse({ minutely_15: steps }, place)

    if (!parsed.ok) {
      throw new Error(`The run at ${new Date(run).toISOString()} fails validation: ${parsed.message}`)
    }

    const factor = estimator.derive(parsed.value, previous === run - RUN ? earlier : undefined)
    const held   = new Map<number, number>()

    for (let at = bisectLeft(times, run); (times[at] ?? Infinity) < run + LEAD; at += 1) {
      const time = times[at] ?? NaN

      held.set(time, clamp(estimator.estimate(new Date(time), factor).reading))
    }

    earlier  = factor
    previous = run
    readings.set(run, held)
  }

  return readings
}

/**
 * Reads each run of `model` and each run 3 hours before one, one request at a
 * time, from the cache or the Single Runs API, with a run's empty first step
 * taken from the step the run before it forecast for that time.
 */
async function serve(
  model   : Model,
  runs    : readonly number[],
  place   : Place,
  cache   : string,
  fetcher : Fetch
): Promise<Map<number, Steps | undefined>> {
  const all = new Map<number, Steps | undefined>()

  for (const run of new Set(runs.flatMap((run) => [run - RUN, run]))) {
    all.set(run, await single(model, run, place, cache, fetcher))
  }

  return new Map(runs.map((run) => [run, stitch(all.get(run), all.get(run - RUN))]))
}

/**
 * Reads one run of one model at the place, or `undefined` where the API keeps
 * no such run.
 */
async function single(
  model   : Model,
  run     : number,
  place   : Place,
  cache   : string,
  fetcher : Fetch
): Promise<Steps | undefined> {
  const kept = await cached<{ minutely_15: Steps } | { missing: string }>(
    join(cache, `single-${MODELS[model]}-${iso(run)}.json`),
    async () => {
      const query = new URLSearchParams({
        forecast_minutely_15 : String(STEPS),
        latitude             : String(place.latitude),
        longitude            : String(place.longitude),
        minutely_15          : FORECAST_FIELDS.join(','),
        models               : MODELS[model],
        run                  : `${iso(run)}:00`,
        timeformat           : 'unixtime'
      })
      const response = await fetcher(`${SINGLE.api}?${query.toString()}`)
      const text     = await response.text()

      if (response.status === 400 && text.includes('not available')) return { missing: text }
      if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}: ${text}`)

      return JSON.parse(text)
    }
  )

  if ('missing' in kept) return undefined

  if (kept.minutely_15.time[0] !== run / 1000) {
    throw new Error(`The first step of ${MODELS[model]}'s run at ${iso(run)} is not the run's time`)
  }

  return kept.minutely_15
}

function stitch(steps: Steps | undefined, earlier: Steps | undefined): Steps | undefined {
  if (steps === undefined || earlier === undefined || earlier.time[NEXT] !== steps.time[0]) return steps

  return Object.fromEntries(Object.entries(steps).map(([field, series]) => [
    field,
    series.map((x, index) => index === 0 ? x ?? earlier[field as keyof Steps][NEXT]! : x)
  ])) as Steps
}
