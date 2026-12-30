import type { IHomebridgePluginUi, PluginConfig } from '@homebridge/plugin-ui-utils/ui.interface'
import { type Api, type ListCollection, collection, connect, machine } from '@zag-js/listbox'
import { VanillaMachine, normalizeProps, spreadProps } from '@zag-js/vanilla'

import { PluginBlock } from './block.js'
import { type Coordinates, Match } from './match.js'
import { TRANSFORM, VIEW_BOX, symbolPaths } from './symbol.js'

type Answer = Omit<Match, 'label'>

interface Option {
  element: HTMLLIElement
  match: Match
  value: string
}

const MINUS = '−' // The minus sign the page writes a negative degree with
/**
 * Matches typed coordinates, a latitude and a longitude apart by a comma, white
 * space, or both, each a signed decimal number in degrees.
 */
const TYPED = /^([+-]?\d+(?:\.\d+)?)\s*[,\s]\s*([+-]?\d+(?:\.\d+)?)$/u

/**
 * Runs the settings page, which searches for a place by the zip code or the
 * city the user types and keeps typed coordinates without a search. The
 * coordinates of each place the user confirms pass the server script's check
 * and reach the Homebridge UI in the whole block, beside the place's name,
 * region, and country, and the modal's Save writes that block to `config.json`.
 */
export class LocationPage {
  readonly #alias: string
  #baseline: PluginBlock
  #block: PluginBlock
  #edits: PluginBlock | undefined
  readonly #empty: HTMLElement
  readonly #fail: (error: unknown) => void
  readonly #homebridge: IHomebridgePluginUi
  readonly #language: string
  readonly #latitude: HTMLOutputElement
  readonly #listbox: HTMLUListElement
  readonly #longitude: HTMLOutputElement
  #options: ListCollection<Option>
  readonly #pending: string[] = []
  readonly #place: HTMLOutputElement
  readonly #query: HTMLInputElement
  #searching: symbol | undefined
  readonly #template: HTMLLIElement
  readonly #unkept: HTMLElement
  #writing: PluginBlock | undefined
  #choice = 0
  #saving = Promise.resolve()

