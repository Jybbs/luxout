import { fc, test }       from '@fast-check/vitest'
import { expect, it, vi } from 'vitest'

import { ClearSky }                from '../../../src/daylight/clear-sky.js'
import { CloudFactor }             from '../../../src/daylight/cloud-factor.js'
import { CLOUD_POWERS, Estimator } from '../../../src/daylight/estimator.js'
import { PEREZ_FLOOR }             from '../../../src/daylight/perez.js'
import { Sun }                     from '../../../src/daylight/sun.js'
import { delhi }                   from '../common/places.js'
import { parsed }                  from '../common/window.js'
import dawn                        from './fixtures/dawn.json' with { type: 'json' }

const instants = fc.date({
  max           : new Date('2026-10-11T06:45:00Z'),
  min           : new Date('2026-10-11T00:00:00Z'),
  noInvalidDate : true
})
const sky       = new ClearSky()
const sun       = new Sun(delhi)
const estimator = new Estimator(sky, sun)
const morning   = new CloudFactor(sky, sun, parsed(dawn, delhi))

it('scales the clear-sky illuminance at the sun’s altitude by the cloud factor around the instant', () => {
  const estimate = estimator.estimate(new Date('2026-10-11T02:07:30Z'), morning)

  expect(estimate).toMatchInlineSnapshot(`
    Estimate {
      "altitude": 15.869171114189513,
      "clearSky": 22187.473330905093,
      "factor": 0.4421582988441151,
      "perez": 12632.284617230842,
      "power": 1,
      "steps": [
        {
          "factor": 0.44645215980201053,
          "time": 1791684000000,
        },
        {
          "factor": 0.4378644378862197,
          "time": 1791684900000,
        },
      ],
    }
  `)
  expect(estimate.lux).toMatchInlineSnapshot(`9810.375463642169`)
})

it('reads the clear-sky share below 5° of sun and the Perez illuminance from it', () => {
  const below = estimator.estimate(new Date('2026-10-11T01:00:00Z'), morning)
  const low   = estimator.estimate(new Date('2026-10-11T02:07:30Z'), morning)
  const above = estimator.estimate(new Date('2026-10-11T04:30:00Z'), morning)

  expect(below.altitude).toBeLessThan(PEREZ_FLOOR)
  expect(below.reading).toBe(below.lux)
  expect(low.altitude).toBeGreaterThan(PEREZ_FLOOR)
  expect(low.reading).toBe(low.perez)
  expect(above.reading).toBe(above.perez)
})

it('takes Perez at 5° of sun and the corrected clear sky there without a forecast', () => {
  const instant = new Date('2026-10-11T02:07:30Z')

  vi.spyOn(sun, 'altitude').mockReturnValue(PEREZ_FLOOR)

  const covered = estimator.estimate(instant, morning)

  expect(covered.reading).toBe(covered.perez)
  expect(estimator.estimate(instant).reading).toBe(sky.corrected(PEREZ_FLOOR))
})

it('takes the corrected clear sky through 5° of sun and the circular’s curve above it', () => {
  const twilight = estimator.estimate(new Date('2026-10-11T01:00:00Z'))
  const day      = estimator.estimate(new Date('2026-10-11T04:30:00Z'))

  expect(twilight.altitude).toBeGreaterThan(-6)
  expect(twilight.altitude).toBeLessThan(5)
  expect(twilight.clearSky).toBe(sky.corrected(twilight.altitude))
  expect(twilight.clearSky).not.toBe(sky.illuminance(twilight.altitude))
  expect(day.clearSky).toBe(sky.illuminance(day.altitude))
})

it.each([
  {
    name:   'the band holding it',
    power:  0.6,
    powers: [{ below: 10, power: 0.4 }, { below: 20, power: 0.6 }]
  },
  {
    name:   'the first band whose limit lies above',
    power:  0.4,
    powers: [{ below: 16, power: 0.4 }, { below: 20, power: 0.6 }]
  },
  {
    name:   'none where every limit lies below it',
    power:  1,
    powers: [{ below: 10, power: 0.4 }, { below: 15, power: 0.6 }]
  }
])('raises the cloud factor, at 15.9° of sun, to the power of $name', ({ power, powers }) => {
  const estimate = new Estimator(sky, sun, powers).estimate(new Date('2026-10-11T02:07:30Z'), morning)

  expect(estimate.power).toBe(power)
  expect(estimate.lux).toBe(estimate.clearSky * estimate.factor ** power)
})

it('leaves the cloud factor as it is under the powers the sensor holds', () => {
  expect(CLOUD_POWERS.map(({ power }) => power)).toEqual([1])
})

it.each([
  { factor: undefined, instant: '2026-10-11T02:07:30Z', name: 'no cloud factor' },
  { factor: morning,   instant: '2026-10-11T06:45:01Z', name: 'a cloud factor whose window ends before it' }
])('reports the clear-sky illuminance alone at an instant with $name', ({ factor, instant }) => {
  const estimate = estimator.estimate(new Date(instant), factor)

  expect(estimate).toMatchObject({ factor: 1, steps: undefined })
  expect(estimate.lux).toBe(sky.illuminance(estimate.altitude))
})

it.each([
  { earlier: undefined, name: 'alone' },
  { earlier: morning,   name: 'beside the factor it replaces' }
])('derives the cloud factor of a window $name under its own sun and clear sky', ({ earlier }) => {
  const window  = parsed(dawn, delhi)
  const instant = new Date('2026-10-11T00:37:30Z')

  expect(estimator.derive(window, earlier).at(instant))
    .toEqual(new CloudFactor(sky, sun, window, earlier).at(instant))
})

test.prop([instants])('never estimates past the clear-sky illuminance at the same altitude', (instant) => {
  const estimate = estimator.estimate(instant, morning)

  expect(estimate.lux).toBeLessThanOrEqual(estimate.clearSky)
})
