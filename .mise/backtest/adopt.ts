import { deviation, group, least, median } from 'd3-array'

import { CLOUD_POWERS }                        from '../../src/daylight/estimator.ts'
import { clamp, type Pair }                    from './replay.ts'
import { CLOUDS, TWILIGHT, within, type Band } from './score.ts'

/**
 * How far the median absolute logarithm of the ratio moved under a fitted
 * power, as the error under it less the error under none, beside the standard
 * error of that change across the days it covers.
 */
interface Change {
  after  : number  // The median absolute logarithm of the ratio under the fitted power
  before : number  // The same under the cloud factor as it is
  change : number
  error  : number
}

/**
 * One band of sun altitude scored on one half of the days under the power
 * fitted on the other half, with the change in each quarter of cloud cover.
 */
export interface Trial extends Change {
  band   : string
  cells  : readonly (Change & { label: string })[]
  half   : number  // 0 for the days whose count since the Unix epoch is even, 1 for the odd
  power  : number
}

/**
 * The bands of sun altitude the sensor raises the cloud factor in, from civil
 * twilight's end up to the last power's limit.
 */
export const BANDS: readonly Band[] = CLOUD_POWERS.map(({ below }, index) => {
  const from = CLOUD_POWERS[index - 1]?.below ?? TWILIGHT

  return { from, label: `${from}° to ${below}°`, to: below }
})

const DAY    = 86_400_000
const HALVES = [0, 1]
const POWERS = Array.from({ length: 81 }, (_, index) => (20 + index) / 100)

/**
 * Reports whether every band improved in both halves, each band's error falling
 * by more than twice its standard error and none of its cloud quarters' errors
 * rising by more than theirs.
 */
export function adopted(trials: readonly Trial[]): boolean {
  return trials.length === BANDS.length * HALVES.length
      && trials.every(({ cells, change, error }) => -change > 2 * error
                                                 && cells.every((cell) => !(cell.change > cell.error)))
}

/**
 * Finds the power from 0.2 to 1 in steps of 0.01 under which `pairs` read the
 * least median absolute logarithm of the ratio, or 1 where they hold none.
 */
export function fit(pairs: readonly Pair[]): number {
  return least(POWERS, (power) => median(pairs, (pair) => miss(pair, power))) ?? 1
}

/**
 * Fits each band's power on each half of the days and scores it on the other
 * half, against the cloud factor left as it is.
 */
export function trials(pairs: readonly Pair[]): Trial[] {
  return HALVES.flatMap((half) => {
    const scored = pairs.filter((pair) => parity(pair) === half)
    const fitted = pairs.filter((pair) => parity(pair) !== half)

    return BANDS.flatMap((band) => {
      const inBand = (pair: Pair): boolean => within(band, pair.altitude)
      const held   = scored.filter(inBand)

      if (held.length === 0) return []

      const power = fit(fitted.filter(inBand))
      const cells = CLOUDS.flatMap((cloud) => {
        const here = shift(held.filter((pair) => within(cloud, pair.cloud)), power)

        return Number.isNaN(here.error) ? [] : [{ ...here, label: cloud.label }]
      })

      return [{ band: band.label, cells, half, power, ...shift(held, power) }]
    })
  })
}

/**
 * Sets the trials out as a Markdown table, followed by whether the fitted
 * powers replace the current cloud factor.
 */
export function verdict(all: readonly Trial[]): string {
  return [
    '| **Sun altitude** | **Scored on** | **Power** | **Change** | **Twice its standard error** '
      + '| **Cloud quarters that rose** |',
    '|---|---|---|---|---|---|',
    ...all.map(({ band, cells, change, error, half, power }) => {
      const rose  = cells.filter((cell) => cell.change > cell.error).map(({ label }) => label)
      const items = [
        band,
        half === 0 ? 'Even days' : 'Odd days',
        power.toFixed(2),
        change.toFixed(3),
        (2 * error).toFixed(3),
        rose.length === 0 ? 'None' : rose.join(', ')
      ]

      return `| ${items.join(' | ')} |`
    }),
    '',
    '| **Sun altitude** | **Scored on** | **Total cloud cover** | **Current error** | **Fitted error** |',
    '|---|---|---|---|---|',
    ...all.flatMap(({ band, cells, half }) => cells.map(({ after, before, label }) =>
      `| ${[
        band, half === 0 ? 'Even days' : 'Odd days', label, before.toFixed(3), after.toFixed(3)
      ].join(' | ')} |`)),
    '',
    `Fitted powers replace the current cloud factor: ${adopted(all) ? 'yes' : 'no'}`
  ].join('\n')
}

function parity({ day }: Pair): number {
  return (Date.parse(day) / DAY) % 2
}

function miss(pair: Pair, power: number): number {
  return Math.abs(Math.log(clamp(pair.curve * pair.factor ** power) / pair.lux))
}

function shift(pairs: readonly Pair[], power: number): Change {
  const error = (held: readonly Pair[], at: number): number => median(held, (pair) => miss(pair, at)) ?? NaN
  const move  = (held: readonly Pair[]): number => error(held, power) - error(held, 1)
  const daily = Array.from(group(pairs, ({ day }) => day).values(), move)

  return {
    after  : error(pairs, power),
    before : error(pairs, 1),
    change : move(pairs),
    error  : (deviation(daily) ?? NaN) / Math.sqrt(daily.length)
  }
}
