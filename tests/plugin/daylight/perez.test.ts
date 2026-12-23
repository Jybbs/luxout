import { expect, it } from 'vitest'

import { PEREZ_FLOOR, perezEfficacy } from '../../../src/daylight/perez.js'

const NOON = Date.UTC(2026, 5, 21, 17)
const CLEAR = { altitude: 60, dewPoint: 10, diffuse: 100, direct: 850, time: NOON }

it('puts a clear sky in the efficacy range the model spans, about 100 to 120 lm/W', () => {
  expect(perezEfficacy(CLEAR)).toBeGreaterThan(95)
  expect(perezEfficacy(CLEAR)).toBeLessThan(125)
})

it('gives the same efficacy for the same sky whatever the instant within a day', () => {
  expect(perezEfficacy({ ...CLEAR, time: NOON + 600_000 })).toBeCloseTo(perezEfficacy(CLEAR) ?? NaN, 1)
})

it.each([
  { bin: { a: 96.63, b: -0.47, c: 11.5, d: -9.16 }, diffuse: 300, direct: 0, name: 'the first bin, at 1' },
  { bin: { a: 92.72, b: 0.56, c: 8.36, d: -8.31 }, diffuse: 100, direct: 80, name: 'the fourth bin, 1.7' },
  { bin: { a: 99.65, b: 1.86, c: -4.46, d: -3.15 }, diffuse: 100, direct: 900, name: 'the last bin, at 8.8' }
])('takes the coefficients of $name', ({ bin, diffuse, direct }) => {
  expect(perezEfficacy({ ...CLEAR, diffuse, direct })).toBeCloseTo(
    bin.a +
      bin.b * Math.exp(0.07 * 10 - 0.075) +
      bin.c * Math.cos(Math.PI / 6) +
      bin.d * Math.log((diffuse * air(60)) / extraterrestrial()),
    6
  )
})

it('gives no efficacy where the fit turns negative', () => {
  expect(perezEfficacy({ ...CLEAR, diffuse: 1e9 })).toBeUndefined()
})

it.each(['dewPoint', 'diffuse', 'direct'])('gives no efficacy with a missing %s', field => {
  expect(perezEfficacy({ ...CLEAR, [field]: null })).toBeUndefined()
})

it.each([
  { name: 'no diffuse sunlight', sky: { ...CLEAR, diffuse: 0 } },
  { name: 'the sun at the horizon', sky: { ...CLEAR, altitude: 0 } },
  { name: 'the sun below it', sky: { ...CLEAR, altitude: -5 } }
])('gives no efficacy with $name', ({ sky }) => {
  expect(perezEfficacy(sky)).toBeUndefined()
})

it('starts at 5° of sun', () => {
  expect(PEREZ_FLOOR).toBe(5)
})

function air(altitude: number): number {
  const zenith = 90 - altitude

  return 1 / (Math.cos((zenith * Math.PI) / 180) + 0.15 * (93.885 - zenith) ** -1.253)
}

function extraterrestrial(): number {
  const day = (NOON - Date.UTC(2026, 0, 0)) / 86_400_000

  return 1367 * (1 + 0.033 * Math.cos((2 * Math.PI * day) / 365))
}
