import { describe, expect, test } from "bun:test"
import { mkdtempSync } from "fs"
import os from "os"
import path from "path"
import { DummyVenue } from "@aryabhata/venue-sdk"
import { World } from "@aryabhata/world"
import { defaultRegistry, FnError, parseProbability, runCommand, type ThesisCardData } from "../src"

const registry = defaultRegistry()
const setup = async () => {
  const world = new World({
    path: ":memory:",
    venues: [new DummyVenue()],
    thesesDir: mkdtempSync(path.join(os.tmpdir(), "aryabhata-fn-views-")),
  })
  await runCommand(registry, world, { name: "search", input: "rain", sessionID: "s" })
  return world
}
const run = (world: World, name: string, input?: string) => runCommand(registry, world, { name, input, sessionID: "s" })

describe("view commands", () => {
  test("probabilities parse as percentages or fractions", () => {
    expect(parseProbability("62")).toBe(0.62)
    expect(parseProbability("62%")).toBe(0.62)
    expect(parseProbability("0.62")).toBe(0.62)
    expect(parseProbability("150")).toBeUndefined()
    expect(parseProbability("abc")).toBeUndefined()
  })

  test("/forecast records your number against the market's and focuses the market", async () => {
    const world = await setup()
    const result = await run(world, "forecast", "RAIN-TMRW-JAN26 62 cold front")
    expect(result.notice).toBe("You: 62% on RAIN-TMRW-JAN26.Y vs market 42.0¢ (+20.0 pts)")
    expect(result.focus).toBe("dummy:RAIN.Y")
    // A number alone applies to the market in focus, not a ticker called "55".
    expect((await run(world, "forecast", "55")).notice).toContain("You: 55%")
    expect(world.views.forecasts("dummy:RAIN.Y").map((f) => f.probability)).toEqual([0.62, 0.55])
    await expect(run(world, "forecast", "RAIN-TMRW-JAN26 lots")).rejects.toThrow("percentage")
  })

  test("/view shows your forecasts, theses and evidence for a market", async () => {
    const world = await setup()
    await run(world, "forecast", "RAIN-TMRW-JAN26 62")
    await run(world, "thesis", "new Wet January | wetter than priced")
    await run(world, "claim", "wet-january A storm by the 3rd RAIN-TMRW-JAN26")
    await run(world, "evidence", "add wet-january/c1 for Model shows a front https://example.com/forecast/jan")
    const result = await run(world, "view", "RAIN-TMRW-JAN26")
    expect(result.text).toContain("Forecasts: 62%")
    expect(result.text).toContain("In theses: Wet January (wet-january, active)")
    expect(result.text).toContain("[for, medium] Model shows a front")
  })

  test("/thesis creates, lists, shows and closes theses", async () => {
    const world = await setup()
    const created = await run(world, "thesis", "new Wet January | wetter than priced")
    expect(created.notice).toBe("New thesis Wet January")
    await run(world, "claim", "wet-january A storm by the 3rd RAIN-TMRW-JAN26.N")
    const card = (await run(world, "thesis", "wet-january")).data as ThesisCardData
    expect(card.claims).toEqual([expect.objectContaining({ text: "A storm by the 3rd", ticker: "RAIN-TMRW-JAN26.N" })])
    expect(card.markets.map((m) => m.ticker)).toEqual(["RAIN-TMRW-JAN26.N"])
    expect((await run(world, "thesis")).text).toContain("wet-january [active] Wet January")
    expect(((await run(world, "thesis", "close wet-january")).data as ThesisCardData).status).toBe("closed")
    await expect(run(world, "thesis", "nope")).rejects.toBeInstanceOf(FnError)
    await expect(run(world, "thesis", "new only a title")).rejects.toThrow("|")
  })

  test("/custom creates your own events, which you can forecast and resolve", async () => {
    const world = await setup()
    expect((await run(world, "custom", "new BTC above 120k | Coinbase close on Mar 31 above 120000")).notice).toBe(
      "New event U:BTC-ABOVE-120K",
    )
    expect((await run(world, "forecast", "U:BTC-ABOVE-120K 30")).notice).toBe("You: 30% on U:BTC-ABOVE-120K")
    expect((await run(world, "custom", "resolve U:BTC-ABOVE-120K no")).notice).toBe("U:BTC-ABOVE-120K resolved NO")
    const record = await run(world, "record")
    expect(record.data).toMatchObject({ count: 1, pending: 0 })
    expect(record.text).toContain("Brier 0.090")
  })
})
