import { describe, expect, test } from "bun:test"
import type { Account } from "./types"
import { UnsupportedError, type Venue } from "./venue"

export interface ContractFixture {
  /** A search query that returns at least one instrument. */
  query: string
  /** An account with at least one position, if the venue supports positions. */
  account?: Account
}

/**
 * The shared contract every venue adapter must pass. Call it from the adapter's
 * own test file with that adapter and fixtures backed by recorded responses.
 */
export function runVenueContract(make: () => Venue, fixture: ContractFixture) {
  const venue = make()
  const caps = venue.capabilities

  describe(`venue contract: ${venue.id}`, () => {
    test("never claims trading before the signer exists", () => {
      expect(caps.trade).toBe(false)
    })

    test("search returns well-formed instruments", async () => {
      if (!caps.search) return expect(venue.search(fixture.query)).rejects.toBeInstanceOf(UnsupportedError)
      const found = await venue.search(fixture.query, { limit: 5, includeClosed: true })
      expect(found.length).toBeGreaterThan(0)
      for (const i of found) {
        expect(i.id.startsWith(`${venue.id}:`)).toBe(true)
        expect(i.venue).toBe(venue.id)
        expect(i.name.length).toBeGreaterThan(0)
      }
    })

    test("instrument round-trips by id", async () => {
      const [first] = await venue.search(fixture.query, { limit: 1, includeClosed: true })
      const again = await venue.instrument(first!.id)
      expect(again.id).toBe(first!.id)
    })

    test("quotes carry asOf and source, and prices are sane", async () => {
      const [first] = await venue.search(fixture.query, { limit: 1, includeClosed: true })
      const [q] = await venue.quotes([first!.id])
      expect(q!.asOf).toBeInstanceOf(Date)
      expect(q!.source.startsWith(venue.id)).toBe(true)
      if (q!.bid !== undefined && q!.ask !== undefined) expect(q!.bid).toBeLessThanOrEqual(q!.ask)
      if (first!.type === "outcome") for (const p of [q!.bid, q!.ask, q!.mid, q!.last]) if (p !== undefined) expect(p >= 0 && p <= 1).toBe(true)
    })

    test("book is sorted best-first on both sides", async () => {
      if (!caps.book) return
      const [first] = await venue.search(fixture.query, { limit: 1, includeClosed: true })
      const book = await venue.book(first!.id)
      for (let n = 1; n < book.bids.length; n++) expect(book.bids[n]!.price).toBeLessThanOrEqual(book.bids[n - 1]!.price)
      for (let n = 1; n < book.asks.length; n++) expect(book.asks[n]!.price).toBeGreaterThanOrEqual(book.asks[n - 1]!.price)
    })

    test("history is in time order", async () => {
      if (!caps.history) return
      const [first] = await venue.search(fixture.query, { limit: 1, includeClosed: true })
      const to = new Date("2026-01-02T00:00:00Z")
      const candles = await venue.history(first!.id, { from: new Date(to.getTime() - 86_400_000), to }, "1h")
      for (let n = 1; n < candles.length; n++) expect(candles[n]!.time.getTime()).toBeGreaterThan(candles[n - 1]!.time.getTime())
    })

    test("positions belong to the requested account", async () => {
      if (!caps.positions || !fixture.account) return
      const positions = await venue.positions(fixture.account)
      for (const p of positions) {
        expect(p.account.ref).toBe(fixture.account.ref)
        expect(p.asOf).toBeInstanceOf(Date)
      }
    })
  })
}
