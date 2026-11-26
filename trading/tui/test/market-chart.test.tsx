/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { ChartData } from "@aryabhata/functions"
import type { Plugin } from "@opencode/plugin/tui"
import { parseThemeDocument, resolveThemeDocument } from "@opencode/theme/tui"
import { testRender } from "@opentui/solid"
import document from "../../../packages/tui/src/theme/assets/v2/aryabhata.json" with { type: "json" }
import { type PanelActions, TabsPanel } from "../src/panel"

const theme = resolveThemeDocument(parseThemeDocument(document), "dark")

const detail = {
  tab: "markets",
  detail: {
    eventId: "E",
    ticker: "ORCL-250",
    url: "https://polymarket.com/market/oracle",
    question: "Will Oracle close above $250?",
    outcomes: [{ id: "y", outcome: "Yes", price: 0.6 }],
    forecast: { probability: 0.75, by: "desk" },
    positions: [],
    orders: [],
    rules: "",
  },
}

const history = (range: string): ChartData => ({
  ticker: "ORCL-250",
  name: "Oracle",
  range,
  points: [0.5, 0.55, 0.58, 0.6].map((p, i) => ({ t: new Date(Date.UTC(2026, 10, 20 + i)).toISOString(), p })),
  open: 0.5,
  last: 0.6,
  high: 0.6,
  low: 0.5,
  from: { t: "2026-11-21T00:00:00.000Z", p: 0.55 },
  asOf: "2026-11-23T00:00:00.000Z",
})

const render = (width: number, chart: PanelActions["chart"], opened: string[] = []) => {
  const actions = { read: () => Promise.resolve(detail), chart, open: (url: string) => opened.push(url), run: () => {} } as unknown as PanelActions
  return testRender(
    () => (
      <TabsPanel
        theme={theme as unknown as Plugin.Context["theme"]}
        width={width}
        scope={{ sessionID: "s" }}
        tab="markets"
        onTab={() => {}}
        version={0}
        actions={actions}
        keymap={{ layer: () => {} } as unknown as Plugin.Context["keymap"]}
        focused={() => false}
        request={{ tab: "markets", open: "E", at: 1 }}
      />
    ),
    { width, height: 40 },
  )
}

test.each([44, 60])("the Chart button opens the market's chart, its ranges and the way back (%i wide)", async (width) => {
  const asked: string[] = []
  const pages: string[] = []
  const app = await render(width, (ticker, range) => (asked.push(`${ticker} ${range}`), Promise.resolve(history(range))), pages)
  const click = async (label: string, frame: string) => {
    const y = frame.split("\n").findIndex((line) => line.includes(label))
    const x = frame.split("\n")[y]!.indexOf(label)
    app.renderer.clearSelection()
    await app.mockMouse.click(x + 1, y)
  }
  const market = await app.waitForFrame((f) => f.includes("Chart"))
  expect(market).toContain("Buy No")
  await click("Polymarket", market)
  expect(pages).toEqual(["https://polymarket.com/market/oracle"])
  await click("Chart", market)
  const opened = await app.waitForFrame((f) => f.includes("latest forecast"))
  if (process.env.SHOW) console.log(market, opened)
  expect(opened).toContain("75% ┄")
  // Measured from the first traded price, not the 50¢ placeholder.
  expect(opened).toContain("+5")
  expect(opened).toContain("placeholder")
  expect(opened).toContain("Buy Yes")
  await click(" 1M ", opened)
  await app.waitForFrame((f) => f.includes("over 1m"))
  expect(asked).toEqual(["ORCL-250 1w", "ORCL-250 1m"])
  await click("Back to the market", app.captureCharFrame())
  await app.waitForFrame((f) => f.includes("FORECAST"))
  app.renderer.destroy()
})

test("prices that can't be read say so", async () => {
  const app = await render(60, () => Promise.reject(new Error("the venue is down")))
  const market = await app.waitForFrame((f) => f.includes("Chart"))
  const y = market.split("\n").findIndex((line) => line.includes("Chart"))
  await app.mockMouse.click(market.split("\n")[y]!.indexOf("Chart") + 1, y)
  expect(await app.waitForFrame((f) => f.includes("Could not read"))).toContain("the venue is down")
  app.renderer.destroy()
})
