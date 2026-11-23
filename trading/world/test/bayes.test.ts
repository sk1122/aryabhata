import { describe, expect, test } from "bun:test"
import { mkdtempSync } from "fs"
import os from "os"
import path from "path"
import { DummyVenue, type Instrument, type Quote } from "@aryabhata/venue-sdk"
import { beliefs, combine, logit, propagated, sigmoid } from "../src/bayes"
import { World } from "../src"
import { blend, current } from "../src/views"

describe("bayes maths", () => {
  test("two suppressing links make a promoting path, damped by its length", () => {
    expect(propagated(1, [0.5])).toBeCloseTo(0.5)
    expect(propagated(1, [-0.5, -0.5])).toBeCloseTo(0.25 * Math.exp(-Math.LN2 / 2))
  })

  test("agreeing reports count with diminishing returns, each side on its own", () => {
    expect(combine([1, 1, 1])).toBeCloseTo(1 + 1 / 2 + 1 / 3)
    expect(combine([1, -0.5, 0.5])).toBeCloseTo(1 + 0.25 - 0.5)
  })

  test("information reaching a node by two routes counts once, at its stronger route", () => {
    const result = beliefs(
      [{ id: "a", prior: 0 }, { id: "b", prior: 0 }, { id: "c", prior: 0 }],
      [
        { from: "a", to: "b", weight: 0.9 },
        { from: "b", to: "c", weight: 0.9 },
        { from: "a", to: "c", weight: 0.2 },
      ],
      [{ key: "report", node: "a", value: 1, label: "report" }],
    )
    const c = result.get("c")!
    expect(c.contributions).toHaveLength(1)
    expect(c.contributions[0]!.value).toBeCloseTo(propagated(1, [0.9, 0.9]))
    expect(c.contributions[0]!.via).toEqual(["a", "b"])
    expect(result.get("a")!.q).toBeCloseTo(sigmoid(1))
  })

  test("a node with nothing on it stays at its prior", () => {
    expect(beliefs([{ id: "a", prior: logit(0.3) }], [], []).get("a")!.q).toBeCloseTo(0.3)
  })
})

/** Three binary markets, priced 10%, 30% and 50%. */
class MarketsVenue extends DummyVenue {
  private readonly markets: Instrument[] = (["MAR", "JUN", "SEP"] as const).flatMap((month) =>
    (["Yes", "No"] as const).map((outcome) => ({
      id: `dummy:${month}-${outcome}`,
      venue: "dummy",
      type: "outcome",
      symbol: `${month}-${outcome}`,
      name: `Fed cut by ${month}? — ${outcome}`,
      quoteCurrency: "USD",
      eventId: `dummy:event-${month}`,
      outcome,
      terms: { question: `Fed cut by ${month}?` },
      active: true,
    })),
  )
  private readonly yes: Record<string, number> = { MAR: 0.1, JUN: 0.3, SEP: 0.5 }

  override async search() {
    return this.markets
  }
  override async instrument(id: string) {
    return this.markets.find((i) => i.id === id)!
  }
  override async quotes(ids: string[]): Promise<Quote[]> {
    return ids.map((id) => {
      const [month, outcome] = id.slice(6).split("-") as [string, string]
      const price = outcome === "Yes" ? this.yes[month]! : 1 - this.yes[month]!
      return { instrumentId: id, mid: price, bid: price, ask: price, asOf: new Date(), source: "dummy:quotes" }
    })
  }
}

async function setup() {
  const now = new Date("2026-11-22T12:00:00Z")
  const world = new World({
    path: ":memory:",
    venues: [new MarketsVenue()],
    now: () => now,
    freshness: { quote: 0 },
    thesesDir: mkdtempSync(path.join(os.tmpdir(), "aryabhata-bayes-")),
  })
  await world.search("fed")
  await world.quotes(["dummy:MAR-Yes", "dummy:JUN-Yes", "dummy:SEP-Yes"])
  const ticker = (id: string) => world.storedTicker(id)!.ticker
  return { world, research: world.research, ticker }
}

