import { describe, expect, test } from "bun:test"
import { DummyVenue } from "@aryabhata/venue-sdk"
import { World } from "@aryabhata/world"
import { defaultRegistry, type OrderData, type PaperData, type RiskData, runCommand } from "../src"

const registry = defaultRegistry()
const setup = () => new World({ path: ":memory:", venues: [new DummyVenue()] })
const run = (world: World, name: string, input?: string) => runCommand(registry, world, { name, input, sessionID: "s" })

describe("paper commands", () => {
  test("/buy previews against the book; with place it fills; /paper shows the position", async () => {
    const world = setup()
    await run(world, "search", "rain")
    await run(world, "market", "RAIN-TMRW-JAN26.Y")
    const preview = await run(world, "buy", "200")
    expect(preview.data).toMatchObject({ ticker: "RAIN-TMRW-JAN26.Y", side: "buy", shares: 200, avgPrice: 0.43, placed: false, breaches: [] })
    expect(preview.text).toContain("Paper order: buy 200 RAIN-TMRW-JAN26.Y at 43.0¢ average")
    expect(preview.text).toContain("Most it can lose: $86.00. Paper cash after: $9,914.00.")
    expect((await world.paper.book()).positions).toEqual([])

    const placed = await run(world, "buy", "200 place")
    expect((placed.data as OrderData).placed).toBe(true)
    const book = (await run(world, "paper")).data as PaperData
    expect(book.positions).toEqual([expect.objectContaining({ ticker: "RAIN-TMRW-JAN26.Y", shares: 200, settled: false })])
    expect(book.orders[0]).toMatchObject({ side: "buy", shares: 200, by: "trader" })
  })

  test("a breach blocks place until override; /risk shows exposure and sets limits", async () => {
    const world = setup()
    await run(world, "search", "rain")
    await run(world, "market", "RAIN-TMRW-JAN26.Y")
    await run(world, "paper", "reset 1000")
    const preview = (await run(world, "buy", "$300")).data as OrderData
    expect(preview.breaches.map((b) => b.rule)).toEqual(["event"])
    expect(run(world, "buy", "$300 place")).rejects.toThrow("blocked by your limits")
    await run(world, "buy", "$300 place override")
    const risk = (await run(world, "risk")).data as RiskData
    expect(risk.events).toEqual([expect.objectContaining({ title: "RAIN-TMRW-JAN26.Y", tickers: ["RAIN-TMRW-JAN26.Y"] })])
    expect(risk.worst?.title).toBe("RAIN-TMRW-JAN26.Y")
    expect(((await run(world, "risk", "set event 40%")).data as RiskData).limits.event).toBe(0.4)
    expect(run(world, "risk", "set nonsense 4")).rejects.toThrow("Use /risk set")
  })

  test("/sell with no size closes the position; selling what you don't hold is refused", async () => {
    const world = setup()
    await run(world, "search", "rain")
    await run(world, "market", "RAIN-TMRW-JAN26.Y")
    expect(run(world, "sell", "")).rejects.toThrow("you hold no paper shares")
    await run(world, "buy", "100 place")
    expect(((await run(world, "sell", "place")).data as OrderData).shares).toBe(100)
    expect(((await run(world, "paper")).data as PaperData).positions).toEqual([])
  })
})
