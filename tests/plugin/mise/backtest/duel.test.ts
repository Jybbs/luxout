import { join } from 'node:path'

import { expect, it, vi } from 'vitest'

import { SINGLE, against, gaps, matched, type Matched } from '../../../../.mise/backtest/duel.ts'
import { ALTITUDES, CLOUDS }                            from '../../../../.mise/backtest/score.ts'
import type { Minute }                                  from '../../../../.mise/backtest/station.ts'
import { Place }                                        from '../../../../src/config/place.js'
import { ClearSky }                                     from '../../../../src/daylight/clear-sky.js'
import { Estimator }                                    from '../../../../src/daylight/estimator.js'
import { Sun }                                          from '../../../../src/daylight/sun.js'
import { test }                                         from '../../common/scratch.js'

const HRRR = 'ncep_hrrr_conus'
const RRFS = 'ncep_rrfs_conus_15min'

const IRRADIANCE = { [HRRR]: 600, [RRFS]: 450 }

const place     = new Place(39.7423, -105.1785)
const estimator = new Estimator(new ClearSky(), new Sun(place))
const minutes   = [19, 20].map((hour): Minute => ({
  cloud   : 10,
  instant : new Date(Date.UTC(2026, 9, 3, hour)),
  lux     : 50_000
}))

const row = (day: string, hrrr: number, rrfs: number, lead = 0, cloud = 10): Matched =>
  ({ altitude: 30, cloud, day, hrrr, lead, rrfs })

type Hole = (field: string, step: number) => boolean

/**
 * The run of `model` that starts at `time`, with the 25 steps the API serves,
 * leaving empty each field and step `hole` names.
 */
function run(model: keyof typeof IRRADIANCE, time: string, hole: Hole = () => false, scale = 1): Response {
  const start = Date.parse(`${time}Z`) / 1000
  const field = (name: string, value: number) =>
    Array.from({ length: 25 }, (_, step) => hole(name, step) ? null : value)

  return Response.json({
    minutely_15: {
      dew_point_2m                     : field('dew_point_2m', 5),
      diffuse_radiation_instant        : field('diffuse_radiation_instant', IRRADIANCE[model] * scale * 0.3),
      direct_normal_irradiance_instant : field(
        'direct_normal_irradiance_instant', IRRADIANCE[model] * scale * 1.2
      ),
      shortwave_radiation_instant      : field('shortwave_radiation_instant', IRRADIANCE[model] * scale),
      time                             : Array.from({ length: 25 }, (_, step) => start + step * 900)
    }
  })
}

function serving(
  answer: (model: keyof typeof IRRADIANCE, time: string) => Response | undefined = () => undefined
) {
  return vi.fn<(url: string) => Promise<Response>>((url) => {
    const { searchParams } = new URL(url)
    const model            = searchParams.get('models') as keyof typeof IRRADIANCE
    const time             = searchParams.get('run') ?? ''

    return Promise.resolve(answer(model, time) ?? run(model, time))
  })
}

it('covers the days the Single Runs API serves RRFS for', () => {
  expect(SINGLE).toMatchObject({ from: '2026-09-27', to: '2026-12-10' })
})

test('reads a minute at both leads from the run at most 3 hours before it and the run before that', async ({
  scratch
}) => {
  const rows = await matched(estimator, place, minutes, scratch, serving())

  expect(rows.map(({ lead }) => lead)).toEqual([0, 1, 0, 1])
  expect(rows.every(({ altitude, hrrr, rrfs }) => altitude > 20 && hrrr !== rrfs)).toBe(true)
})

test('asks for 25 steps of one model from each run at the station and the run before it', async ({
  scratch
}) => {
  const fetch = serving()

  await matched(estimator, place, minutes, scratch, fetch)

  const asked = fetch.mock.calls.map(([url]) => new URL(url).searchParams)

  expect(asked.map((query) => `${query.get('models')} ${query.get('run')}`).toSorted()).toEqual([
    `${HRRR} 2026-10-03T12:00`,
    `${HRRR} 2026-10-03T15:00`,
    `${HRRR} 2026-10-03T18:00`,
    `${RRFS} 2026-10-03T12:00`,
    `${RRFS} 2026-10-03T15:00`,
    `${RRFS} 2026-10-03T18:00`
  ])
  expect(asked[0]?.get('forecast_minutely_15')).toBe('25')
  expect(asked[0]?.get('latitude')).toBe('39.74')
})

test('keeps each run it reads, so a second replay asks for nothing', async ({ scratch }) => {
  await matched(estimator, place, minutes, scratch, serving())

  const fetch = serving()

  expect(await matched(estimator, place, minutes, scratch, fetch)).toHaveLength(4)
  expect(fetch).not.toHaveBeenCalled()
})

test('leaves out the minutes of a run the API keeps none of', async ({ scratch }) => {
  const missing = serving((model, time) => model === RRFS && time === '2026-10-03T15:00'
    ? Response.json({ error: true, reason: 'Run is not available' }, { status: 400 })
    : undefined)

  expect((await matched(estimator, place, minutes, scratch, missing)).map(({ lead }) => lead))
    .toEqual([0, 0])
})

