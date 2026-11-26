import { describe, expect, test } from "bun:test"
import { DummyVenue } from "@aryabhata/venue-sdk"
import { World } from "@aryabhata/world"
import { blockArea, brailleArea, brailleChart, defaultRegistry, downsample, fill, FnError, runCommand, timeTicks } from "../src"

const registry = defaultRegistry()
const setup = () => new World({ path: ":memory:", venues: [new DummyVenue()] })
const run = (world: World, name: string, input?: string, sessionID = "ses_1") =>
  runCommand(registry, world, { name, input, sessionID })

describe("commands", () => {
  test("/search lists events with their markets and YES prices", async () => {
    const world = setup()
    const result = await run(world, "search", "rain")
    expect(result.fn).toBe("search")
    expect((result.data as { groups: unknown[] }).groups).toEqual([
      expect.objectContaining({
        title: "Will it rain tomorrow?",
        ticker: "RAIN-TMRW-JAN26.Y",
        rows: [expect.objectContaining({ ticker: "RAIN-TMRW-JAN26.Y", mid: 0.42 })],
      }),
    ])
    expect(result.text).toContain("RAIN-TMRW-JAN26.Y  YES 42.0¢  Will it rain tomorrow?")
  })

  test("a ticker focuses the chat; later commands without one use the focus", async () => {
    const world = setup()
    await run(world, "search", "rain")
    const market = await run(world, "market", "RAIN-TMRW-JAN26.N")
    expect(market.focus).toBe("dummy:RAIN.N")
    const chart = await run(world, "chart", "1d")
    expect(chart.focus).toBe("dummy:RAIN.N")
    expect(chart.title).toBe("RAIN-TMRW-JAN26.N · 1d")
    // Another chat has its own focus.
    await expect(run(world, "chart", "1d", "ses_2")).rejects.toThrow("Pick a market first")
  })

  test("unknown tickers and bad arguments are trader-fixable errors", async () => {
    const world = setup()
    await run(world, "search", "rain")
    await expect(run(world, "market", "NOPE")).rejects.toBeInstanceOf(FnError)
    await run(world, "market", "RAIN-TMRW-JAN26")
    await expect(run(world, "market", "NOPE")).rejects.toThrow("No market called “NOPE”")
    await expect(run(world, "chart", "RAIN-TMRW-JAN26 5y")).rejects.toThrow("Chart range is one of")
    await expect(run(world, "book", "RAIN-TMRW-JAN26 -3")).rejects.toThrow("Size is a number of shares")
    await expect(run(world, "search", "")).rejects.toThrow("Type what to look for")
    await expect(run(world, "nope")).rejects.toThrow("There is no /nope command")
  })

  test("/market gives the rules, the price and the other outcomes", async () => {
    const world = setup()
    await run(world, "search", "rain")
    const result = await run(world, "market", "RAIN-TMRW-JAN26")
    expect(result.text).toContain("bid 41.0¢, ask 43.0¢, mid 42.0¢")
    expect(result.text).toContain("RAIN-TMRW-JAN26.N 58.0¢")
    expect(result.text).toContain("Resolution rules: Yes if the dummy weather station")
  })

  test("/book with a size walks the book", async () => {
    const world = setup()
    await run(world, "search", "rain")
    const result = await run(world, "book", "RAIN-TMRW-JAN26 1000")
    const data = result.data as { buy: { avgPrice: number; complete: boolean } }
    expect(data.buy.avgPrice).toBeCloseTo((400 * 0.43 + 600 * 0.44) / 1000, 10)
    expect(data.buy.complete).toBe(true)
    expect(result.text).toContain("Buy 1,000 shares at avg 43.6¢")
    expect(result.text).toContain("Best 5 ask levels of 2: 43.0¢ × 400 shares ($172.00)")
    expect(result.text).toContain("Within 1.0¢ of the best price, every level counted: bids 1,700 shares ($685.00), asks 1,300 shares ($568.00).")
  })

  test("/portfolio totals positions across accounts", async () => {
    const world = setup()
    expect((await run(world, "portfolio")).text).toContain("/account add")
    world.addAccount({ venue: "dummy", ref: "acct-1", label: "main" })
    const result = await run(world, "portfolio")
    expect(result.data).toMatchObject({ totalValueUsd: 42, totalPnlUsd: 7, accounts: 1 })
    expect(result.text).toContain("value $42.00, unrealized P&L +$7.00")
  })

  test("/account adds and removes wallets by address only", async () => {
    const world = setup()
    const address = "0xdfed93dc6db8ef9f5236729ea6c1bb70d77b30a2"
    await expect(run(world, "account", "add 0x123")).rejects.toThrow("40 more characters")
    expect((await run(world, "account", `add ${address} test`)).notice).toBe("Account added 0xdfed…30a2")
    expect(world.accounts()).toEqual([{ venue: "polymarket", ref: address, label: "test" }])
    await run(world, "account", `remove ${address}`)
    expect(world.accounts()).toEqual([])
  })

  test("/alias names a market", async () => {
    const world = setup()
    await run(world, "search", "rain")
    expect((await run(world, "alias", "RAIN-TMRW-JAN26.N dry")).notice).toBe("DRY → RAIN-TMRW-JAN26.N")
    expect((await run(world, "market", "dry")).focus).toBe("dummy:RAIN.N")
  })

  test("tool names are unique", () => {
    const names = registry.tools().map((fn) => fn.tool!.name)
    expect(new Set(names).size).toBe(names.length)
  })
})

