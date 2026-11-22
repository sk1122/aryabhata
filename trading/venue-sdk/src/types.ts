/**
 * Common types every venue adapter maps into. Functions, widgets, context and
 * agents only ever see these, so a new venue works everywhere once it maps here.
 *
 * Every value that comes from a venue carries `asOf` (when it was true) and
 * `source` (which venue and endpoint), so the harness can show freshness and
 * never present a stale number as current.
 */

export type VenueID = string

export type InstrumentType = "outcome" | "spot" | "perp" | "option" | "stock"

export interface Sourced {
  /** When the venue reported this value. */
  asOf: Date
  /** Venue id plus endpoint, e.g. "polymarket:clob/book". */
  source: string
}

export interface Instrument {
  /** Globally unique: `${venue}:${venueInstrumentId}`. */
  id: string
  venue: VenueID
  type: InstrumentType
  /** Venue's native symbol or token id. */
  symbol: string
  /** Human-readable name, e.g. the market question plus outcome. */
  name: string
  quoteCurrency: string
  /** Event this instrument pays out on or reacts to, if any. */
  eventId?: string
  /** For outcome instruments: which outcome of the event this pays out on. */
  outcome?: string
  /** Venue-specific terms: resolution rules, end date, fees, funding, strike... */
  terms: Record<string, unknown>
  active: boolean
  /** The set of related markets this one belongs to (one rung of a date ladder, one option of a decision). */
  group?: MarketGroup
}

/**
 * Related markets a venue lists together: "Fed rate cut by…?" (one market per date), "WTI above…?"
 * (one per price), "Fed decision in December?" (one per option). How a group is laid out comes from
 * its labels: see `groupShape`.
 */
export interface MarketGroup {
  id: string
  title: string
  /** This market's label inside the group: "March Meeting", "↑ $100", "25 bps increase". */
  label?: string
  /** Exactly one market in the group resolves YES. */
  exclusive: boolean
  /** Total traded volume in USD, for ranking. */
  volume?: number
  /** Volume in the last 24 hours, for ranking. */
  volume24h?: number
}

export interface Quote extends Sourced {
  instrumentId: string
  bid?: number
  ask?: number
  last?: number
  mid?: number
}

export interface BookLevel {
  price: number
  size: number
}

export interface Book extends Sourced {
  instrumentId: string
  bids: BookLevel[]
  asks: BookLevel[]
}

export type Interval = "1m" | "5m" | "1h" | "6h" | "1d"

export interface Range {
  from: Date
  to: Date
}

export interface Candle {
  time: Date
  open: number
  high: number
  low: number
  close: number
  volume?: number
}

export interface Account {
  venue: VenueID
  /** Wallet address, account id or key reference. Never a secret. */
  ref: string
  label?: string
}

export interface Position extends Sourced {
  account: Account
  instrumentId: string
  size: number
  avgEntry?: number
  mark?: number
  valueUsd?: number
  unrealizedPnlUsd?: number
  /** "resolved" once the market has settled (won, lost or redeemable); otherwise open. */
  status?: "open" | "resolved"
}

export interface Fill extends Sourced {
  account: Account
  instrumentId: string
  side: "buy" | "sell"
  size: number
  price: number
  feeUsd?: number
  time: Date
  venueFillId: string
}

export interface Resolution extends Sourced {
  instrumentId: string
  /** Outcome that won, as named by the venue. */
  outcome: string
  /** Payout per unit of this instrument (1 or 0 for binary outcomes). */
  payout: number
  resolvedAt: Date
}

/** A venue-reported event: something that resolves, which instruments pay out on. */
export interface VenueEvent {
  id: string
  venue: VenueID
  title: string
  resolutionRule: string
  resolveBy?: Date
  category?: string
  instrumentIds: string[]
}