describe("beliefs on the map", () => {
  test("evidence on a driver moves the markets it is linked to; evidence on a No side counts against Yes", async () => {
    const { world, research, ticker } = await setup()
    research.setPrior("A hot inflation print", 0.3, "two of the last eight prints beat consensus")
    research.link({ from: "A hot inflation print", to: ticker("dummy:MAR-Yes"), effect: "lowers", strength: "strong", weight: -0.6, why: "hot inflation delays cuts", by: "desk" })
    world.views.addEvidence({ target: "driver:a-hot-inflation-print", direction: "for", strength: "strong", summary: "Nowcast at 0.4% m/m", sourceKind: "note", addedBy: "researcher" })
    world.views.addEvidence({ target: "dummy:JUN-No", direction: "for", strength: "medium", summary: "Two officials against a June cut", sourceKind: "note", addedBy: "researcher" })

    const all = research.beliefs()
    const driver = all.get("driver:a-hot-inflation-print")!
    expect(driver.prior).toBe(0.3)
    expect(driver.q).toBeGreaterThan(0.3)
    const mar = all.get("dummy:event-MAR")!
    expect(mar.market).toBe(0.1)
    expect(mar.q).toBeLessThan(0.1)
    expect(mar.contributions[0]!.via).toEqual(["A hot inflation print"])
    expect(all.get("dummy:event-JUN")!.q).toBeLessThan(0.3)
  })

  test("the desk's forecast flows downstream without counting the evidence it already used twice", async () => {
    const { world, research, ticker } = await setup()
    research.link({ from: ticker("dummy:JUN-Yes"), to: ticker("dummy:SEP-Yes"), effect: "raises", strength: "strong", why: "a June cut makes September likelier", by: "desk" })
    await world.views.addDeskForecast({ target: "dummy:JUN-Yes", probability: 0.5, rationale: "softer data" })

    // The desk's own 50% is blended two parts market (30%) to one part own: 36.7%.
    const recorded = world.views.deskForecasts("dummy:JUN-Yes").at(-1)!
    expect(recorded.own).toBe(0.5)
    expect(recorded.probability).toBeCloseTo(1.1 / 3)
    const all = research.beliefs()
    expect(all.get("dummy:event-JUN")!.q).toBeCloseTo(1.1 / 3)
    const sep = all.get("dummy:event-SEP")!
    expect(sep.q).toBeGreaterThan(0.5)
    expect(sep.contributions[0]!.label).toBe("Desk forecast 37%")
    expect(world.views.deskForecasts("dummy:JUN-Yes").at(-1)!.blendAlt).toBeCloseTo(0.34)
  })

  test("near certainty the desk defers to the market", () => {
    expect(blend(0.5, 0.97)).toBe(0.97)
    expect(blend(0.9, 0.02)).toBe(0.02)
  })

  test("a search that found nothing moves nothing", async () => {
    const { world, research } = await setup()
    world.views.addEvidence({ target: "dummy:MAR-Yes", direction: "against", strength: "strong", kind: "not_found", summary: "No report of a cut debate", sourceKind: "note", addedBy: "researcher" })
    expect(research.beliefs().get("dummy:event-MAR")?.q ?? 0.1).toBeCloseTo(0.1)
  })
})

describe("forecasts on news the market has not priced", () => {
  const forecast = (own: number, from: number) => ({
    id: 1,
    target: "x",
    probability: own,
    own,
    unpriced: 7,
    unpricedFrom: from,
    rationale: "r",
    createdAt: new Date("2026-11-23T12:00:00Z"),
  })

  test("the desk's view stands until the market moves 30% of the way to it, then the blend returns", () => {
    const f = forecast(0.9, 0.3)
    const soon = new Date("2026-11-23T13:00:00Z")
    expect(current(f, 0.35, soon)).toBe(0.9)
    expect(current(f, 0.5, soon)).toBeCloseTo(blend(0.9, 0.5))
  })

  test("it lapses after a day even if the market never moves", () => {
    expect(current(forecast(0.9, 0.3), 0.3, new Date("2026-11-24T13:00:00Z"))).toBeCloseTo(blend(0.9, 0.3))
  })
})

describe("blending only against a real price", () => {
  /** A book 26¢ bid, 75¢ ask: its 50.5¢ mid is the midpoint of two quotes, not a belief. */
  class WideVenue extends MarketsVenue {
    override async quotes(ids: string[]): Promise<Quote[]> {
      return ids.map((id) => ({ instrumentId: id, bid: 0.26, ask: 0.75, mid: 0.505, asOf: new Date(), source: "dummy:quotes" }))
    }
  }

  test("on a wide book the desk's own view is recorded, with no 4:1 blend beside it", async () => {
    const world = new World({ path: ":memory:", venues: [new WideVenue()], thesesDir: mkdtempSync(path.join(os.tmpdir(), "aryabhata-wide-")) })
    await world.search("fed")
    const recorded = await world.views.addDeskForecast({ target: "dummy:MAR-Yes", probability: 0.2, rationale: "wide book" })
    expect(recorded.probability).toBe(0.2)
    expect(recorded.blendAlt).toBeUndefined()
  })
})

describe("forecast and belief", () => {
  test("a belief is a direction kept beside the forecast; on the No ticker it is the opposite belief about Yes", async () => {
    const { world, research } = await setup()
    await world.views.addDeskForecast({ target: "dummy:JUN-No", probability: 0.9, rationale: "convinced", belief: "yes" })
    const recorded = world.views.deskForecasts("dummy:JUN-No").at(-1)!
    expect(recorded.belief).toBe("yes")
    const jun = research.beliefs().get("dummy:event-JUN")!
    expect(jun.belief).toBe("no")
    expect(jun.own).toBeCloseTo(0.1)
  })
})
