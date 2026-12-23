import { fc, test }   from '@fast-check/vitest'
import { expect, it } from 'vitest'

import { Place }                               from '../../../src/config/place.js'
import { ClearSky }                            from '../../../src/daylight/clear-sky.js'
import { CLOUD_TUNING, CloudFactor, haurwitz } from '../../../src/daylight/cloud-factor.js'
import { Sun }                                 from '../../../src/daylight/sun.js'
import type { ForecastWindow }                 from '../../../src/weather/window.js'
import { angeles, delhi }                      from '../common/places.js'
import { parsed, spaced }                      from '../common/window.js'
import dawn                                    from './fixtures/dawn.json' with { type: 'json' }
import dusk                                    from './fixtures/dusk.json' with { type: 'json' }

/**
 * The factors of the four daylight steps that close the evening in `dusk.json`,
 * fetched for Los Angeles, and of the four that open the morning in
 * `dawn.json`, fetched for New Delhi. Each is the step's irradiance over the
 * Haurwitz irradiance 1098 cos z exp(-0.057 / cos z) at the step's refracted
 * zenith angle z.
 */
const EVENING  = [0.454493, 0.701868, 0.521517, 0.373257] as const
const MORNING  = [0.504787, 0.462013, 0.446452, 0.437864] as const
const HOUR     = 3_600_000
const STEP     = 900_000
const evening  = parsed(dusk, angeles)
const helsinki = new Place(60.16952, 24.93545)
const instants = fc.date({
  max           : new Date('2026-10-11T06:45:00Z'),
  min           : new Date('2026-10-11T00:00:00Z'),
  noInvalidDate : true
})
const morning = parsed(dawn, delhi)
const oslo    = new Place(59.91273, 10.74609)
const sky     = new ClearSky()
const tromso  = new Place(69.6489, 18.95508)

it('computes the Haurwitz irradiance of equation 18 for a sun straight overhead', () => {
  expect(haurwitz(90)).toBeCloseTo(1098 * Math.exp(-0.057), 9)
})

it('gives a dawn step the four daylight steps from the first whose refracted sun reaches 5°', () => {
  const sun   = new Sun(delhi)
  const first = morning.times.findIndex((time) => sky.refracted(sun.altitude(new Date(time))) >= 5)
  const steps = derive(morning).nearest(morning.times[0]!).map(({ time }) => time)

  expect(steps).toEqual(morning.times.slice(first, first + 4))
})

it('holds one factor per step of the window, in the window’s order', () => {
  const { steps } = new CloudFactor(sky, new Sun(angeles), evening)

  expect(steps.map(({ time }) => time)).toEqual(evening.times)
})

it('finds the daylight steps nearest a time, closest first, no more than the tuning’s count', () => {
  const time    = morning.times[0]!
  const nearest = new CloudFactor(sky, new Sun(delhi), morning).nearest(time)
  const offsets = nearest.map((step) => Math.abs(step.time - time))

  expect(offsets).toHaveLength(CLOUD_TUNING.nearest)
  expect(offsets).toEqual(offsets.toSorted((one, other) => one - other))
})

it('divides a daylight step’s irradiance by the Haurwitz irradiance of equation 18', () => {
  expect(factors(evening).slice(0, 4)).toEqual(EVENING.map((share) => expect.closeTo(share, 6)))
})

it('clamps the factor of a daylight step above the clear sky to 1', () => {
  expect(factors(spaced([2000, 2000], delhi, '2026-10-11T06:00:00Z'))).toEqual([1, 1])
})

it('gives every step of a dusk the mean factor of the evening’s last four daylight steps', () => {
  const afternoon = derive(spaced(Array(28).fill(2000), angeles, '2026-10-10T17:00:00Z'))

  expect(factors(evening, afternoon).slice(4)).toEqual(Array(24).fill(expect.closeTo(mean(EVENING), 6)))
})

it('gives every step of a dawn the mean factor of the morning’s first four daylight steps', () => {
  expect(factors(morning).slice(0, 6)).toEqual(Array(6).fill(expect.closeTo(mean(MORNING), 6)))
})

it('carries the evening’s factor into a window fetched once its daylight steps have left', () => {
  const night = later(evening, 4)

  expect(factors(night, derive(evening))).toEqual(Array(28).fill(expect.closeTo(mean(EVENING), 6)))
})

it('takes 1 through a dusk whose daylight steps neither the window nor an earlier one holds', () => {
  expect(factors(later(evening, 4))).toEqual(Array(28).fill(1))
})

it('carries nothing from an earlier window fetched for another place', () => {
  const night = derive(spaced(Array(28).fill(0), oslo, '2026-10-11T01:00:00Z'), derive(evening))

  expect(at(night, '2026-10-11T01:00:00Z')).toBe(1)
})

it('takes each daylight step from the newest window holding it', () => {
  const revised = spaced([2000, 2000, 2000, ...Array(25).fill(0)], angeles, '2026-10-11T00:15:00Z')

  expect(factors(revised, derive(evening))[3]).toBeCloseTo((EVENING[0] + 3) / 4, 6)
})

