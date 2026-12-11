import { join } from 'node:path'

import { expect, vi } from 'vitest'

import { MODEL, archived } from '../../../../.mise/backtest/archive.ts'
import { Place }           from '../../../../src/config/place.js'
import { test }            from '../../common/scratch.js'

const place = new Place(39.7423, -105.1785)
const steps = {
  dew_point_2m                     : [4, 4.5],
  diffuse_radiation_instant        : [0, 8],
  direct_normal_irradiance_instant : [0, 20],
  shortwave_radiation_instant      : [0, 12.5],
  time                             : [1_000, 1_900]
}

test('requests the model’s steps from a day before the span to two after it, and keeps them', async ({
  expect,
  scratch
}) => {
  const fetch = vi.fn<(url: string) => Promise<Response>>(async () => Response.json({ minutely_15: steps }))
  const cache = join(scratch, 'cache')

  expect(await archived(place, '2025-01-01', '2025-12-31', cache, fetch)).toEqual(steps)
  expect(await archived(place, '2025-01-01', '2025-12-31', cache, fetch)).toEqual(steps)
  expect(fetch.mock.calls).toEqual([[
    `${MODEL.api}?end_date=2026-01-02&latitude=39.74&longitude=-105.18`
    + '&minutely_15=dew_point_2m%2Cdiffuse_radiation_instant%2Cdirect_normal_irradiance_instant'
    + '%2Cshortwave_radiation_instant&models=ncep_hrrr_conus'
    + '&start_date=2024-12-31&timeformat=unixtime'
  ]])
})

test('fails with the reason Open-Meteo gives', async ({ scratch }) => {
  const fetch = async () => new Response('too many requests', { status: 429 })

  await expect(archived(place, '2025-01-01', '2025-01-02', scratch, fetch))
    .rejects.toThrow('Open-Meteo answered 429: too many requests')
})
