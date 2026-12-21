import { expect } from 'vitest'

import { backtest } from '../../../../.mise/backtest/backtest.ts'
import { test }     from '../../common/scratch.js'

const HEADER = 'Year,DOY,MST,Global Photometric LI-210 [klux],Total Cloud Cover [%]'
const DAY    = [
  HEADER,
  ...Array.from({ length: 24 }, (_, hour) =>
    `2025,166,${hour * 100 + 30},${hour === 12 ? 90 : 0.001},${hour * 4}`)
].join('\n')
const flat     = (value: number): number[] => Array.from({ length: 480 }, () => value)
const FORECAST = {
  minutely_15: {
    dew_point_2m                     : flat(5),
    diffuse_radiation_instant        : flat(120),
    direct_normal_irradiance_instant : flat(480),
    shortwave_radiation_instant      : flat(400),
    time                             : Array.from({ length: 480 }, (_, index) =>
      Date.UTC(2025, 5, 14) / 1000 + index * 900)
  }
}

const answering = (forecast: unknown) => async (url: string) => {
  if (url.includes('historical-forecast')) return Response.json(forecast)
  if (url.includes('single-runs')) {
    return Response.json({ error: true, reason: 'Run is not available' }, { status: 400 })
  }

  return new Response(DAY)
}

test('reports the station, span, model, and credit above the scores of the minutes it read', async ({
  scratch
}) => {
  const report = await backtest(
    ['--cache', scratch, '--from', '2025-06-15', '--to', '2025-06-15'],
    answering(FORECAST)
  )

  expect(report.split('\n').slice(0, 4)).toEqual([
    'Station: the NLR Solar Radiation Research Laboratory’s Baseline Measurement System in Golden, '
    + 'Colorado, at 39.74, -105.18',
    'Span: 2025-06-15 to 2025-06-15, 24 minutes',
    'Model: NOAA HRRR (ncep_hrrr_conus)',
    'Credit: DOE/NLR/ALLIANCE'
  ])
  expect(report).toContain('| Above 60° | 4 |')
})

test('reports a span that ends before it starts as no minutes with no rows', async ({ scratch }) => {
  const report = await backtest(
    ['--cache', scratch, '--from', '2025-06-16', '--to', '2025-06-15'],
    answering(FORECAST)
  )

  expect(report).toContain('Span: 2025-06-16 to 2025-06-15, 0 minutes')
  expect(report.split('\n').filter((line) => line.startsWith('| ') && !line.startsWith('| **'))).toEqual([])
})

test('covers 2025 whole when no span is given', async ({ scratch }) => {
  const urls: string[] = []
  const report = await backtest(['--cache', scratch], async (url) => {
    urls.push(url)

    return url.includes('historical-forecast') ? Response.json(FORECAST) : new Response(HEADER)
  })

  expect(report).toContain('Span: 2025-01-01 to 2025-12-31, 0 minutes')
  expect(urls.filter((url) => url.includes('historical-forecast'))).toEqual([expect.stringContaining(
    'end_date=2026-01-02'
  )])
  expect(urls.filter((url) => url.includes('begin=2025')).length).toBe(365)
})

test('scores RRFS against HRRR over the days of the Single Runs API unless it is given others', async ({
  scratch
}) => {
  const urls: string[] = []
  const report = await backtest(['--cache', scratch], async (url) => {
    urls.push(url)

    return url.includes('historical-forecast') ? Response.json(FORECAST) : new Response(HEADER)
  })

  expect(report).toContain(
    'NOAA RRFS (ncep_rrfs_conus_15min) against NOAA HRRR (ncep_hrrr_conus), 2026-09-27 to 2026-12-10, '
    + '0 minutes'
  )
  expect(urls.filter((url) => url.includes('begin=2026')).length).toBe(75)
})

test('reads the runs of both models for the days it is given and tabulates their errors per band', async ({
  scratch
}) => {
  const run = (url: string) => {
    const query = new URL(url).searchParams

    if (query.get('run') === '2026-10-03T15:00' && query.get('models') === 'ncep_hrrr_conus') {
      return Response.json({ error: true, reason: 'Run is not available' }, { status: 400 })
    }

    const start = Date.parse(`${query.get('run')}Z`) / 1000
    const field = (value: number) => Array.from({ length: 25 }, () => value)
    const watts = query.get('models') === 'ncep_rrfs_conus_15min' ? 300 : 500

    return Response.json({
      minutely_15: {
        dew_point_2m                     : field(5),
        diffuse_radiation_instant        : field(watts * 0.3),
        direct_normal_irradiance_instant : field(watts * 1.2),
        shortwave_radiation_instant      : field(watts),
        time                             : Array.from({ length: 25 }, (_, step) => start + step * 900)
      }
    })
  }
  const noon   = [
    'Year,DOY,MST,Global Photometric LI-210 [klux],Total Cloud Cover [%]',
    '2026,276,1200,50,10'
  ]
  const report = await backtest(
    [
      '--cache', scratch,
      '--from', '2025-06-15', '--to', '2025-06-14',
      '--runs-from', '2026-10-03', '--runs-to', '2026-10-03'
    ],
    async (url) => {
      if (url.includes('historical-forecast')) return Response.json(FORECAST)

      return url.includes('single-runs') ? run(url) : new Response(noon.join('\n'))
    }
  )
  const lines = report.split('\n')

  expect(lines).toContain('Read from the run at most 3 hours before the minute, a lead of 0 to 3 hours')
  expect(lines).toContain('Read from the run 3 hours before that one, a lead of 3 to 6 hours')
  const heading = (lead: string) => lines.findIndex((line) => line.endsWith(`a lead of ${lead} hours`))
  const first   = lines.slice(heading('0 to 3'), heading('3 to 6'))

  expect(first.filter((line) => /^\| (30° to 60°|0% to 25%) \| 1 \| 1 \| /u.test(line))).toHaveLength(2)
  expect(lines.slice(heading('3 to 6')).some((line) => line.startsWith('| 30° to 60°'))).toBe(false)
})

test('reports the clamped and the unclamped bias apart where the forecast passes the range', async ({
  scratch
}) => {
  const bright = {
    minutely_15: {
      ...FORECAST.minutely_15,
      shortwave_radiation_instant: flat(5000)
    }
  }
  const report = await backtest(
    ['--cache', scratch, '--from', '2025-06-15', '--to', '2025-06-15'],
    answering(bright)
  )

  const lines = report.split('\n')
  const bias  = (heading: string): number => Number(
    lines.slice(lines.indexOf(heading)).find((line) => line.startsWith('| Above 60°'))?.split('|')[3]
  )

  expect(bias('Estimate unclamped')).toBeGreaterThan(
    bias('Clear-sky efficacy, corrected from -6° to 5° of sun, clamped into the range HomeKit accepts')
  )
})

test('compares the two efficacies per band, and says whether Perez meets the altitude rule', async ({
  scratch
}) => {
  const report = await backtest(
    ['--cache', scratch, '--from', '2025-06-15', '--to', '2025-06-15'],
    answering(FORECAST)
  )

  expect(report).toContain('Perez efficacy against clear-sky efficacy')
  expect(report).toMatch(/Altitude rule (holds|fails)\n/u)
})

test('scores the cloud factor raised to a fitted power on the days it was not fitted on', async ({
  scratch
}) => {
  const report = await backtest(
    ['--cache', scratch, '--from', '2025-06-15', '--to', '2025-06-15'],
    answering(FORECAST)
  )

  expect(report).toMatch(/Fitted powers replace the current cloud factor: (yes|no)\n/u)
})
