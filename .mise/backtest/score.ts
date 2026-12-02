import { median } from 'd3-array'

import type { Pair } from './replay.ts'

/**
 * A stretch of one measure, from `from` up to but not including `to`.
 */
interface Band {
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
 * The sun's geometric altitude in degrees, from civil twilight's end, below
 * which the photometer's one-lux steps hold no signal against the reading.
 */
export const ALTITUDES: readonly Band[] = [
  { from: -6, label: '-6° to 5°', to: 5 },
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
 * Scores `pairs` in each band of `bands` by the `measure` it reads off a pair against the `read` estimate (the reading
 * clamped into HAP's range by default),
 * leaving out a band no pair falls in.
 */
export function score(
  pairs   : readonly Pair[],
  bands   : readonly Band[],
  measure : (pair: Pair) => number | undefined,
  read    : (pair: Pair) => number = ({ reading }) => reading
): Score[] {
  return bands.flatMap(({ from, label, to }) => {
    const held = pairs.filter((pair) => {
      const value = measure(pair) ?? NaN

      return value >= from && value < to
    })

    if (held.length === 0) return []

    return [{
      bias    : median(held, (pair) => read(pair) / pair.lux) ?? NaN,
      error   : median(held, (pair) => Math.abs(Math.log(read(pair) / pair.lux))) ?? NaN,
      label,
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
