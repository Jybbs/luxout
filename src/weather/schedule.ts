import { randomInt } from 'node:crypto'

import { Cron } from 'croner'
import type { Logging } from 'homebridge'

import type { Place } from '../config/place.js'
import type { Reading } from '../sensor/reading.js'
import type { ForecastClient } from './client.js'
import { FetchFailure } from './failure.js'
import type { WindowStore } from './store.js'
import type { ForecastWindow } from './window.js'

type Tuning = typeof SCHEDULE_TUNING

export const SCHEDULE_TUNING = { retry: 60_000 } // The milliseconds before a failed fetch's first retry

/**
 * Fetches the forecast for a place each hour, at a second and a minute drawn
 * once. If an hourly fetch is still running when the next one falls due,
 * the next fetch starts as soon as the first settles. The retry delay
 * starts at the tuning's `retry` and doubles after each failure, with no
 * retry scheduled at or past the next hourly fetch.
 * Only a window covering the present replaces the one the reading and the
 * store hold, filling its gaps from that one.
 */
export class FetchSchedule {
  readonly #client: ForecastClient
  #deferred = false
  readonly #fail: (error: unknown) => void
  #held: ForecastWindow | undefined
  readonly #hourly: Cron
  readonly #log: Logging
  readonly #place: Place
  readonly #reading: Pick<Reading, 'use'>
  #retry: Cron | undefined
  readonly #store: WindowStore
  readonly #tuning: Tuning

  constructor(
    client: ForecastClient,
    log: Logging,
    place: Place,
    reading: Pick<Reading, 'use'>,
    store: WindowStore,
    random: (max: number) => number = randomInt,
    tuning: Tuning = SCHEDULE_TUNING
  ) {
    this.#client = client
    this.#fail = (error: unknown) => log.error('Outside could not refresh the forecast: %s', error)
    this.#hourly = new Cron(`${random(60)} ${random(60)} * * * *`, {
      catch: this.#fail,
      utcOffset: 0
    })
    this.#log = log
    this.#place = place
    this.#reading = reading
    this.#store = store
    this.#tuning = tuning
  }

  /**
   * Uses a stored window that covers the present, calls `restored`, and fetches
   * at once unless that window covers every minute through the first hourly
   * fetch. It then fetches each hour until `signal` aborts, which stops every
   * job and aborts the request in flight.
   */
  async start(signal: AbortSignal, restored?: () => void): Promise<void> {
    const window = await this.#store.read(this.#place).catch((error: unknown) => {
      this.#log.warn('Outside reads no stored forecast, since reading it failed: %s', error)
    })
    const first = this.#tuning.retry

    if (signal.aborted) return

    signal.addEventListener('abort', () => this.#stop(), { once: true })

    const now = new Date()

    if (window?.covers(now)) this.#use(window)
    restored?.()

    if (!window?.covers(now, this.#hourly.nextRun() ?? now)) {
      await this.#fetch(signal, first).catch(this.#fail)
    }

    if (signal.aborted) return

    let fetching = false

    this.#hourly.schedule(async () => {
      if (this.#retry?.isBusy()) return
      if (fetching) {
        this.#deferred = true
        return
      }

      fetching = true
      do {
        this.#deferred = false
        await this.#fetch(signal, first).catch(this.#fail)
      } while (this.#deferred && !signal.aborted)
      fetching = false
    })
  }

  async #fetch(signal: AbortSignal, wait: number): Promise<void> {
    const outcome = await this.#client.fetch(this.#place, signal)

    if (signal.aborted || outcome === undefined) return

    this.#retry?.stop()

    if (outcome instanceof FetchFailure || !outcome.covers(new Date())) {
      const failure =
        outcome instanceof FetchFailure
          ? outcome
          : new FetchFailure('body', 'no adjacent irradiances cover the present')

      this.#log.warn(failure.line)

      if (!signal.aborted && !this.#deferred && wait < (this.#hourly.msToNext() ?? 0)) {
        this.#retry = new Cron(new Date(Date.now() + wait), { catch: this.#fail, utcOffset: 0 }, () =>
          this.#fetch(signal, 2 * wait)
        )
      }

      return
    }

    const window = this.#held ? outcome.filledFrom(this.#held) : outcome

    this.#use(window)

    await this.#store.write(window).catch((error: unknown) => {
      this.#log.warn(
        'Outside keeps the forecast it fetched in memory alone, since storing it failed: %s',
        error
      )
    })
  }

  #stop(): void {
    this.#hourly.stop()
    this.#retry?.stop()
  }

  #use(window: ForecastWindow): void {
    this.#held = window
    this.#reading.use(window)
  }
}
