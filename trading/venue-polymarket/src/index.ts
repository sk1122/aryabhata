/**
 * Polymarket adapter.
 *   Gamma:    /events, /markets            search, metadata, resolution rules
 *   CLOB:     /price, /midpoint, /book, /prices-history
 *   Data API: /positions, /value, /trades, /activity  (by wallet address, no key)
 *
 * Each outcome token maps to an Instrument; each market maps to an Event whose
 * price is the market's probability. Step 2 of the build order fills this in.
 */
export const POLYMARKET = {
  gamma: "https://gamma-api.polymarket.com",
  clob: "https://clob.polymarket.com",
  data: "https://data-api.polymarket.com",
} as const
