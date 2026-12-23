import { fc, test }       from '@fast-check/vitest'
import * as hap           from '@homebridge/hap-nodejs'
import { expect, it, vi } from 'vitest'

import schema                             from '../../../config.schema.json' with { type: 'json' }
import { ThresholdEntry, ThresholdFault } from '../../../src/config/threshold.js'
import { ClearSky }                       from '../../../src/daylight/clear-sky.js'
import { thresholdEntry }                 from '../common/threshold.js'

const GLARE  = { name: 'Glare', offLux: 20000, onLux: 30000 }
const fields = schema.schema.properties.thresholds.items.properties
const lux    = fc.double({ max: 100000, min: 0.0001, noNaN: true })
const DARK   = { name: 'Dark Outside', offLux: fields.offLux.placeholder, onLux: fields.onLux.placeholder }
const levels = Object.entries(fields).flatMap(([key, field]) => 'minimum' in field ? { key, ...field } : [])

/**
 * Whether the settings form takes `name`, first compiling its pattern without
 * the `u` flag, as the form's fields do, and then with it, as its validator does.
 */
function formAccepts(name: string): boolean[] {
  return ['', 'u'].map((flags) =>
    Array.from(name).length <= fields.name.maxLength && new RegExp(fields.name.pattern, flags).test(name)
  )
}

it('holds the name and both levels an entry sets', () => {
  expect(thresholdEntry(GLARE)).toMatchObject(GLARE)
})

it('holds an entry carrying a key it does not read', () => {
  expect(thresholdEntry({ ...GLARE, levelLux: 400 })).toMatchObject(GLARE)
})

it('takes the Dark Outside levels where an entry sets no level', () => {
  expect(thresholdEntry({ name: 'Dark Outside' })).toMatchObject(DARK)
})

it.each([
  { altitude: -6,     key: 'onLux',  moment: 'the end of civil twilight' },
  { altitude: -5 / 6, key: 'offLux', moment: 'sunset' }
] as const)('takes the default $key from the circular at $moment', ({ altitude, key }) => {
  expect(fields[key].placeholder).toBe(Number(new ClearSky().illuminance(altitude).toPrecision(3)))
})

it.each(levels.flatMap(({ key, maximum, minimum }) => [
  { holds: true,  key, value: minimum },
  { holds: true,  key, value: maximum },
  { holds: false, key, value: minimum / 2 },
  { holds: false, key, value: maximum + 1e-9 }
]))('accepts $key at $value only inside the bounds config.schema.json declares', ({ holds, key, value }) => {
  const result = ThresholdEntry.parse({ ...GLARE, [key]: value }, 0)

  expect(result instanceof ThresholdEntry).toBe(holds)
})

it.each(levels)('bounds $key to the range CurrentAmbientLightLevel accepts', ({ maximum, minimum }) => {
  const { props } = new hap.Characteristic.CurrentAmbientLightLevel()

  expect({ maximum, minimum }).toEqual({ maximum: props.maxValue, minimum: props.minValue })
})

it('requires a name on each threshold in the form and at launch', () => {
  expect(schema.schema.properties.thresholds.items.required).toEqual(['name'])
  expect(fields.name).toMatchObject({ maxLength: 47, minLength: 1, type: 'string' })
  expect(ThresholdEntry.parse({}, 0)).toBeInstanceOf(ThresholdFault)
})

it('gives the name’s rule in the words of its description where the form refuses a name', () => {
  const [, rule] = fields.name.description.split('. It ')

  expect(fields.name.validationMessages).toEqual({
    maxLength : expect.stringContaining('{{maximumLength}}'),
    pattern   : `A name ${rule}`,
    required  : expect.any(String)
  })
})

it.each(['', '  ', ' Porch', 'Hall 2.', 'Dusk’', 'N'.repeat(48), '𝒜'.repeat(48)])(
  'rejects %j in the form and at launch',
  (name) => {
    expect(formAccepts(name)).toEqual([false, false])
    expect(ThresholdEntry.parse({ name }, 0)).toBeInstanceOf(ThresholdFault)
  }
)

it(
  'marks no name the launch accepts, answering alike with and without the u flag',
  { timeout: 30_000 },
  () => {
    const plain           = new RegExp(fields.name.pattern)
    const unicode         = new RegExp(fields.name.pattern, 'u')
    const wrong: string[] = []
    const judge           = (name: string): void => {
      const taken = plain.test(name)
      const apart = taken !== unicode.test(name)

      if (apart || (!taken && ThresholdEntry.parse({ name }, 0) instanceof ThresholdEntry)) {
        wrong.push(name)
      }
    }

    for (let first = 0; first <= 0x10FFFF; first += 256) {
      const run    = Array.from({ length: 256 }, (_, offset) => String.fromCodePoint(first + offset))
      const joined = `a${run.join('')}a`

      run.forEach(judge)

      // The pattern refuses any name holding a refused character, so a run both flags take holds none.
      if (!plain.test(joined) || !unicode.test(joined)) {
        run.forEach((character) => judge(`a${character}a`))
      }
    }

    expect(wrong).toEqual([])
  }
)

it('caps the name so the serial it gives fits the length SerialNumber accepts', () => {
  const name   = 'N'.repeat(fields.name.maxLength)
  const length = new hap.Characteristic.SerialNumber().props.maxLen

  expect(thresholdEntry({ name }).serial).toHaveLength(Number(length))
  expect(ThresholdEntry.parse({ name: `${name}N` }, 0)).toBeInstanceOf(ThresholdFault)
})

