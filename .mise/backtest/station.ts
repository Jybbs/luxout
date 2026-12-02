import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join }                       from 'node:path'

/**
 * A minute the photometer read, beside the total cloud cover the sky imager
 * reported for it where it reported any.
 */
export interface Minute {
  cloud   : number | undefined  // Percent of the sky, 0 to 100
  instant : Date
  lux     : number
}

type Fetch = (url: string) => Promise<Response>

/**
 * The NLR Solar Radiation Research Laboratory's Baseline Measurement System in
 * Golden, Colorado, at the coordinates and elevation its site page lists.
 */
export const BMS = {
  api       : 'https://midcdmz.nlr.gov/apps/data_api.pl',
  credit    : 'DOE/NLR/ALLIANCE',
  latitude  : 39.7423,
  longitude : -105.1785,
  name      : 'the NLR Solar Radiation Research Laboratory’s Baseline Measurement System in Golden, Colorado',
  site      : 'BMS'
} as const

const CLOUD     = 'Total Cloud Cover [%]'
const DAY       = 86_400_000
const MST       = 25_200_000  // Seven hours in milliseconds, the station's offset behind UTC all year
const PHOTOMETER = 'Global Photometric LI-210 [klux]'

/**
 * Reads the station's minutes through its raw data API, one request per day in
 * the station's own time, and keeps each day it reads under `cache`.
 */
export class Station {
  readonly #cache : string
  readonly #fetch : Fetch

  /**
   * Parses one day's raw rows into the minutes the photometer read above zero,
   * since the station records no value as a negative code and the photometer's
   * dark offset reads zero or below at night. The columns come from the header,
   * which the station changes with its instruments.
   */
  static parse(text: string): Minute[] {
    const [header = '', ...rows] = text.trim().split(/\r?\n/)
    const names                  = header.split(',')
    const column                 = (name: string): number => {
      const index = names.indexOf(name)

      if (index < 0) throw new Error(`The station's header holds no "${name}" column`)

      return index
    }
    const [cloud, day, lux, minute, year] = [CLOUD, 'DOY', PHOTOMETER, 'MST', 'Year'].map(column) as
      [number, number, number, number, number]

    return rows.flatMap((row) => {
      const cells = row.split(',').map((cell) => cell.trim() === '' ? NaN : Number(cell))
      const klux  = cells[lux] ?? NaN
      const clock = cells[minute] ?? NaN

      if (!(klux > 0) || Number.isNaN(clock)) return []

      const start = Date.UTC(cells[year] ?? NaN, 0, cells[day] ?? NaN)
      const share = cells[cloud] ?? NaN

      return [{
        cloud   : share >= 0 && share <= 100 ? share : undefined,
        instant : new Date(start + (Math.floor(clock / 100) * 60 + clock % 100) * 60_000 + MST),
        lux     : klux * 1000
      }]
    })
  }

  constructor(cache: string, fetcher: Fetch = fetch) {
    this.#cache = cache
    this.#fetch = fetcher
  }

  /**
   * Reads the minutes of the station's day that starts at midnight of `day`,
   * written `YYYYMMDD`, from the cache or the API.
   */
  async day(day: string): Promise<Minute[]> {
    const file = join(this.#cache, `${day}.json`)
    const kept = await readFile(file, 'utf8').catch(() => undefined)

    if (kept !== undefined) return revive(JSON.parse(kept))

    const response = await this.#fetch(`${BMS.api}?site=${BMS.site}&begin=${day}&end=${day}`)

    if (!response.ok) throw new Error(`The station answered ${response.status} for ${day}`)

    const minutes = Station.parse(await response.text())

    await mkdir(this.#cache, { recursive: true })
    await writeFile(file, JSON.stringify(minutes))

    return minutes
  }

  /**
   * Reads every day from `from` to `to`, each written `YYYY-MM-DD` and both
   * included, in order.
   */
  async span(from: string, to: string): Promise<Minute[]> {
    const minutes: Minute[] = []

    for (let time = Date.parse(from); time <= Date.parse(to); time += DAY) {
      minutes.push(...await this.day(new Date(time).toISOString().slice(0, 10).replaceAll('-', '')))
    }

    return minutes
  }
}

function revive(stored: (Omit<Minute, 'instant'> & { instant: string })[]): Minute[] {
  return stored.map(({ cloud, instant, lux }) => ({ cloud, instant: new Date(instant), lux }))
}
