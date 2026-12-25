import type { Audit } from './audit.ts'
import { Finding } from './finding.ts'

const BUDGET = 110
/**
 * The files whose lines stand as they are written.
 */
const EXEMPT = new Set(['.github/scripts/gh.ts', '.github/scripts/release.ts'])
const SOURCES = ['*.cts', '*.mts', '*.ts', '*.tsx']
/**
 * Matches a row holding one regular expression literal or one quoted glob and
 * nothing else but the commas, semicolons, and parentheses closing its call,
 * where a `/` inside a character class stays part of the pattern and a glob
 * holds a `*`, a `?`, or a brace list but no URL, `=`, or substitution.
 */
const REGEX = /\/(?!\*)(?:\\.|\[(?:\\.|[^\\\]])*\]|[^\\/[])+\/[dgimsuvy]*/
const GLOB = /(['"`])(?![^'"`]*(?:\$\{|:\/\/|=))[^\s'"`]*(?:[*?]|\{[^}]*,)[^\s'"`]*\1/
const WHOLE = new RegExp(`^(?:${REGEX.source}|${GLOB.source})[,;)]*$`)
const IMPORT = /^import (?:type )?\{ [\w$]+(?: as [\w$]+)? \} from (['"])[^'"\s]+\1$/
const segmenter = new Intl.Segmenter('en')

/**
 * Holds every tracked TypeScript file to the 110-character line budget, leaving
 * out the `EXEMPT` files and a row that holds nothing but one regular expression
 * or one glob, or one import of a single name, which no wrap can split.
 */
export class LineBudget {
  readonly #files: Record<string, string>

  static read(audit: Audit): LineBudget {
    return new LineBudget(audit.tracked(...SOURCES))
  }

  constructor(files: Record<string, string>) {
    this.#files = files
  }

  /**
   * Counts each line in the characters a reader sees, as `Intl.Segmenter`
   * splits them, so a typographic apostrophe or an emoji counts once.
   */
  get findings(): Finding[] {
    const held = Object.entries(this.#files).filter(([file]) => !EXEMPT.has(file))

    return held.flatMap(([file, text]) =>
      text.split('\n').flatMap((row, index) => {
        const length = row.length > BUDGET ? Array.from(segmenter.segment(row)).length : row.length

        return length <= BUDGET || WHOLE.test(row.trim()) || IMPORT.test(row)
          ? []
          : [
              new Finding(
                `The line runs ${length} characters, past the ${BUDGET}-character budget`,
                { file, line: index + 1 },
                'Line length'
              )
            ]
      })
    )
  }
}
