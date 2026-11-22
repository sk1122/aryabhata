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
    markets: [
      {
        ticker: "FED-CUT-MAR26.Y",
        title: "Will the Fed cut rates in March?",
        active: true,
        outcomes: [
          { ticker: "FED-CUT-MAR26.Y", outcome: "Yes", mid: 0.47 },
          { ticker: "FED-CUT-MAR26.N", outcome: "No", mid: 0.53 },
        ],
      },
    ],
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

  test("search: one row per market with its price and question", async () => {
    const frame = await draw(search, width)
    expect(frame).toContain("47.0¢ FED-CUT-MAR26")
    expect(frame).toContain("Will the Fed cut rates in March?")
  })

  test("no line is wider than the panel", async () => {
    for (const result of [chart, book, settled, search]) {
      const frame = await draw(result, width)
      expect(frame.split("\n").every((line) => line.trimEnd().length <= width)).toBe(true)
    }
  })
})