  readonly #machine = new VanillaMachine(machine, {
    collection: collection.empty(),
    id: 'matches',
    ids: { content: 'matches', label: 'matches-label' },
    onSelect: ({ value }) => this.#choose(value),
    selectOnHighlight: true
  })

  /**
   * Shows the generated form below the page and opens the page on the blocks,
   * the platform name, and the language the Homebridge UI reports.
   */
  static async open(document: Document, homebridge: IHomebridgePluginUi): Promise<LocationPage> {
    homebridge.showSchemaForm()

    const [blocks, schema, language] = await Promise.all([
      homebridge.getPluginConfig(),
      homebridge.getPluginConfigSchema(),
      homebridge.i18nCurrentLang()
    ])

    return new LocationPage(schema.pluginAlias, blocks, document, homebridge, language)
  }

  private constructor(
    alias: string,
    blocks: PluginConfig[],
    document: Document,
    homebridge: IHomebridgePluginUi,
    language: string
  ) {
    this.#alias = alias
    this.#block = PluginBlock.from(alias, blocks)
    this.#baseline = this.#block
    this.#empty = find(document, '#empty', HTMLElement)
    this.#fail = error => homebridge.toast.error(message(error))
    this.#homebridge = homebridge
    this.#language = language
    this.#latitude = find(document, '#latitude', HTMLOutputElement)
    this.#listbox = find(document, '#matches', HTMLUListElement)
    this.#longitude = find(document, '#longitude', HTMLOutputElement)
    this.#options = collection<Option>({ items: [] })
    this.#place = find(document, '#place', HTMLOutputElement)
    this.#query = find(document, '#query', HTMLInputElement)
    this.#template = find(find(document, '#option', HTMLTemplateElement).content, 'li', HTMLLIElement)
    this.#unkept = find(document, '#unkept', HTMLElement)
    followLighting(find(document, '#symbol', SVGSVGElement), homebridge, this.#fail)

    find(document, '#search', HTMLFormElement).addEventListener('submit', event => {
      event.preventDefault()
      this.#submit().catch(this.#fail)
    })
    homebridge.addEventListener('configChanged', event => {
      if (!(event instanceof MessageEvent)) return

      const block = PluginBlock.changed(alias, event.data)

      if (!block) return

      const reply = this.#pending.indexOf(block.snapshot)

      if (reply >= 0) {
        this.#pending.splice(reply, 1)

        // An edit at the latest write's location was made on that write, so returning to it is an undo.
        const latest = this.#writing ?? this.#baseline
        const undone = block.snapshot === latest.snapshot && this.#edits?.sameLocation(block)

        if (!undone) return
      }

      this.#edits = block
      if (this.#writing?.sameLocation(block)) return
      if (!this.#block.sameLocation(block)) {
        this.#choice++
        if (!this.#writing) this.#pending.length = 0
      }

      this.#block = block
      this.#show()
    })

    this.#machine.subscribe(() => this.#render())
    this.#machine.start()
    this.#show()
  }

  get #api(): Api {
    return connect(this.#machine.service, normalizeProps)
  }

  /**
   * Keeps the place of the match the listbox selected as `value`.
   */
  #choose(value: string): void {
    const option = this.#options.find(value)

    if (option) this.#keep(option.match.place, option.match).catch(this.#fail)
  }

  /**
   * Sends `coordinates` through the server script's check and keeps the place
   * they round to, named by `match` where the user confirmed one.
   */
  async #keep(coordinates: Coordinates, match?: Match): Promise<void> {
    const choice = ++this.#choice

    try {
      const place: Coordinates = await this.#homebridge.request('/check', coordinates)

      if (choice !== this.#choice) return
      this.#saving = this.#saving
        .then(() => this.#save(choice, place, match))
        .catch(error => {
          if (choice === this.#choice) this.#fail(error)
        })
    } catch (error) {
      if (choice === this.#choice) this.#fail(error)
    }
  }

  /**
   * Lists `matches` as the options of the listbox, clearing the selection the
   * last search left, and shows the hint in its place where none matched.
   */
  #list(matches: Match[]): void {
    const items = matches.map((match, index) => {
      const element = this.#listbox.ownerDocument.importNode(this.#template, true)

      name(element, match)

      return { element, match, value: String(index) }
    })

    this.#options = collection({ itemToString: ({ match }) => match.label, items })

    this.#listbox.replaceChildren(...items.map(({ element }) => element))
    this.#empty.hidden = matches.length > 0
    this.#listbox.hidden = matches.length === 0

    this.#api.clearValue()
    this.#api.clearHighlightedValue()
    this.#machine.updateProps({ collection: this.#options })
  }

  /**
   * Spreads the props the listbox machine gives onto the list and each of its
   * options, marking the selected option with the Homebridge UI's highlight.
   */
  #render(): void {
    const api = this.#api

    spreadProps(this.#listbox, api.getContentProps())

    for (const item of this.#options.items) {
      spreadProps(item.element, api.getItemProps({ item }))
      item.element.classList.toggle('list-group-item-highlight', api.getItemState({ item }).selected)
    }
  }

  /**
   * Reads the form when this write reaches the front of the queue. A change
   * reported during a read or write takes precedence over its older snapshot.
   * A completed write becomes the kept location even while a newer choice
   * waits, unless the form has already reported another location.
   * Each write may report its settings after later reads and writes finish.
   * Keep one copy per expected notification until the form changes location.
   */
  async #save(choice: number, place: Coordinates, match?: Match): Promise<void> {
    if (choice !== this.#choice) return

    const before = this.#edits
    const blocks = await this.#homebridge.getPluginConfig()

    if (choice !== this.#choice) return

    const current = PluginBlock.from(this.#alias, blocks)
    const edits = this.#edits
    const form =
      edits === undefined
        ? current
        : edits === before
          ? current.withEdits(this.#baseline, edits)
          : edits.withEdits(this.#baseline, current)
    const block = form.located(place, match)
    const kept = this.#block

    const sent = block.snapshot

    this.#writing = block
    this.#pending.push(sent)
    try {
      await this.#homebridge.updatePluginConfig(block.blocks)
    } catch (error) {
      const index = this.#pending.lastIndexOf(sent)

      if (index >= 0) this.#pending.splice(index, 1)
      throw error
    } finally {
      this.#writing = undefined
    }

    this.#baseline = block
    if (this.#edits === edits) this.#edits = undefined
    if (!this.#block.sameLocation(kept)) return

    this.#block = this.#edits?.located(place, match) ?? block
    this.#show()
  }

  async #search(query: string): Promise<void> {
    const search = Symbol()

    if (!this.#searching) this.#homebridge.showSpinner()
    this.#searching = search

    try {
      const answers: Answer[] = await this.#homebridge.request('/search', { language: this.#language, query })

      if (this.#searching !== search) return
      this.#list(answers.map(({ country, name, place, region }) => new Match(name, place, country, region)))
    } catch (error) {
      if (this.#searching === search) this.#fail(error)
    } finally {
      if (this.#searching === search) this.#stopSearch()
    }
  }

  #show(): void {
    const { coordinates, match } = this.#block

    this.#latitude.value = coordinates ? figure(coordinates.latitude) : ''
    this.#longitude.value = coordinates ? figure(coordinates.longitude) : ''
    this.#unkept.hidden = coordinates !== undefined

    name(this.#place, match)
  }

  #stopSearch(): void {
    if (!this.#searching) return

    this.#searching = undefined
    this.#homebridge.hideSpinner()
  }

  async #submit(): Promise<void> {
    const query = this.#query.value.trim()

    if (query === '') return

    const typed = TYPED.exec(query.replaceAll(MINUS, '-'))

    this.#list([])

    if (!typed) {
      this.#choice++
      return this.#search(query)
    }

    this.#stopSearch()
    return this.#keep({ latitude: Number(typed[1]), longitude: Number(typed[2]) })
  }
}

function figure(degrees: number): string {
  return String(degrees).replace('-', MINUS)
}

function find<T extends Element>(root: ParentNode, selector: string, type: abstract new () => T): T {
  const node = root.querySelector(selector)

  if (node instanceof type) return node

  throw new TypeError(`The page holds no ${selector}`)
}

/**
 * Reads the lighting mode again when Homebridge updates the body's classes.
 * Only the latest reply sets the colors.
 */
function followLighting(
  svg: SVGSVGElement,
  homebridge: IHomebridgePluginUi,
  fail: (error: unknown) => void
): void {
  const document = svg.ownerDocument
  let latest = 0
  const draw = async () => {
    const request = ++latest
    const scheme = await homebridge.userCurrentLightingMode()

    if (request !== latest) return

    document.body.dataset.lighting = scheme
    const group = document.createElementNS(svg.namespaceURI, 'g')

    group.setAttribute('transform', TRANSFORM)
    for (const attributes of symbolPaths(scheme)) {
      const path = document.createElementNS(svg.namespaceURI, 'path')

      for (const [key, value] of Object.entries(attributes)) path.setAttribute(key, value)
      group.append(path)
    }

    svg.replaceChildren(group)
  }
  const refresh = () => {
    draw().catch(fail)
  }

  svg.setAttribute('viewBox', VIEW_BOX)
  new MutationObserver(refresh).observe(document.body, { attributeFilter: ['class'], attributes: true })
  refresh()
}

export function message(error: unknown): string {
  return error instanceof Object && 'message' in error ? String(error.message) : String(error)
}

/**
 * Writes the name of `match` in semibold, followed by the rest of its label, or
 * empties `node` where no match is given.
 */
function name(node: Element, match?: Match): void {
  if (!match) return node.replaceChildren()

  const strong = node.ownerDocument.createElement('strong')

  strong.className = 'fw-semibold'
  strong.textContent = match.name
  node.replaceChildren(strong, match.label.slice(match.name.length))
}
