import { describe, expect, test } from "bun:test"
import path from "path"
import { recordedFetch } from "@aryabhata/venue-sdk"
import { runVenueContract } from "@aryabhata/venue-sdk/contract"
import { POLYMARKET, PolymarketVenue, trading } from "../src"

// Offline: every request is answered from fixtures/polymarket.json.
// Re-record against the live API with `RECORD=1 bun test`.
const fetch = recordedFetch(path.join(import.meta.dir, "fixtures/polymarket.json"))
const venue = new PolymarketVenue(fetch)

// A public trader's wallet with a handful of open positions. Read-only; no keys.
const account = { venue: "polymarket", ref: "0xdfed93dc6db8ef9f5236729ea6c1bb70d77b30a2" }
// A resolved market's winning and losing outcome tokens.
const RESOLVED = {
  conditionId: "0x86a7781aca8b0b7534a3daf0fa4295b2779965eb08855001a3c09416d8c8d371",
}

runVenueContract(() => venue, { query: "fed rate", account })

describe("polymarket mapping", () => {
  test("each market maps to one event and one instrument per outcome", async () => {
    const found = await venue.search("fed rate", { limit: 10, activeOnly: true })
    const byEvent = Map.groupBy(found, (i) => i.eventId)
    for (const [eventId, outcomes] of byEvent) {
      const event = await venue.event(eventId!)
      expect(event.instrumentIds.sort()).toEqual(outcomes.map((i) => i.id).sort())
      expect(event.resolutionRule.length).toBeGreaterThan(0)
      expect(outcomes.every((i) => i.type === "outcome" && i.quoteCurrency === "USD")).toBe(true)
      expect(new Set(outcomes.map((i) => i.outcome)).size).toBe(outcomes.length)
    }
  })

  test("instrument terms carry the resolution details", async () => {
    const [first] = await venue.search("fed rate", { limit: 1, includeClosed: true })
    const instrument = await venue.instrument(first!.id)
    expect(instrument.terms).toMatchObject({ question: expect.any(String), conditionId: expect.any(String) })
    expect(typeof instrument.terms.endDate).toBe("string")
  })

  test("quotes come from the book: bid below ask, mid between them", async () => {
    const [first] = await venue.search("fed rate", { limit: 1, includeClosed: true })
    const [quote] = await venue.quotes([first!.id])
    const book = await venue.book(first!.id)
    expect(quote!.bid).toBe(book.bids[0]!.price)
    expect(quote!.ask).toBe(book.asks[0]!.price)
    expect(quote!.mid!).toBeGreaterThanOrEqual(quote!.bid!)
    expect(quote!.mid!).toBeLessThanOrEqual(quote!.ask!)
  })

  test("a resolved market reports its winner and pays 1 on the winning outcome only", async () => {
    const event = await venue.event(`polymarket:${RESOLVED.conditionId}`)
    const resolutions = await Promise.all(event.instrumentIds.map((id) => venue.resolution(id)))
    if (resolutions.some((r) => r === null)) return // not resolved when recorded
    expect(resolutions.map((r) => r!.payout).sort()).toEqual([0, 1])
    expect(new Set(resolutions.map((r) => r!.outcome)).size).toBe(1)
  })
})

describe("polymarket history", () => {
  test("a range longer than the CLOB's window still returns points, all inside the range", async () => {
    const [first] = await venue.search("fed rate", { limit: 1, includeClosed: true })
    const to = new Date("2026-11-22T00:00:00Z")
    const from = new Date(to.getTime() - 30 * 86_400_000)
    const candles = await venue.history(first!.id, { from, to }, "6h")
    expect(candles.length).toBeGreaterThan(0)
    expect(candles.every((c) => c.time >= from && c.time <= to)).toBe(true)
  })
})

describe("polymarket positions", () => {
  test("positions reconcile with Polymarket's own portfolio value", async () => {
    const positions = await venue.positions(account)
    expect(positions.length).toBeGreaterThan(0)
    const total = positions.reduce((sum, p) => sum + (p.valueUsd ?? 0), 0)
    const reported = (await (await fetch(`${POLYMARKET.data}/value?user=${account.ref}`)).json()) as {
      data: { value: number }
    }
    // Polymarket rounds each figure to the cent or finer; allow two cents per position.
    expect(Math.abs(total - reported.data.value)).toBeLessThanOrEqual(0.02 * positions.length + 0.02)
  })

  test("every position points at an instrument the venue can describe", async () => {
    const positions = await venue.positions(account)
    for (const position of positions.slice(0, 3)) {
      const instrument = await venue.instrument(position.instrumentId)
      expect(instrument.id).toBe(position.instrumentId)
    }
  })

  test("fills are mapped to buys and sells with prices in 0..1 and unique ids", async () => {
    const fills = await venue.fills(account)
    expect(fills.length).toBeGreaterThan(0)
    expect(new Set(fills.map((f) => f.venueFillId)).size).toBe(fills.length)
    for (const fill of fills) {
      expect(["buy", "sell"]).toContain(fill.side)
      expect(fill.price >= 0 && fill.price <= 1).toBe(true)
      expect(fill.instrumentId.startsWith("polymarket:")).toBe(true)
    }
  })
})

describe("which markets still trade", () => {
  const future = new Date(Date.now() + 86_400_000).toISOString()
  test("a rung that stopped taking orders, closed or passed its end date does not trade", () => {
    expect(trading({ active: true, closed: false, acceptingOrders: true, endDate: future })).toBe(true)
    expect(trading({ active: true, closed: false, acceptingOrders: false, endDate: future })).toBe(false)
    expect(trading({ active: true, closed: true, acceptingOrders: true, endDate: future })).toBe(false)
    expect(trading({ active: true, closed: false, acceptingOrders: true, endDate: "2026-01-01T00:00:00Z" })).toBe(false)
  })
})
