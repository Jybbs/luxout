import * as v from '@badrap/valita'
import type { PluginConfig } from '@homebridge/plugin-ui-utils/ui.interface'

import schema from '../../../config.schema.json' with { type: 'json' }
import { bounded } from '../../config/fields.js'
import { type Coordinates, Match } from './match.js'

const { latitude, longitude } = schema.schema.properties
const changes = v.array(
  v
    .object({
      latitude: bounded(latitude).optional(),
      longitude: bounded(longitude).optional(),
      place: v
        .object({
          country: v.string().optional(),
          name: v.string(),
          region: v.string().optional()
        })
        .optional(),
      platform: v.string().optional()
    })
    .assert(block => (block.latitude === undefined) === (block.longitude === undefined))
)

/**
 * Holds the plugin's block as the Homebridge UI last reported it, every key the
 * generated form writes among them, so a change the page makes writes back the
 * whole block rather than the keys the page owns.
 */
export class PluginBlock {
  readonly #block: PluginConfig

  /** Reads a configChanged message, retaining the rest of the form untouched. */
  static changed(alias: string, data: unknown): PluginBlock | undefined {
    const parsed = changes.try(data, { mode: 'passthrough' })

    if (!parsed.ok) return undefined

    const platform = parsed.value[0]?.platform

    return platform === undefined || platform === alias ? PluginBlock.from(alias, parsed.value) : undefined
  }

  /**
   * Takes the first of the blocks the Homebridge UI reports, or a new block on
   * the platform `alias` names where the plugin has none yet.
   */
  static from(alias: string, blocks: PluginConfig[]): PluginBlock {
    return new PluginBlock(blocks[0] ?? { platform: alias })
  }

  private constructor(block: PluginConfig) {
    this.#block = block
  }

  get blocks(): PluginConfig[] {
    return [this.#block]
  }

  /**
   * Reads the latitude and the longitude the block keeps, where both are
   * numbers.
   */
  get coordinates(): Coordinates | undefined {
    const { latitude, longitude } = this.#block

    return typeof latitude === 'number' && typeof longitude === 'number' ? { latitude, longitude } : undefined
  }

  /**
   * Reads the confirmed match the block keeps, from the name, region, and
   * country under `place` and the coordinates beside them.
   */
  get match(): Match | undefined {
    const { coordinates } = this
    const { place } = this.#block

    return coordinates && typeof place?.name === 'string'
      ? new Match(place.name, coordinates, place.country, place.region)
      : undefined
  }

  /** Matches the whole JSON form even if Homebridge reordered its keys. */
  get snapshot(): string {
    return JSON.stringify(this.#block, (_, value: unknown) => {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return value

      return Object.fromEntries(Object.entries(value).toSorted(([a], [b]) => a.localeCompare(b)))
    })
  }

  /**
   * Builds a copy of the block keeping `coordinates`, with the name, the
   * region, and the country of `match` under `place`, or with `place` cleared
   * where no match named them. A cleared key is sent as `undefined`, since the
   * Homebridge UI merges each block into the one it holds and leaves a missing
   * key there.
   */
  located(coordinates: Coordinates, match?: Match): PluginBlock {
    const place = match && { country: match.country, name: match.name, region: match.region }

    return new PluginBlock({ ...this.#block, ...coordinates, place })
  }

  sameLocation(other: PluginBlock): boolean {
    return (
      this.coordinates?.latitude === other.coordinates?.latitude &&
      this.coordinates?.longitude === other.coordinates?.longitude &&
      this.match?.label === other.match?.label
    )
  }

  /**
   * Keeps edits reported by the form where a later read still returns the
   * previous value. A field that changed in the read takes its newer value.
   */
  withEdits(previous: PluginBlock, edits: PluginBlock): PluginBlock {
    const block = { ...this.#block }

    for (const key of Object.keys({ ...previous.#block, ...edits.#block })) {
      if (JSON.stringify(block[key]) !== JSON.stringify(previous.#block[key])) continue

      if (Object.hasOwn(edits.#block, key)) block[key] = edits.#block[key]
      else delete block[key]
    }

    return new PluginBlock(block)
  }
}
