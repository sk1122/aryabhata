/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import type { Result } from "@aryabhata/functions"
import { parseThemeDocument, resolveThemeDocument } from "@opencode/theme/tui"
import { testRender } from "@opentui/solid"
import opencode from "../../../packages/tui/src/theme/assets/v2/opencode.json" with { type: "json" }
import { Widget } from "../src/widgets"

const theme = resolveThemeDocument(parseThemeDocument(opencode), "dark")

async function draw(result: Result, width: number) {
  const app = await testRender(
    () => <Widget result={result} width={width} height={36} theme={theme} act={{ run: () => {} }} />,
    { width, height: 40 },
  )
  await app.renderOnce()
  const frame = app.captureCharFrame()
  app.renderer.destroy()
  return frame
}

const asOf = "2026-11-22T06:50:00.000Z"

const chart: Result = {
  fn: "chart",
  title: "FED-CUT-MAR26.Y · 1w",
  notice: "",
  text: "",
  data: {
    ticker: "FED-CUT-MAR26.Y",
    name: "Fed cut?",
    range: "1w",
    points: [0.41, 0.42, 0.45, 0.44, 0.47].map((p, i) => ({ t: new Date(Date.UTC(2026, 10, 15 + i)).toISOString(), p })),
    open: 0.41,
    last: 0.47,
    high: 0.47,
    low: 0.41,
    asOf,
  },
}

const book: Result = {
  fn: "book",
  title: "FED-CUT-MAR26.Y book",
  notice: "",
  text: "",
  data: {
    ticker: "FED-CUT-MAR26.Y",
    bids: [
      { price: 0.46, size: 1200 },
      { price: 0.45, size: 300 },
    ],
    asks: [
      { price: 0.48, size: 500 },
      { price: 0.49, size: 2500 },
    ],
    mid: 0.47,
    spread: 0.02,
    size: 1000,
    buy: { filled: 1000, complete: true, avgPrice: 0.485, worstPrice: 0.49, costUsd: 485 },
    sell: { filled: 1000, complete: true, avgPrice: 0.458, worstPrice: 0.45, costUsd: 458 },
    asOf,
    source: "polymarket:clob/book",
  },
}

const portfolio: Result = {
  fn: "portfolio",
  title: "Portfolio",
  notice: "",
  text: "",
  data: {
    rows: [{ account: "main", ticker: "FED-CUT-MAR26.Y", name: "Fed cut? — Yes", size: 2100, avgEntry: 0.41, mark: 0.47, valueUsd: 987, pnlUsd: 126 }],
    totalValueUsd: 987,
    totalPnlUsd: 126,
    accounts: 1,
    asOf,
  },
}

const search: Result = {
  fn: "search",
  title: "Search “fed”",
  notice: "",
  text: "",
  data: {
    query: "fed",
    groups: [
      {
        id: "polymarket:group:1",
        title: "Fed decision in December?",
        shape: "options",
        exclusive: true,
        volume: 49_781_688,
        ticker: "FED-INCR-DEC26.Y",
        rows: [
          { ticker: "FED-INCR-DEC26.Y", label: "25 bps increase", mid: 0.895, active: true },
          { ticker: "NO-CHNG-DEC26.Y", label: "No change", mid: 0.0675, active: true },
          { ticker: "FED-DCRS-DEC26.Y", label: "25 bps decrease", mid: 0.0055, active: true },
        ],
      },
      {
        id: "polymarket:group:2",
        title: "Fed rate cut by…?",
        shape: "dates",
        exclusive: false,
        volume: 3_893_765,
        ticker: "FED-CUT-JAN27.Y",
        rows: [
          { ticker: "FED-CUT-JAN27.Y", label: "January Meeting", mid: 0.009, endDate: "2027-01-28T00:00:00Z", active: true },
          { ticker: "FED-CUT-JUL27.Y", label: "July Meeting", mid: 0.495, endDate: "2027-07-29T00:00:00Z", active: true },
        ],
      },
    ],
    asOf,
  },
}

const eventCard: Result = {
  fn: "event",
  title: "WTI above…?",
  notice: "",
  text: "",
  data: {
    id: "polymarket:group:3",
    title: "WTI above…?",
    shape: "numbers",
    exclusive: false,
    volume: 120_000,
    focus: "WTI-100-NOV26.Y",
    rows: [
      { ticker: "WTI-80-NOV26.Y", label: "↑ $80", mid: 0.92, active: true },
      { ticker: "WTI-100-NOV26.Y", label: "↑ $100", mid: 0.05, active: true },
    ],
    asOf,
  },
}

