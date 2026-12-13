import { median } from 'd3-array'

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
 * The sun's geometric altitude in degrees at civil twilight's end, below which
 * the photometer's one-lux steps hold no signal against the reading.
 */
export const TWILIGHT = -6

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
export function holds({ from, to }: Band, value: number | undefined): boolean {
  return (value ?? NaN) >= from && (value ?? NaN) < to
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
    const held = pairs.filter((pair) => holds(band, measure(pair)))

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
