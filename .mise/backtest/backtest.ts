import { parseArgs } from 'node:util'

import { Place }                            from '../../src/config/place.ts'
import { ClearSky }                         from '../../src/daylight/clear-sky.ts'
import { Estimator }                        from '../../src/daylight/estimator.ts'
import { Sun }                              from '../../src/daylight/sun.ts'
import { MODEL, archived }                  from './archive.ts'
import { replay }                           from './replay.ts'
import { ALTITUDES, CLOUDS, score, table }  from './score.ts'
import { BMS, Station }                     from './station.ts'

type Fetch = (url: string) => Promise<Response>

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
    table('Sun altitude', score(pairs, ALTITUDES, ({ altitude }) => altitude)),
    '',
    table('Total cloud cover', score(pairs, CLOUDS, ({ cloud }) => cloud))
  ].join('\n')
}
