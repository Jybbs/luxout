import { PEREZ_FLOOR }     from '../../../../src/daylight/perez.ts'
import { FORECAST_FIELDS } from '../../../../src/weather/window.ts'

/**
 * One labeled row of the credit, its value linked where `href` names an
 * address and led by the fields `codes` names where it changes them.
 *
 * The site sets the sentence `detail` holds in place of `codes` and `value`
 * where a row carries one, setting each span between backticks as code.
 */
export interface CreditRow {
  label    : string
  value    : string
  codes?   : readonly string[]
  detail?  : string
  href?    : string
}

/**
 * The Open-Meteo credit the README and the Bibliography page set out, with the
 * rows its license requires, the source, the creator, the license, and the
 * change the plugin makes, the DOI's metadata at doi.org giving the creator,
 * the publisher, and the year.
 */
export const CREDIT = {
  creator   : 'Patrick Zippenfenig',
  doi       : '10.5281/zenodo.7970649',
  fields    : FORECAST_FIELDS,
  heading   : 'Credits',
  lede      : 'The forecast behind every reading, and the terms it is shared under.',
  license   : { href: 'https://creativecommons.org/licenses/by/4.0/', text: 'CC BY 4.0' },
  publisher : 'Zenodo',
  source    : { href: 'https://open-meteo.com/', text: 'Weather data by Open-Meteo.com' },
  step      : '15 min',
  year      : 2024
}

const list = (fields: readonly string[]) => fields.map((field) => `\`${field}\``).join(', ')

/**
 * Writes the credit as the one sentence a screen reader announces for an image
 * of it.
 */
export function creditLabel({ creator, heading, lede, license, publisher, source, year } = CREDIT): string {
  return `${heading}. ${lede} ${source.text}, ${creator}, ${publisher}, ${year}, ${license.text}.`
}

/**
 * Writes the words the seal's rim carries, the creator's surname across the
 * top and the year and the license across the bottom.
 */
export function creditRim({ creator, license, year } = CREDIT): { bottom: string, top: string } {
  return { bottom: `${year} · ${license.text}`, top: creator.split(' ').at(-1)!.toUpperCase() }
}

/**
 * Lists the credit's labeled rows in the order each place sets them out.
 */
export function creditRows(
  { creator, doi, fields, license, publisher, source, step, year } = CREDIT
): CreditRow[] {
  return [
    { href: source.href, label: 'Data', value: source.text },
    { href: `https://doi.org/${doi}`, label: 'DOI', value: doi },
    { label: 'Creators', value: creator },
    { label: 'Published', value: `${publisher}, ${year}` },
    { href: license.href, label: 'License', value: license.text },
    {
      codes  : fields,
      detail : `Reads ${list(fields)} at each \`${step}\` step, divides the sunlight by a clear sky’s`
             + ` to give the cloud factor, and from ${PEREZ_FLOOR}° of sun multiplies it by the Perez `
             + 'luminous efficacy',
      label  : 'Changed',
      value  : '÷ clear sky × Perez efficacy'
    }
  ]
}
