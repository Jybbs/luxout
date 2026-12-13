type Kind = keyof typeof LINES

const OFF_GRID = 'No data is available for this location'

const LINES = {
  body    : 'Open-Meteo sent an answer that fails validation',
  network : 'Open-Meteo could not be reached',
  status  : 'Open-Meteo answered with an error',
  timeout : 'Open-Meteo sent no answer before the request timed out'
}

/**
 * Names why a request to Open-Meteo returned nothing the caller can use. Its
 * `line` is the one line the caller logs or shows, leaving out the request's
 * address and the coordinates or search it carried.
 */
export class FetchFailure {
  readonly kind    : Kind
  readonly #detail : string | undefined
  readonly #reason : string | undefined  // The reason an error body gave, if it gave one

  /**
   * Builds the failure a rejected `fetch` or body read stands for, reading a
   * `TimeoutError` as a timeout, a `SyntaxError` as a body that is not JSON,
   * and anything else as a connection that failed.
   */
  static from(error: unknown): FetchFailure {
    if (error instanceof DOMException && error.name === 'TimeoutError') return new FetchFailure('timeout')
    if (error instanceof SyntaxError) return new FetchFailure('body', 'the body is not JSON')

    return new FetchFailure('network', code(error))
  }

  constructor(kind: Kind, detail?: string, reason?: string) {
    this.kind    = kind
    this.#detail = detail
    this.#reason = reason
  }

  /** Whether Open-Meteo refused the request for a place outside the grid of the model it names. */
  get offGrid(): boolean {
    return this.#reason === OFF_GRID
  }

  get line(): string {
    return this.#detail === undefined ? LINES[this.kind] : `${LINES[this.kind]} (${this.#detail})`
  }
}

function code(error: unknown): string | undefined {
  const cause = error instanceof Error ? error.cause : undefined

  return cause instanceof Error && 'code' in cause && typeof cause.code === 'string' ? cause.code : undefined
}
