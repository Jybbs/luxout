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

it('takes the coefficients of the clearness bin the sky falls in', () => {
  const overcast = perezEfficacy({ ...CLEAR, diffuse: 300, direct: 0 })

  expect(overcast).toBeCloseTo(96.63 - 0.47 * Math.exp(0.07 * 10 - 0.075) + 11.5 * Math.cos(Math.PI / 6)
    - 9.16 * Math.log(300 * air(60) / extraterrestrial()), 6)
})

it.each([
  { name: 'no diffuse sunlight', sky: { ...CLEAR, diffuse: 0 } },
  { name: 'the sun at the horizon', sky: { ...CLEAR, altitude: 0 } },
  { name: 'the sun below it', sky: { ...CLEAR, altitude: -5 } }
])('gives no efficacy with $name', ({ sky }) => {
  expect(perezEfficacy(sky)).toBeUndefined()
})

it('starts at 20° of sun', () => {
  expect(PEREZ_FLOOR).toBe(20)
})

function air(altitude: number): number {
  const zenith = 90 - altitude

  return 1 / (Math.cos(zenith * Math.PI / 180) + 0.15 * (93.885 - zenith) ** -1.253)
}

function extraterrestrial(): number {
  const day = (NOON - Date.UTC(2026, 0, 0)) / 86_400_000

  return 1367 * (1 + 0.033 * Math.cos(2 * Math.PI * day / 365))
}
