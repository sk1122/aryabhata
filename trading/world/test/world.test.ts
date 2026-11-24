import { describe, expect, test } from "bun:test"
import { DummyVenue, type Instrument, NotFoundError, type SearchOptions } from "@aryabhata/venue-sdk"
import { World, freeBase, outcomeCode, tickerBase } from "../src"

/** The dummy venue, counting calls so tests can see when the store refetches. */
class CountingVenue extends DummyVenue {
  readonly calls: Record<string, number> = {}
  title = "Will it rain tomorrow?"
  /** Extra copies of the rain market under other event ids, to force ticker clashes. */
  copies = 0

  override async search(query: string, opts?: SearchOptions) {
    this.count("search")
    const found = (await super.search(query, opts)).map((i) => ({ ...i, terms: { ...i.terms, question: this.title } }))
    const copies = Array.from({ length: this.copies }, (_, n) =>
      found.map((i): Instrument => ({ ...i, id: `${i.id}-${n + 2}`, eventId: `${i.eventId}-${n + 2}` })),
    ).flat()
    return [...found, ...copies]
  }
  override async quotes(ids: string[]) {
    this.count("quotes")
    return super.quotes(ids)
  }
  override async positions(account: Parameters<DummyVenue["positions"]>[0]) {
    this.count("positions")
    return super.positions(account)
  }
  override async fills(account: Parameters<DummyVenue["fills"]>[0]) {
    this.count("fills")
    return super.fills(account)
  }
  override async resolution(id: string) {
    this.count("resolution")
    return { instrumentId: id, outcome: "Yes", payout: id.endsWith(".Y") ? 1 : 0, resolvedAt: new Date(0), asOf: new Date(0), source: "dummy:resolution" }
  }
  private count(name: string) {
    this.calls[name] = (this.calls[name] ?? 0) + 1
  }
}

function setup() {
  const venue = new CountingVenue()
  const clock = { now: new Date("2026-01-01T00:00:00Z") }
  const world = new World({ path: ":memory:", venues: [venue], now: () => clock.now })
  const advance = (ms: number) => (clock.now = new Date(clock.now.getTime() + ms))
  return { venue, world, advance }
}

const account = { venue: "dummy", ref: "acct-1" }

describe("a market the venue archived", () => {
  class ArchivingVenue extends DummyVenue {
    failure?: Error
    override async event(id: string) {
      if (this.failure) throw this.failure
      return super.event(id)
    }
    override async instrument(id: string) {
      if (this.failure) throw this.failure
      return super.instrument(id)
    }
  }
  const archived = async () => {
    const venue = new ArchivingVenue()
    const clock = { now: new Date("2026-01-01T00:00:00Z") }
    const world = new World({ path: ":memory:", venues: [venue], now: () => clock.now })
    await world.search("rain")
    const eventId = world.storedTicker("dummy:RAIN.Y")!.eventId!
    const event = await world.event(eventId)
    clock.now = new Date("2026-01-02T00:00:00Z")
    return { venue, world, eventId, event }
  }

  test("is answered from the saved copy and no longer counts as trading", async () => {
    const { venue, world, eventId, event } = await archived()
    venue.failure = new NotFoundError("dummy", eventId)
    expect(await world.event(eventId)).toEqual(event)
    expect((await world.instrument("dummy:RAIN.Y")).active).toBe(false)
  })

  test("a failed connection is still an error, not a stale answer", async () => {
    const { venue, world, eventId } = await archived()
    venue.failure = new Error("ECONNRESET")
    await expect(world.event(eventId)).rejects.toThrow("ECONNRESET")
  })
})