describe("math", () => {
  test("fill reports a partial fill when the book is thin", () => {
    const result = fill([{ price: 0.5, size: 10 }], 25)
    expect(result).toMatchObject({ filled: 10, complete: false, avgPrice: 0.5, worstPrice: 0.5, costUsd: 5 })
    expect(fill([], 5).avgPrice).toBeUndefined()
  })

  test("downsample keeps both ends", () => {
    const points = Array.from({ length: 1000 }, (_, i) => i)
    const kept = downsample(points, 10)
    expect(kept).toHaveLength(10)
    expect(kept[0]).toBe(0)
    expect(kept.at(-1)).toBe(999)
  })

  test("brailleChart draws a rising line bottom-left to top-right", () => {
    const tall = brailleChart([0, 0.5, 1], 4, 2)
    expect(tall).toHaveLength(2)
    expect(tall.every((row) => [...row].length === 4)).toBe(true)
    // The first column's dot is on the bottom row, the last column's on the top row.
    expect(tall[1]![0]).not.toBe("⠀")
    expect(tall[0]![3]).not.toBe("⠀")
    expect(brailleChart([], 3, 1)).toEqual(["   "])
  })
  test("brailleArea fills every column down to the floor", () => {
    const rows = brailleArea([0, 1], 4, 2)
    // The bottom row is solid under the whole line; the top-right cell holds the peak.
    expect([...rows[1]!].every((cell) => cell !== "\u2800")).toBe(true)
    expect(rows[0]![3]).not.toBe("\u2800")
    expect(brailleArea([0.5, 0.5], 3, 2)[1]).toBe("⣿⣿⣿")
  })

  test("timeTicks spreads labels across the axis without overflowing", () => {
    const times = [0, 1, 2, 3, 4].map((d) => new Date(Date.UTC(2026, 10, 15 + d)))
    const line = timeTicks(times, 30, 3, (d) => `Nov ${d.getUTCDate()}`)
    expect(line).toHaveLength(30)
    expect(line.startsWith("Nov 15")).toBe(true)
    expect(line.trimEnd().endsWith("Nov 19")).toBe(true)
    expect(line).toContain("Nov 17")
  })
  test("blockArea is solid below the line, with a partial block on top", () => {
    const rows = blockArea([0, 1], 2, 2, { min: 0, max: 1 })
    // Left column at the floor: a sliver; right column at the top: full height.
    expect(rows).toEqual([" █", "▁█"])
    expect(blockArea([], 3, 1)).toEqual(["   "])
  })
})

describe("search filters", () => {
  test("#tags and --closed are read off the words", async () => {
    const { filtersOf } = await import("../src/research")
    expect(filtersOf(["gold", "#commodities", "hit", "--closed"])).toEqual({ words: ["gold", "hit"], closed: true, tags: ["commodities"] })
    expect(filtersOf(["fed", "cut"])).toEqual({ words: ["fed", "cut"], closed: false, tags: [] })
  })
})
