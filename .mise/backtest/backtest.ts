import { parseArgs } from 'node:util'

import { Place }                           from '../../src/config/place.ts'
import { ClearSky }                        from '../../src/daylight/clear-sky.ts'
import { Estimator }                       from '../../src/daylight/estimator.ts'
import { Sun }                             from '../../src/daylight/sun.ts'
import { trials, verdict }                 from './adopt.ts'
import { MODEL, archived, type Fetch }     from './archive.ts'
import { replay, type Pair }               from './replay.ts'
import { ALTITUDES, CLOUDS, score, table } from './score.ts'
import { BMS, Station }                    from './station.ts'

const READINGS = [
  { name: 'Reading clamped into the range HomeKit accepts', read: ({ reading }: Pair) => reading },
  { name: 'Estimate unclamped', read: ({ estimate }: Pair) => estimate }
]

/**
 * Replays the estimator over the station's minutes from the `--from` day to the
 * `--to` day, both in the station's time and both included, keeping what it
 * downloads under `--cache`, and returns the report that names the station, the
 * span, the model, and the credit above the scores per altitude band and per
 * quarter of cloud cover.
 */
export async function backtest(argv: string[], fetcher: Fetch = fetch): Promise<string> {
  const { values } = parseArgs({
    args    : argv,
    options : {
      cache : { default: '.cache/backtest', type: 'string' },
      from  : { default: '2025-01-01', type: 'string' },
      to    : { default: '2025-12-31', type: 'string' }
    }
  })
  const place            = new Place(BMS.latitude, BMS.longitude)
  const estimator        = new Estimator(new ClearSky(), new Sun(place))
  const [steps, minutes] = await Promise.all([
    archived(place, values.from, values.to, values.cache, fetcher),
    new Station(values.cache, fetcher).span(values.from, values.to)
  ])
  const pairs = await replay(estimator, place, steps, minutes)

  return [
    `Station: ${BMS.name}, at ${place.latitude}, ${place.longitude}`,
    `Span: ${values.from} to ${values.to}, ${pairs.length} minutes`,
    `Model: ${MODEL.name} (${MODEL.id})`,
    `Credit: ${BMS.credit}`,
    '',
    ...READINGS.flatMap(({ name, read }) => [
      name,
      '',
      table('Sun altitude', score(pairs, ALTITUDES, ({ altitude }) => altitude, read)),
      '',
      table('Total cloud cover', score(pairs, CLOUDS, ({ cloud }) => cloud, read)),
      ''
    ]),
    'Cloud factor raised to a power below 20° of sun, fitted on one half of the days and scored on the other',
    '',
    verdict(trials(pairs)),
    ''
  ].join('\n')
}