test('fails with the reason Open-Meteo gives for any other refusal', async ({ scratch }) => {
  const refused = serving(() => new Response('too many requests', { status: 429 }))

  await expect(matched(estimator, place, minutes, scratch, refused))
    .rejects.toThrow('Open-Meteo answered 429: too many requests')
})

test('takes a run’s empty first step from the step the run before it forecast for that time', async ({
  scratch
}) => {
  const hollow = serving((model, time) => model === RRFS
    ? run(model, time, (_, step) => step === 0)
    : undefined)

  expect((await matched(estimator, place, minutes, scratch, hollow)).map(({ lead }) => lead))
    .toEqual([0, 1, 0, 1])
})

test('takes an empty dew point from the other model’s run', async ({ scratch }) => {
  const hollow = serving((model, time) => model === HRRR
    ? run(model, time, (name) => name === 'dew_point_2m')
    : undefined)

  expect((await matched(estimator, place, minutes, scratch, hollow)).map(({ lead }) => lead))
    .toEqual([0, 1, 0, 1])
})

test('drops a run left with an empty irradiance', async ({ scratch }) => {
  const hollow = serving((model, time) => model === HRRR
    ? run(model, time, (name, step) => name === 'shortwave_radiation_instant' && step === 3)
    : undefined)

  expect(await matched(estimator, place, minutes, scratch, hollow)).toEqual([])
})

test('leaves out a minute with the sun below civil twilight', async ({ scratch }) => {
  const night = [{ cloud: 10, instant: new Date(Date.UTC(2026, 9, 4, 2, 30)), lux: 1 }]

  expect(await matched(estimator, place, night, scratch, serving())).toEqual([])
})

it('scores each band by the median error of each model and the difference between them', () => {
  const rows = [row('2026-10-01', 0.3, 0.2), row('2026-10-02', 0.3, 0.2), row('2026-10-03', 0.3, 0.2)]

  expect(against(rows, ALTITUDES, ({ altitude }) => altitude, 0)).toEqual([{
    days          : 3,
    hrrr          : 0.3,
    label         : '30° to 60°',
    minutes       : 3,
    rrfs          : 0.2,
    standardError : 0
  }])
})

it('scores one lead and one cloud quarter at a time, leaving out a band no minute falls in', () => {
  const rows = [
    row('2026-10-01', 0.3, 0.2),
    row('2026-10-01', 0.9, 0.1, 1),
    row('2026-10-02', 0.5, 0.4, 0, 80)
  ]

  expect(against(rows, CLOUDS, ({ cloud }) => cloud, 0).map(({ label, minutes: held }) => [label, held]))
    .toEqual([['0% to 25%', 1], ['75% to 100%', 1]])
})

it('draws the standard error of the difference from resamples of the days, the same on each run', () => {
  const rows = [
    row('2026-10-01', 0.3, 0.1), row('2026-10-02', 0.3, 0.3), row('2026-10-03', 0.3, 0.5),
    row('2026-10-04', 0.3, 0.2)
  ]
  const [first] = against(rows, ALTITUDES, ({ altitude }) => altitude, 0)

  expect(first?.standardError).toBeGreaterThan(0.02)
  expect(first?.standardError).toBeLessThan(0.2)
  expect(against(rows, ALTITUDES, ({ altitude }) => altitude, 0)[0]?.standardError).toBe(first?.standardError)
})

it('draws the standard error of the RRFS error less the HRRR error rather than of their sum', () => {
  const rows = ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04']
    .map((day, index) => row(day, 0.1 * (index + 1), 0.1 * (index + 1) - 0.05))

  expect(against(rows, ALTITUDES, ({ altitude }) => altitude, 0)[0]?.standardError).toBeCloseTo(0, 6)
})

test(
  'dates an evening minute by the station’s day '
  + 'and carries the earlier run’s daylight into its dusk',
  async ({ scratch }) => {
    const dusk = [{ cloud: 10, instant: new Date(Date.UTC(2026, 9, 4, 0, 30)), lux: 100 }]
    const read = async (scale: number) => {
      const dimmed = serving((model, time) => time === '2026-10-03T21:00'
        ? run(model, time, undefined, scale)
        : undefined)
      const rows   = await matched(estimator, place, dusk, join(scratch, String(scale)), dimmed)

      return rows.find(({ lead }) => lead === 0)
    }
    const [bright, dim] = [await read(1), await read(0.05)]

    expect([bright?.day, dim?.day]).toEqual(['2026-10-03', '2026-10-03'])
    expect(dim?.hrrr).not.toBe(bright?.hrrr)
  }
)

it('sets the gaps out as a table whose change is the RRFS error less the HRRR error', () => {
  expect(gaps('Sun altitude', [
    { days: 3, hrrr: 0.3, label: '30° to 60°', minutes: 1234, rrfs: 0.2, standardError: 0.0123 }
  ])).toBe([
    '| **Sun altitude** | **Days** | **Minutes** | **HRRR error** | **RRFS error** | **Change** '
      + '| **Standard error** |',
    '|---|---|---|---|---|---|---|',
    '| 30° to 60° | 3 | 1,234 | 0.3000 | 0.2000 | -0.1000 | 0.0123 |'
  ].join('\n'))
})