it.each([24, 47])('counts %i supplementary letters by code point and fits the serial', (count) => {
  const name = '𝒜'.repeat(count)

  expect(formAccepts(name)).toEqual([true, true])

  const { serial } = thresholdEntry({ name })

  expect(serial.length).toBeLessThanOrEqual(Number(new hap.Characteristic.SerialNumber().props.maxLen))
  expect(thresholdEntry({ name }).serial).toBe(serial)
  expect(thresholdEntry({ name: `${name.slice(2)}𝒞` }).serial).not.toBe(serial)
})

it.each([
  'A', 'Hall 2', 'Café 2', "Jo's Porch, East", '家’s 9', '7', '!', ' Dusk', 'Dusk!', 'Dusk 🌙',
  'Hall 𝒜', '𠀋', 'Porch 🚪', '🇺🇸 Porch'
])('accepts the name %s only where HAP-NodeJS accepts it', (name) => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

  new hap.Service.OccupancySensor(name)

  const accepted = warn.mock.calls.length === 0

  expect(formAccepts(name)).toEqual([accepted, accepted])
  expect(ThresholdEntry.parse({ name }, 0) instanceof ThresholdEntry).toBe(accepted)
})

it('derives the serial of an entry from its name alone, whatever its levels', () => {
  const { serial } = thresholdEntry({ name: 'Dusk' })

  expect(thresholdEntry({ name: 'Dusk', offLux: 900, onLux: 400 }).serial).toBe(serial)
  expect(thresholdEntry({ name: 'Dawn' }).serial).not.toBe(serial)
})

it.each([
  {
    line : 'Dusk starts no sensor until its settings hold a valid onLux',
    raw  : { name: 'Dusk', onLux: -1 }
  },
  {
    line : 'Dusk starts no sensor until its settings hold a valid offLux and onLux',
    raw  : { name: 'Dusk', offLux: 'dim', onLux: 0 }
  },
  {
    line : 'Threshold 3 starts no sensor until its settings hold a valid name',
    raw  : { onLux: 400 }
  },
  {
    line : 'Threshold 3 starts no sensor until its settings hold a valid name',
    raw  : { name: '' }
  },
  {
    line : 'Dusk starts no sensor until its onLux and offLux differ',
    raw  : { name: 'Dusk', offLux: 400, onLux: 400 }
  }
])('fails $raw with the one line naming the entry and the setting at fault', ({ line, raw }) => {
  expect(ThresholdEntry.parse(raw, 2)).toMatchObject({ line })
})

it.each([
  { raw: 'Dusk',   what: 'a string' },
  { raw: 3,        what: 'a number' },
  { raw: null,     what: 'null' },
  { raw: ['Dusk'], what: 'an array' }
])(
  'fails an entry that is $what with the one line naming it by its position, giving it no serial',
  ({ raw }) => {
    expect(ThresholdEntry.parse(raw, 2)).toMatchObject({
      line   : 'Threshold 3 starts no sensor, since it holds no name and no levels',
      serial : undefined
    })
  }
)

it('keeps the serial of a failing entry whose name parses, and none where its name fails', () => {
  const { serial } = thresholdEntry({ name: 'Dusk' })

  expect(ThresholdEntry.parse({ name: 'Dusk', onLux: -1 }, 0)).toMatchObject({ serial })
  expect(ThresholdEntry.parse({ onLux: 400 }, 0)).toMatchObject({ serial: undefined })
})

it.each([
  { detected: false, lux: 2.99,  next: true,  where: 'at its on level' },
  { detected: false, lux: 3,     next: false, where: 'just above its on level' },
  { detected: true,  lux: 662,   next: true,  where: 'at its off level' },
  { detected: true,  lux: 662.1, next: false, where: 'just past its off level' }
])('switches a falling sensor detecting $detected to $next $where', ({ detected, lux, next }) => {
  expect(thresholdEntry(DARK).detects(detected, lux)).toBe(next)
})

it.each([
  { detected: false, lux: 30000,   next: true,  where: 'at its on level' },
  { detected: false, lux: 29999.9, next: false, where: 'just below its on level' },
  { detected: true,  lux: 20000,   next: true,  where: 'at its off level' },
  { detected: true,  lux: 19999.9, next: false, where: 'just past its off level' }
])('switches a rising sensor detecting $detected to $next $where', ({ detected, lux, next }) => {
  expect(thresholdEntry(GLARE).detects(detected, lux)).toBe(next)
})

test.prop([lux, lux, fc.boolean(), fc.double({ max: 1, min: 0, noNaN: true })])(
  'holds its state while the reading stays inside the gap between its levels',
  (offLux, onLux, detected, share) => {
    const low  = Math.min(offLux, onLux)
    const high = Math.max(offLux, onLux)
    const gap  = low + (high - low) * share

    fc.pre(low < gap && gap < high)

    expect(thresholdEntry({ name: 'Gap', offLux, onLux }).detects(detected, gap)).toBe(detected)
  }
)

test.prop([lux, lux, fc.boolean()])(
  'switches on at its on level whatever state it holds',
  (offLux, onLux, detected) => {
    fc.pre(offLux !== onLux)

    expect(thresholdEntry({ name: 'On', offLux, onLux }).detects(detected, onLux)).toBe(true)
  }
)
