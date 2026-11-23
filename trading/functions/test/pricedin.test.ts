import { describe, expect, test } from "bun:test"
import { DummyVenue, type Candle, type Interval, type Range } from "@aryabhata/venue-sdk"
import { World } from "@aryabhata/world"
import { defaultRegistry, runCommand, type PricedInData } from "../src"

const NEWS = new Date("2026-11-20T15:00:00Z").getTime()
const MINUTE = 60_000

/** 30¢ for days, a leak lifts it to 50¢ half an hour before the news, the news takes it to 90¢. */
class NewsVenue extends DummyVenue {
  override async history(_id: string, range: Range, interval: Interval): Promise<Candle[]> {
    const step = interval === "1m" ? MINUTE : 60 * MINUTE
    const price = (t: number) => (t < NEWS - 30 * MINUTE ? 0.3 : t < NEWS + 10 * MINUTE ? 0.5 : 0.9)
    const times = Array.from({ length: Math.floor((range.to.getTime() - range.from.getTime()) / step) + 1 }, (_, n) => range.from.getTime() + n * step)
    return times.map((t) => ({ time: new Date(t), open: price(t), high: price(t), low: price(t), close: price(t) }))
  }
}

describe("priced in?", () => {
  test("a third of the move came before the news: partly priced in, with both jumps listed", async () => {
    const world = new World({ path: ":memory:", venues: [new NewsVenue()] })
    await runCommand(defaultRegistry(), world, { name: "search", input: "rain" })
    const result = await runCommand(defaultRegistry(), world, { name: "pricedin", input: "RAIN-TMRW-JAN26.Y 2026-11-20T15:00Z" })
    const data = result.data as PricedInData
    expect(data.share).toBeCloseTo((0.5 - 0.3) / (0.9 - 0.3))
    expect(data.verdict).toBe("partly priced in")
    expect(data.moves.map((m) => Math.round(m.move * 100))).toEqual([20, 40])
    expect(world.research.latestPricedIn("dummy:RAIN.Y")).toMatchObject({ yesAtNews: 0.5, verdict: "partly priced in" })
  })

  test("a news time in the future is refused", async () => {
    const world = new World({ path: ":memory:", venues: [new NewsVenue()] })
    await runCommand(defaultRegistry(), world, { name: "search", input: "rain" })
    await expect(runCommand(defaultRegistry(), world, { name: "pricedin", input: "RAIN-TMRW-JAN26.Y 2099-01-01T00:00Z" })).rejects.toThrow("future")
  })
})