const map: Result = {
  fn: "map",
  title: "Map · Hormuz traffic",
  notice: "",
  text: "",
  data: {
    node: { id: "polymarket:1", kind: "market", title: "Hormuz traffic normal by Dec 31?" },
    causes: [{ id: 1, other: "US strikes on Iran", effect: "lowers", strength: "strong", why: "Strikes trigger tanker attacks.", status: "accepted", evidence: 2 }],
    effects: [{ id: 2, other: "WTI above $100 in November?", effect: "lowers", strength: "medium", why: "Open strait eases supply.", status: "proposed", evidence: 0 }],
  },
}

const explored: Result = {
  fn: "explored",
  title: "Explored",
  notice: "",
  text: "",
  data: {
    branches: [
      { id: 1, title: "Iran situation right now", state: "explored", stale: false, depth: 0 },
      { id: 2, parentId: 1, title: "Renewed Israel–US air campaign", state: "open", stale: false, depth: 1 },
      { id: 3, parentId: 1, title: "Hormuz deal by Nov 30", state: "ruled_out", reason: "Talks collapsed on Nov 20.", stale: false, depth: 1 },
      { id: 4, parentId: 1, title: "Ceasefire holds", state: "explored", stale: true, ticker: "ISRL-X-IRAN-NOV26.Y", depth: 1 },
    ],
    related: [],
  },
}

const order: Result = {
  fn: "buy",
  title: "Paper order",
  notice: "",
  text: "",
  data: {
    ticker: "FED-INCR-DEC26.Y", name: "Fed hike? — Yes", side: "buy", shares: 200, avgPrice: 0.9, notional: 180, fee: 0.9, cash: 180.9,
    mid: 0.895, slippage: 0.005, maxLoss: 180.9, cashAfter: 9_819.1, thesis: "Fed hikes in December",
    breaches: [{ rule: "event", message: "28% of your book on one event (limit 25%)" }], bookAsOf: asOf, placed: true,
  },
}

const paperBook: Result = {
  fn: "paper",
  title: "Paper book",
  notice: "",
  text: "",
  data: {
    startCash: 10_000, cash: 9_819.1, equity: 9_998, pnl: -2,
    positions: [
      { ticker: "FED-INCR-DEC26.Y", name: "Fed hike? — Yes", shares: 200, avgCost: 0.9045, mark: 0.895, value: 179, pnl: -1.9, settled: false, theses: ["Fed hikes in December"] },
    ],
    byThesis: [{ title: "Fed hikes in December", pnl: -1.9 }],
    orders: [{ ticker: "FED-INCR-DEC26.Y", side: "buy", shares: 200, price: 0.9, at: asOf, by: "desk" }],
    asOf,
  },
}

const riskView: Result = {
  fn: "risk",
  title: "Risk",
  notice: "",
  text: "",
  data: {
    equity: 9_998,
    limits: { event: 0.25, cluster: 0.5, day_loss: 0.05, above_forecast: 1 },
    events: [{ title: "Fed Decision in December?", value: 2_800, share: 0.28, tickers: ["FED-INCR-DEC26.Y"] }],
    clusters: [{ title: "2 linked markets", value: 3_400, share: 0.34, tickers: ["FED-INCR-DEC26.Y", "WTI-100-NOV26.Y"] }],
    worst: { title: "2 linked markets", value: 3_400, share: 0.34 },
    asOf,
  },
}

const settled: Result = {
  ...portfolio,
  data: {
    ...(portfolio.data as object),
    rows: [
      ...(portfolio.data as { rows: unknown[] }).rows,
      { account: "main", ticker: "GAME-X-NOV26.Y", name: "Team X wins? — Yes", status: "resolved", size: 175, avgEntry: 0.45, mark: 0, valueUsd: 0, pnlUsd: -79 },
    ],
  },
}