it('reaches 12 hours back for the daylight steps a step below the floor takes', () => {
  const noon  = derive(spaced(Array(28).fill(20), helsinki, '2026-12-21T08:00:00Z'))
  const night = derive(spaced(Array(28).fill(0), helsinki, '2026-12-21T20:00:00Z'), noon)

  expect(at(night, '2026-12-21T23:30:00Z')).toBe(at(noon, '2026-12-21T11:30:00Z'))
  expect(at(night, '2026-12-21T23:45:00Z')).toBe(1)
})

it('reaches 4 hours ahead for the daylight steps a step below the floor takes', () => {
  const irradiances = [...Array(22).fill(0), ...dawn.minutely_15.shortwave_radiation_instant.slice(6, 12)]
  const night       = derive(spaced(irradiances, delhi, '2026-10-10T20:00:00Z'))

  expect(at(night, '2026-10-10T21:15:00Z')).toBe(1)
  expect(at(night, '2026-10-10T21:30:00Z')).toBeCloseTo(MORNING[0], 6)
  expect(at(night, '2026-10-10T22:15:00Z')).toBeCloseTo(mean(MORNING), 6)
})

it('takes 1 through a day the sun never climbs to the floor', () => {
  expect(factors(spaced(Array(28).fill(5), tromso, '2026-12-21T08:00:00Z'))).toEqual(Array(28).fill(1))
})

it('counts a step at the tuning’s floor as daylight', () => {
  expect(at(tuned(0), '2026-10-11T01:30:00Z')).toBeCloseTo(MORNING[0], 6)
})

it.each([0, -3])(
  'gives a step at or above the floor forecasting %d W/m² the mean factor of the daylight steps nearest it',
  (irradiance) => {
    const dark     = morning.irradiances.map((value, index) => index === 9 ? irradiance : value)
    const forecast = spaced(dark, delhi, morning.times[0]!)
    const nearest  = [7, 8, 10, 11].map((index) => at(derive(morning), morning.times[index]!) ?? NaN)

    expect(at(derive(forecast), morning.times[9]!)).toBeCloseTo(mean(nearest), 6)
    expect(mean(nearest)).toBeGreaterThan(0.4)
  }
)

it('gives a step a hair below the tuning’s floor the mean factor of the four daylight steps after it', () => {
  const factor = derive(morning)
  const after  = morning.times.slice(7, 11).map((time) => at(factor, time) ?? NaN)

  expect(at(tuned(1e-9), '2026-10-11T01:30:00Z')).toBeCloseTo(mean(after), 6)
})

it('interpolates nothing from a window holding no step, whatever an earlier one carries', () => {
  const empty = derive(spaced([], delhi, '2026-10-11T00:00:00Z'), derive(morning))

  expect(empty.at(new Date('2026-10-11T02:00:00Z'))).toBeUndefined()
})

it('interpolates the factor linearly between the steps on either side of an instant', () => {
  const [, , third, fourth] = MORNING

  expect(derive(morning).at(new Date('2026-10-11T02:07:30Z'))).toEqual({
    factor : expect.closeTo((third + fourth) / 2, 6),
    steps  : [
      { factor: expect.closeTo(third, 6), time: Date.parse('2026-10-11T02:00:00Z') },
      { factor: expect.closeTo(fourth, 6), time: Date.parse('2026-10-11T02:15:00Z') }
    ]
  })
})

it.each([
  { instant: '2026-10-10T23:59:59Z', name: 'a second before the first step' },
  { instant: '2026-10-11T06:45:01Z', name: 'a second after the last step' }
])('interpolates nothing $name', ({ instant }) => {
  expect(derive(morning).at(new Date(instant))).toBeUndefined()
})

test.prop([fc.array(fc.double({ max: 2000, min: -100, noNaN: true }), { maxLength: 28, minLength: 28 })])(
  'keeps every factor between 0 and 1',
  (irradiances) => {
    const window = spaced(irradiances, delhi, '2026-10-11T00:00:00Z')
    const shares = factors(window).map((factor) => factor ?? NaN)

    expect(Math.min(...shares)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...shares)).toBeLessThanOrEqual(1)
  }
)

test.prop([instants])(
  'interpolates within the factors of the two steps around an instant',
  (instant) => {
    const interpolation              = derive(morning).at(instant)
    const [before = NaN, after = NaN] = interpolation?.steps.map((step) => step.factor) ?? []

    expect(interpolation?.factor).toBeGreaterThanOrEqual(Math.min(before, after))
    expect(interpolation?.factor).toBeLessThanOrEqual(Math.max(before, after))
  }
)

