import { describe, expect, test } from "bun:test"
import { DummyVenue, type Resolution } from "@aryabhata/venue-sdk"
import { takerFee, World } from "../src"

class SettlingVenue extends DummyVenue {
  resolved = false
  override async resolution(id: string): Promise<Resolution | null> {
    if (!this.resolved) return null
    const at = new Date("2026-01-02T06:00:00Z")
    return { instrumentId: id, outcome: "Yes", payout: id.endsWith(".Y") ? 1 : 0, resolvedAt: at, asOf: at, source: "dummy:resolution" }
  }
}

function setup(cash = 1_000) {
  const venue = new SettlingVenue()
  const clock = { now: new Date("2026-01-01T12:00:00Z") }
  const world = new World({ path: ":memory:", venues: [venue], now: () => clock.now, freshness: { quote: 0, book: 0 } })
  world.paper.reset(cash)
  return { world, paper: world.paper, venue, clock }
}

describe("paper orders", () => {
  test("a buy walks the live book level by level; cash and the position follow", async () => {
    const { paper } = setup(10_000)
    const order = await paper.place({ instrumentId: "dummy:RAIN.Y", side: "buy", shares: 600, by: "trader" })
    // 400 at 43¢, then 200 at 44¢.
    expect(order).toMatchObject({ shares: 600, notional: 260, fee: 0, mid: 0.42, cashAfter: 9_740 })
    expect(order.avgPrice).toBeCloseTo(0.4333, 4)
    expect(order.slippage).toBeCloseTo(0.0133, 4)
    const book = await paper.book()
    expect(book.cash).toBeCloseTo(9_740)
    expect(book.positions).toEqual([expect.objectContaining({ ticker: "RAIN-TMRW-JAN26.Y", shares: 600, mark: 0.42, value: 252 })])
    expect(book.equity).toBeCloseTo(9_992)
  })

  test("dollars buy as many shares as that money reaches; a sell with no size closes the position", async () => {
    const { paper } = setup(10_000)
    const bought = await paper.place({ instrumentId: "dummy:RAIN.Y", side: "buy", usd: 86, by: "trader" })
    expect(bought.shares).toBe(200)
    const sold = await paper.place({ instrumentId: "dummy:RAIN.Y", side: "sell", by: "trader" })
    expect(sold).toMatchObject({ shares: 200, notional: 82 })
    expect((await paper.book()).positions).toEqual([])
    expect((await paper.book()).cash).toBeCloseTo(9_996)
  })

  test("orders the book or the account cannot take are refused with the reason", async () => {
    const { paper } = setup(100)
    expect(paper.preview({ instrumentId: "dummy:RAIN.Y", side: "buy", shares: 5_000 })).rejects.toThrow("the book only has 1300 shares")
    expect(paper.preview({ instrumentId: "dummy:RAIN.Y", side: "buy", shares: 300 })).rejects.toThrow("you have $100.00 of paper cash")
    expect(paper.preview({ instrumentId: "dummy:RAIN.Y", side: "sell", shares: 10 })).rejects.toThrow("you hold no paper shares")
  })

  test("a resolved market settles into cash", async () => {
    const { paper, venue, clock } = setup(1_000)
    await paper.place({ instrumentId: "dummy:RAIN.Y", side: "buy", shares: 100, by: "trader" })
    venue.resolved = true
    clock.now = new Date("2026-01-03T00:00:00Z")
    const book = await paper.book()
    expect(book.positions[0]!.settled).toEqual({ payout: 1, value: 100 })
    expect(book.cash).toBeCloseTo(1_000 - 43 + 100)
    expect(book.equity).toBeCloseTo(1_057)
  })

  test("orders are never changed; a reset starts a fresh account", async () => {
    const { world, paper } = setup(1_000)
    await paper.place({ instrumentId: "dummy:RAIN.Y", side: "buy", shares: 10, by: "trader" })
    const db = (world as unknown as { db: import("bun:sqlite").Database }).db
    expect(() => db.run("delete from paper_order")).toThrow("append-only")
    paper.reset(5_000)
    expect(await paper.book()).toMatchObject({ cash: 5_000, positions: [] })
  })
})

describe("risk limits", () => {
  test("a buy over the event limit is blocked unless overridden", async () => {
    const { paper } = setup(1_000)
    const preview = await paper.preview({ instrumentId: "dummy:RAIN.Y", side: "buy", shares: 600 })
    expect(preview.breaches).toEqual([{ rule: "event", message: "26% of your book on one event (limit 25%)" }])
    expect(paper.place({ instrumentId: "dummy:RAIN.Y", side: "buy", shares: 600, by: "desk" })).rejects.toThrow("blocked by your limits")
    expect((await paper.place({ instrumentId: "dummy:RAIN.Y", side: "buy", shares: 600, override: true, by: "trader" })).shares).toBe(600)
    paper.setLimit("event", 0.5)
    expect((await paper.preview({ instrumentId: "dummy:RAIN.Y", side: "buy", shares: 10 })).breaches).toEqual([])
  })

  test("buying above your own forecast is flagged, also through the other side's forecast", async () => {
    const { world, paper } = setup(10_000)
    await world.views.forecast({ target: "dummy:RAIN.N", probability: 0.6 })
    const preview = await paper.preview({ instrumentId: "dummy:RAIN.Y", side: "buy", shares: 10 })
    expect(preview.breaches).toEqual([{ rule: "above_forecast", message: "paying 43.0¢ for something you put at 40%" }])
  })

  test("the daily loss stop", async () => {
    const { paper, clock } = setup(1_000)
    paper.setLimit("event", 1)
    await paper.place({ instrumentId: "dummy:RAIN.Y", side: "buy", shares: 1_300, by: "trader" })
    clock.now = new Date("2026-01-01T13:00:00Z")
    paper.setLimit("day_loss", 0.001)
    // Bought at about 43.7¢ on average, marked at 42¢: the day is down more than 0.1%.
    expect((await paper.preview({ instrumentId: "dummy:RAIN.N", side: "buy", shares: 1 })).breaches.map((b) => b.rule)).toContain("day_loss")
  })
})

test("the taker fee follows the venue's schedule", () => {
  expect(takerFee({ feeSchedule: { rate: 0.05, exponent: 1 } }, 0.5, 100)).toBeCloseTo(1.25)
  expect(takerFee({ feeSchedule: { rate: 0.05, exponent: 1 }, feesEnabled: false }, 0.5, 100)).toBe(0)
  expect(takerFee({}, 0.5, 100)).toBe(0)
})
