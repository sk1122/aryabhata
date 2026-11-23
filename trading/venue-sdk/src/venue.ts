import type {
  Account,
  Book,
  Candle,
  Fill,
  Instrument,
  Interval,
  Position,
  Quote,
  Range,
  Resolution,
  VenueEvent,
  VenueID,
} from "./types"

/** What a venue supports. Functions declare what they need; the UI hides what a venue lacks. */
export interface Capabilities {
  search: boolean
  events: boolean
  book: boolean
  history: boolean
  positions: boolean
  fills: boolean
  resolution: boolean
  /** Live streaming quotes/books. Phase 1 adapters set false. */
  stream: boolean
  /** Order placement. Always false until the signer exists. */
  trade: boolean
}

export type Capability = keyof Capabilities

export interface SearchOptions {
  limit?: number
  /** Only markets still trading. Defaults to the opposite of includeClosed. */
  activeOnly?: boolean
  /** Also return closed, resolved and expired markets; only when they are asked for. */
  includeClosed?: boolean
  category?: string
  /** Event tags to keep (any of them), by name or slug: "crypto", "Commodities", "hit-price". */
  tags?: string[]
}

/**
 * The adapter contract. Implement this (in-process, TypeScript) or speak the
 * same methods over JSON-RPC on stdio (any language) to add a venue.
 * Methods for capabilities the venue lacks throw `UnsupportedError`.
 */
export interface Venue {
  readonly id: VenueID
  readonly name: string
  readonly capabilities: Capabilities

  search(query: string, opts?: SearchOptions): Promise<Instrument[]>
  instrument(id: string): Promise<Instrument>
  event(id: string): Promise<VenueEvent>
  quotes(instrumentIds: string[]): Promise<Quote[]>
  book(instrumentId: string, depth?: number): Promise<Book>
  history(instrumentId: string, range: Range, interval: Interval): Promise<Candle[]>
  positions(account: Account): Promise<Position[]>
  fills(account: Account, since?: Date): Promise<Fill[]>
  resolution(instrumentId: string): Promise<Resolution | null>
  /** Open markets that moved most in the last day, largest move first: each market's first outcome and its change. Optional. */
  movers?(limit: number): Promise<{ instrument: Instrument; change24h: number }[]>
  /** USD the account holds to trade with, read from public data. Optional. */
  cash?(account: Account): Promise<number>
}

export class UnsupportedError extends Error {
  constructor(venue: VenueID, capability: Capability) {
    super(`${venue} does not support ${capability}`)
    this.name = "UnsupportedError"
  }
}

export class NotFoundError extends Error {
  constructor(venue: VenueID, what: string) {
    super(`${venue}: not found: ${what}`)
    this.name = "NotFoundError"
  }
}