test.prop([
  fc.double({ max: 89, min: -89, noNaN: true }),
  fc.double({ max: 180, min: -180, noNaN: true }),
  fc.integer({ max: 499_000, min: 491_000 }),
  fc.integer({ max: 59, min: 0 }),
  fc.array(fc.double({ max: 1000, min: 0, noNaN: true }), { maxLength: 84, minLength: 84 })
])(
  'keeps the factor at the minute a window replaces the one before it',
  (latitude, longitude, hours, minute, irradiances) => {
    const place   = new Place(latitude, longitude)
    const fetched = hours * HOUR + minute * 60_000
    const first   = Math.floor(fetched / STEP) * STEP - 4 * STEP
    const history = derive(spaced(irradiances.slice(0, 52), place, first - 52 * STEP))
    const before  = derive(spaced(irradiances.slice(52, 80), place, first), history)
    const after   = derive(spaced(irradiances.slice(56), place, first + HOUR), before)

    expect(at(after, fetched + HOUR)).toBeCloseTo(at(before, fetched + HOUR) ?? NaN, 12)
  }
)

function at(factor: CloudFactor | undefined, time: number | string): number | undefined {
  return factor?.at(new Date(time))?.factor
}

function derive(window: ForecastWindow, earlier?: CloudFactor): CloudFactor {
  return new CloudFactor(sky, new Sun(window.place), window, earlier)
}

function factors(window: ForecastWindow, earlier?: CloudFactor): (number | undefined)[] {
  const factor = derive(window, earlier)

  return window.times.map((time) => at(factor, time))
}

function later(window: ForecastWindow, steps: number): ForecastWindow {
  const irradiances = [...window.irradiances.slice(steps), ...Array(steps).fill(0)]

  return spaced(irradiances, window.place, (window.times[0] ?? NaN) + steps * STEP)
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

it('finds no more daylight steps than the tuning passed to the constructor allows', () => {
  const tuning  = { ...CLOUD_TUNING, nearest: 2 }
  const nearest = new CloudFactor(sky, new Sun(delhi), morning, undefined, tuning).nearest(morning.times[0]!)

  expect(nearest).toHaveLength(2)
})

function tuned(above: number): CloudFactor {
  const sun   = new Sun(delhi)
  const floor = sky.refracted(sun.altitude(new Date('2026-10-11T01:30:00Z'))) + above

  return new CloudFactor(sky, sun, morning, undefined, {
    ahead   : 14_400_000,
    behind  : 43_200_000,
    floor   : floor,
    nearest : 4
  })
}

it('multiplies the forecast’s global sunlight by the Perez efficacy, interpolating each', () => {
  const factor = new CloudFactor(sky, new Sun(delhi), morning)
  const middle = (morning.times[8]! + morning.times[9]!) / 2
  const lux    = factor.perez(new Date(middle))
  const global = (morning.irradiances[8]! + morning.irradiances[9]!) / 2

  expect(lux).toBeGreaterThan(global * 90)
  expect(lux).toBeLessThan(global * 125)
  expect(factor.perez(new Date(morning.times[8]!)) ?? NaN)
    .toBeGreaterThan(morning.irradiances[8]! * 90)
})

it.each(['dew_point_2m', 'diffuse_radiation_instant', 'direct_normal_irradiance_instant'] as const)(
  'keeps the cloud factor but skips Perez on both sides of a missing %s',
  (field) => {
    const steps  = dawn.minutely_15
    const values = steps[field].map((value, index) => index === 9 ? null : value)
    const gapped = derive(parsed({ minutely_15: { ...steps, [field]: values } }, delhi))
    const full   = derive(morning)

    for (const offset of [-STEP / 2, 0, STEP / 2]) {
      const instant = new Date(morning.times[9]! + offset)

      expect(gapped.at(instant)).toEqual(full.at(instant))
      expect(full.perez(instant)).toBeGreaterThan(0)
      expect(gapped.perez(instant)).toBeUndefined()
    }
    for (const index of [8, 10]) {
      const instant = new Date(morning.times[index]!)

      expect(gapped.perez(instant)).toBeCloseTo(full.perez(instant)!)
    }
  }
)

it('leaves a shortwave gap in both readings even when every Perez input is present', () => {
  const steps = dawn.minutely_15
  const short = morning.irradiances.with(9, null)
  const cloud = derive(parsed({ minutely_15: { ...steps, shortwave_radiation_instant: short } }, delhi))
  const gap   = morning.times[9]!

  expect(cloud.steps.map(({ time }) => time)).toEqual(morning.times.filter((time) => time !== gap))
  expect(cloud.nearest(gap).map(({ time }) => time)).not.toContain(gap)
  for (const offset of [-STEP / 2, 0, STEP / 2]) {
    expect(cloud.at(new Date(gap + offset))).toBeUndefined()
    expect(cloud.perez(new Date(gap + offset))).toBeUndefined()
  }
  const next = new Date(gap + STEP)

  expect(cloud.at(next)?.factor).toBeCloseTo(derive(morning).at(next)!.factor)
  expect(cloud.perez(next)).toBeCloseTo(derive(morning).perez(next)!)
})

it.each([
  { instant: '2026-10-10T23:00:00Z', name: 'an instant before the window' },
  { instant: '2026-10-11T00:07:30Z', name: 'a step with the sun below the horizon' }
])('gives no Perez illuminance at $name', ({ instant }) => {
  expect(new CloudFactor(sky, new Sun(delhi), morning).perez(new Date(instant))).toBeUndefined()
})
