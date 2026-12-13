import { deviation, median } from 'd3-array'

import type { Pair } from './replay.ts'

/**
 * A stretch of one measure, from `from` up to but not including `to`.
 */
export interface Band {
  from  : number
  label : string
  to    : number
}

/**
 * The scores of the minutes one band holds.
 */
interface Score {
  bias    : number  // The median of the reading over the measured lux
  error   : number  // The median of the absolute natural logarithm of that ratio
  label   : string
  minutes : number
}

/**
 * The scores of the two readings in one band, beside the standard error of the
 * clear-sky reading's error across the days the band holds.
 */
interface Comparison {
  clearSky      : number  // The clear-sky efficacy's median absolute log ratio
  days          : number
  from          : number
  label         : string
  minutes       : number
  perez         : number  // The Perez efficacy's median absolute log ratio
  standardError : number  // Of the clear-sky error's median over each day with at least `MIN_DAY` minutes
}

const MIN_DAY = 10  // The minutes a day holds in a band before its median counts

/**
 * The sun's geometric altitude in degrees at civil twilight's end, below which
 * the photometer's one-lux steps hold no signal against the reading.
 */
export const TWILIGHT = -6

/**
 * The bands of sun altitude, from civil twilight's end.
 */
export const ALTITUDES: readonly Band[] = [
  { from: TWILIGHT, label: '-6° to 5°', to: 5 },
  { from: 5, label: '5° to 15°', to: 15 },
  { from: 15, label: '15° to 30°', to: 30 },
  { from: 30, label: '30° to 60°', to: 60 },
  { from: 60, label: 'Above 60°', to: Infinity }
]

export const CLOUDS: readonly Band[] = [
  { from: 0, label: '0% to 25%', to: 25 },
  { from: 25, label: '25% to 50%', to: 50 },
  { from: 50, label: '50% to 75%', to: 75 },
  { from: 75, label: '75% to 100%', to: Infinity }
]

/**
 * Reports whether `value` lies in `band`, holding its lower edge and leaving
 * its upper edge to the next band, and holding no missing value.
 */
export function within({ from, to }: Band, value: number | undefined): boolean {
  return value !== undefined && value >= from && value < to
}

/**
 * Scores `pairs` in each band of `bands` by the `measure` it reads off a pair,
 * against the estimate `read` takes from it (the clamped reading by default),
 * leaving out a band no pair falls in.
 */
export function score(
  pairs   : readonly Pair[],
  bands   : readonly Band[],
  measure : (pair: Pair) => number | undefined,
  read    : (pair: Pair) => number = ({ reading }) => reading
): Score[] {
  return bands.flatMap((band) => {
    const held = pairs.filter((pair) => within(band, measure(pair)))

    if (held.length === 0) return []

    return [{
      bias    : median(held, (pair) => read(pair) / pair.lux) ?? NaN,
      error   : median(held, (pair) => Math.abs(Math.log(read(pair) / pair.lux))) ?? NaN,
      label   : band.label,
      minutes : held.length
    }]
  })
}

/**
 * Compares the clear-sky and the Perez reading in each band of `bands`, leaving
 * out a band no pair falls in.
 */
export function compare(
  pairs   : readonly Pair[],
  bands   : readonly Band[],
  measure : (pair: Pair) => number | undefined
): Comparison[] {
  const error = (read: (pair: Pair) => number) =>
    (pair: Pair): number => Math.abs(Math.log(read(pair) / pair.lux))
  const clear = error(({ clearSky }) => clearSky)

  return bands.flatMap((band) => {
    const held = pairs.filter((pair) => within(band, measure(pair)))

    if (held.length === 0) return []

    const days = [...Map.groupBy(held, ({ day }) => day).values()].filter(({ length }) => length >= MIN_DAY)

    return [{
      clearSky      : median(held, clear) ?? NaN,
      days          : days.length,
      from          : band.from,
      label         : band.label,
      minutes       : held.length,
      perez         : median(held, error(({ reading }) => reading)) ?? NaN,
      standardError : (deviation(days, (day) => median(day, clear)) ?? NaN) / Math.sqrt(days.length)
    }]
  })
}

/**
 * Tells whether the Perez reading meets the sensor's bar: its error falls in
 * each band of cloud cover from 50% up, and in no band of either measure does
 * it rise by more than the band's standard error.
 */
export function holds(altitudes: readonly Comparison[], clouds: readonly Comparison[]): boolean {
  return clouds.filter(({ from }) => from >= 50).every(({ clearSky, perez }) => perez < clearSky)
      && [...altitudes, ...clouds].every(
        ({ clearSky, perez, standardError }) => perez - clearSky <= standardError
      )
}

/**
 * Sets the comparisons out as a Markdown table under `heading`.
 */
export function comparison(heading: string, comparisons: readonly Comparison[]): string {
  return [
    `| **${heading}** | **Days** | **Clear-sky error** | **Perez error** | **Change** | **Standard error** |`,
    '|---|---|---|---|---|---|',
    ...comparisons.map(({ clearSky, days, label, perez, standardError }) => {
      const cells = [
        label,
        days,
        clearSky.toFixed(2),
        perez.toFixed(2),
        (perez - clearSky).toFixed(4),
        standardError.toFixed(4)
      ]

      return `| ${cells.join(' | ')} |`
    })
  ].join('\n')
}

/**
 * Sets the scores out as a Markdown table under `heading`, giving the error
 * both as the logarithm and as the factor it multiplies or divides by.
 */
export function table(heading: string, scores: readonly Score[]): string {
  return [
    `| **${heading}** | **Minutes** | **Bias** | **Error** | **Off by a factor of** |`,
    '|---|---|---|---|---|',
    ...scores.map(({ bias, error, label, minutes }) => {
      const cells = [
        label,
        minutes.toLocaleString('en-US'),
        bias.toFixed(2),
        error.toFixed(2),
        Math.exp(error).toFixed(2)
      ]

      return `| ${cells.join(' | ')} |`
    })
  ].join('\n')
}
