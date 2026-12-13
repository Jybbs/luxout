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

test('reports the station, span, model, and credit above the scores of the minutes it read', async ({
  scratch
}) => {
  const report = await backtest(
    ['--cache', scratch, '--from', '2025-06-15', '--to', '2025-06-15'],
    async (url) => url.includes('historical-forecast') ? Response.json(FORECAST) : new Response(DAY)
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
    async () => Response.json(FORECAST)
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
  expect(urls.filter((url) => url.includes('begin=')).length).toBe(365)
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
    async (url) => url.includes('historical-forecast') ? Response.json(bright) : new Response(DAY)
  )

  const lines = report.split('\n')
  const bias  = (heading: string): number => Number(
    lines.slice(lines.indexOf(heading)).find((line) => line.startsWith('| Above 60°'))?.split('|')[3]
  )

  expect(bias('Estimate unclamped'))
    .toBeGreaterThan(bias('Clear-sky efficacy, clamped into the range HomeKit accepts'))
})

test('compares the two efficacies per band, and says whether the Perez efficacy meets the bar', async ({
  scratch
}) => {
  const report = await backtest(
    ['--cache', scratch, '--from', '2025-06-15', '--to', '2025-06-15'],
    async (url) => url.includes('historical-forecast') ? Response.json(FORECAST) : new Response(DAY)
  )

  expect(report).toContain('Perez efficacy against clear-sky efficacy')
  expect(report).toMatch(/Requirement 2 (holds|fails)\n/u)
})

test('scores the cloud factor raised to a fitted power on the days it was not fitted on', async ({
  scratch
}) => {
  const report = await backtest(
    ['--cache', scratch, '--from', '2025-06-15', '--to', '2025-06-15'],
    async (url) => url.includes('historical-forecast') ? Response.json(FORECAST) : new Response(DAY)
  )

  expect(report).toMatch(/Fitted powers replace the current cloud factor: (yes|no)$/u)
})