describe.each([80, 160])("widgets at %i columns", (width) => {
  test("chart: price and change, range buttons, filled area, price and time axes", async () => {
    const frame = await draw(chart, width)
    expect(frame).toContain("47.0¢  +6.0 pts")
    for (const range of ["1D", "1W", "1M", "ALL"]) expect(frame).toContain(` ${range} `)
    expect(frame).toContain("█")
    // Price axis in cents, padded beyond the high and low; time axis from first to last point.
    expect(frame).toMatch(/47\.6¢ /)
    expect(frame).toContain("Nov 15")
    expect(frame).toContain("Nov 19")
  })

  test("book: asks above the mid line, bids below, then the fill", async () => {
    const frame = await draw(book, width)
    const lines = frame.split("\n")
    const askRow = lines.findIndex((l) => l.includes("48.0¢"))
    const midRow = lines.findIndex((l) => l.includes("mid · spread 2.0¢"))
    const bidRow = lines.findIndex((l) => l.includes("46.0¢"))
    expect(askRow).toBeLessThan(midRow)
    expect(midRow).toBeLessThan(bidRow)
    expect(frame).toContain("Buy  1,000 at avg 48.5¢")
  })

  test("portfolio: totals, open positions by name, settled ones apart", async () => {
    const frame = await draw(settled, width)
    expect(frame).toContain("$987.00  +$126.00")
    expect(frame).toContain("Fed cut? — Yes")
    expect(frame).toContain("Settled, not yet redeemed (1)")
    const lines = frame.split("\n")
    expect(lines.findIndex((l) => l.includes("Settled"))).toBeLessThan(lines.findIndex((l) => l.includes("Team X wins?")))
  })

  test("search: one entry per event, best-traded first, with its top options or ladder ends", async () => {
    const frame = await draw(search, width)
    expect(frame.indexOf("Fed decision in December?")).toBeLessThan(frame.indexOf("Fed rate cut by"))
    expect(frame).toContain("25 bps increase 89.5¢")
    expect(frame).toContain("January Meeting 0.9¢ … July Meeting 49.5¢ (2)")
  })

  test("event card: every market as a row with a bar, the one in focus first-class", async () => {
    const frame = await draw(eventCard, width)
    expect(frame).toContain("Ladder over values")
    expect(frame).toMatch(/↑ \$80\s+█+·*\s+92\.0¢/)
    expect(frame).toMatch(/↑ \$100\s+█*·+\s+5\.0¢/)
  })

  test("map: what moves the market and what it moves, proposals dimmed", async () => {
    const frame = await draw(map, width)
    expect(frame).toContain("Moved by")
    expect(frame).toContain("← US strikes on Iran")
    expect(frame).toContain("→ WTI above $100 in November?")
    expect(frame).toContain("proposed")
  })

  test("explored: a tree with state marks, reasons and moved markets", async () => {
    const frame = await draw(explored, width)
    expect(frame).toContain("✓ Iran situation right now")
    expect(frame).toContain("  ○ Renewed Israel–US air campaign")
    expect(frame).toContain("  ✕ Hormuz deal by Nov 30")
    expect(frame).toContain("Talks collapsed on Nov 20.")
    expect(frame).toContain("· moved")
  })

  test("order: fill, cost with fee, worst case, thesis and any broken limit", async () => {
    const frame = await draw(order, width)
    expect(frame).toContain("Placed: buy 200 FED-INCR-DEC26.Y")
    expect(frame).toContain("$180.90")
    expect(frame).toContain("−$180.90")
    expect(frame).toContain("Over your limit: 28% of your book on one event (limit 25%)")
  })

  test("paper book: equity and P&L, positions with marks, P&L by thesis, who placed orders", async () => {
    const frame = await draw(paperBook, width)
    expect(frame).toContain("$9998.00".replace("9998", "9,998"))
    expect(frame).toContain("FED-INCR-DEC26.Y")
    expect(frame).toContain("By thesis")
    expect(frame).toContain("via desk")
  })

  test("risk: exposure bars against the limits and the worst case", async () => {
    const frame = await draw(riskView, width)
    expect(frame).toContain("Limits: 25% per event")
    expect(frame).toContain(width > 100 ? "Fed Decision in December?" : "Fed Decision in Dec")
    expect(frame).toContain("28% $2,800.00")
    expect(frame).toContain("Linked on your map")
    expect(frame).toContain("Worst case if one group all goes wrong: −$3,400.00")
  })

  test("no line is wider than the panel", async () => {
    for (const result of [chart, book, settled, search, eventCard, map, explored, order, paperBook, riskView]) {
      const frame = await draw(result, width)
      expect(frame.split("\n").every((line) => line.trimEnd().length <= width)).toBe(true)
    }
  })
})