describe("refresh on read", () => {
  test("a quote is served from the store while fresh and refetched when stale", async () => {
    const { venue, world, advance } = setup()
    await world.quote("dummy:RAIN.Y")
    await world.quote("dummy:RAIN.Y")
    expect(venue.calls.quotes).toBe(1)
    advance(31_000)
    const quote = await world.quote("dummy:RAIN.Y")
    expect(venue.calls.quotes).toBe(2)
    expect(quote.source).toBe("dummy:quotes")
    expect(quote.asOf).toBeInstanceOf(Date)
  })

  test("only the missing quotes of a batch are fetched", async () => {
    const { venue, world } = setup()
    await world.quote("dummy:RAIN.Y")
    const quotes = await world.quotes(["dummy:RAIN.Y", "dummy:RAIN.N"])
    expect(quotes.map((q) => q.instrumentId)).toEqual(["dummy:RAIN.Y", "dummy:RAIN.N"])
    expect(venue.calls.quotes).toBe(2)
  })

  test("positions are one snapshot per fetch, served from the store while fresh", async () => {
    const { venue, world, advance } = setup()
    const first = await world.positions(account)
    const again = await world.positions(account)
    expect(venue.calls.positions).toBe(1)
    expect(again).toEqual(first)
    advance(121_000)
    await world.positions(account)
    expect(venue.calls.positions).toBe(2)
  })

  test("fills are stored once even when the venue returns them again", async () => {
    const { world, advance } = setup()
    await world.fills(account)
    advance(121_000)
    const fills = await world.fills(account)
    expect(fills).toHaveLength(1)
    expect(fills[0]!.venueFillId).toBe("f1")
  })

  test("a resolution never changes once stored", async () => {
    const { venue, world, advance } = setup()
    await world.resolution("dummy:RAIN.Y")
    advance(10 * 3_600_000)
    const resolution = await world.resolution("dummy:RAIN.Y")
    expect(venue.calls.resolution).toBe(1)
    expect(resolution?.payout).toBe(1)
  })

  test("price history is kept for offline reads", async () => {
    const { world } = setup()
    const range = { from: new Date("2026-01-01T00:00:00Z"), to: new Date("2026-01-02T00:00:00Z") }
    const fetched = await world.history("dummy:RAIN.Y", range, "1h")
    expect(world.storedHistory("dummy:RAIN.Y", range, "1h")).toEqual(fetched)
  })
})

describe("tickers", () => {
  test("search assigns a short ticker per outcome", async () => {
    const { world } = setup()
    const found = await world.search("rain")
    expect(found.map((i) => i.ticker).sort()).toEqual(["RAIN-TMRW-JAN26.N", "RAIN-TMRW-JAN26.Y"])
  })

  test("a bare base resolves to YES; a suffix picks the outcome", async () => {
    const { world } = setup()
    await world.search("rain")
    expect(world.resolve("RAIN-TMRW-JAN26")).toBe("dummy:RAIN.Y")
    expect(world.resolve("rain-tmrw-jan26.n")).toBe("dummy:RAIN.N")
    expect(world.resolve("NOPE")).toBeUndefined()
  })

  test("tickers stay the same when the venue edits a title", async () => {
    const { venue, world } = setup()
    await world.search("rain")
    venue.title = "Will it rain heavily tomorrow in the city?"
    const found = await world.search("rain")
    expect(found.map((i) => i.ticker).sort()).toEqual(["RAIN-TMRW-JAN26.N", "RAIN-TMRW-JAN26.Y"])
  })

  test("two events with the same title get different tickers", async () => {
    const { venue, world } = setup()
    venue.copies = 1
    const found = await world.search("rain")
    expect(new Set(found.map((i) => i.ticker))).toEqual(
      new Set(["RAIN-TMRW-JAN26.Y", "RAIN-TMRW-JAN26.N", "RAIN-TMRW-JAN26-2.Y", "RAIN-TMRW-JAN26-2.N"]),
    )
  })

  test("aliases win over generated tickers", async () => {
    const { world } = setup()
    await world.search("rain")
    world.alias("wet", "RAIN-TMRW-JAN26.N")
    expect(world.resolve("WET")).toBe("dummy:RAIN.N")
    expect(() => world.alias("x", "UNKNOWN")).toThrow()
  })

  test("find searches stored names and tickers without calling the venue", async () => {
    const { venue, world } = setup()
    await world.search("rain")
    expect(world.find("rain yes").map((i) => i.ticker)).toEqual(["RAIN-TMRW-JAN26.Y"])
    expect(world.find("tmrw").length).toBe(2)
    expect(venue.calls.search).toBe(1)
  })

  test("base, outcome code and clash rules", () => {
    expect(tickerBase("Will the Fed cut rates in March 2026?", "2026-03-18T00:00:00Z")).toBe("FED-CUT-RATES-MAR26")
    expect(tickerBase("Oklahoma State vs. Arizona State", "2026-11-22T03:15:00Z")).toBe("OKLH-STATE-ARZN-NOV26")
    expect(tickerBase("?!")).toBe("MKT")
    expect(outcomeCode("Yes")).toBe("Y")
    expect(outcomeCode("no")).toBe("N")
    expect(outcomeCode("Arizona State")).toBe("ARIZ")
    expect(outcomeCode(undefined)).toBe("O")
    expect(freeBase("A", (c) => ["A", "A-2"].includes(c))).toBe("A-3")
  })
})
