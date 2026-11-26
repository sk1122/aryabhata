/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import { type Company, modelData } from "../../functions/src/index"
import type { Pack, Version } from "../../functions/src/model"
import { parseThemeDocument, resolveThemeDocument } from "@opencode/theme/tui"
import { testRender } from "@opentui/solid"
import { createSignal, type JSX } from "solid-js"
import document from "../../../packages/tui/src/theme/assets/v2/aryabhata.json" with { type: "json" }
import { type CompanyData, CompanyMarkets, CompanyPage, type CompanyView, lastExchange } from "../src/pages/company"

const theme = resolveThemeDocument(parseThemeDocument(document), "dark")

const ends = ["2025-08-31", "2025-11-30", "2026-02-28", "2026-05-31", "2026-08-31"]
const figure = (v: number) => ({ v, basis: "filed" as const, tag: "Revenues", filed: "2026-09-11", form: "10-Q" })
const company: Company = {
  ticker: "ORCL",
  cik: "0001341439",
  name: "ORACLE CORP",
  shortName: "Oracle",
  otherTickers: ["ORCL-PD"],
  exchange: "NYSE",
  industry: "Prepackaged Software",
  fiscalYearEnd: "31 May",
  price: { last: 103.88, change: -0.051, on: "2026-11-25", low: 99.34, high: 250.25, month: [126, 103.88], monthChange: -0.176 },
  dates: [{ on: "2026-12-14", what: "Results", note: "expected, per Nasdaq" }],
  consensus: [{ quarter: "2026-11", eps: 1.56, analysts: 10 }],
  // Shown on its own row, apart from the adjusted estimate.
  filings: [{ filed: "2026-11-20", form: "8-K", what: "Shareholder vote results", url: "https://www.sec.gov/a" }],
  news: [{ on: "2026-11-26T11:00:00Z", title: "Bond yields reach 9%", source: "finance.yahoo.com", url: "https://finance.yahoo.com/a" }],
  statements: {
    quarters: ends.map((end, i) => ({ end, figures: { revenue: figure((15 + i) * 1e9), operating_income: figure(5e9), eps: figure(1 + i / 10) } })),
    years: [{ end: "2026-05-31", figures: { revenue: figure(67e9) } }],
  },
  notes: [],
  readAt: "2026-11-26T12:00:00Z",
}
const at = "2026-11-26T12:00:00Z"
const driver = (base: number, by: "desk" | "trader" = "desk") => ({ low: base - 1, base, high: base + 1, why: "backlog converting", by, at })
const forecast = (growth: Version["assumptions"][string]["revenue_growth_pct"]) => ({
  revenue_growth_pct: growth,
  margin_before_depreciation_pct: driver(60),
  depreciation_rate_pct: driver(3),
  interest_rate_pct: driver(6),
  tax_rate_pct: driver(15),
  diluted_shares_bn: driver(3),
  cash_flow_margin_pct: driver(80),
  capex_bn: driver(25),
})
const versions: Version[] = [
  {
    version: 1,
    at,
    author: "desk",
    summary: "first draft: Nov 26 revenue growth 32",
    assumptions: { "2026-11": forecast(driver(32)) },
    outputs: {},
  },
]

const data = (given: Version[] = versions, pack?: Pack): CompanyData => {
  const { statements: _, ...profile } = company
  return {
    page: "company",
    company: profile,
    model: modelData(company, given, pack ? { pack } : {}),
    markets: [],
  }
}

const account = { account: "paper" as const, equity: 10000, pnl: 0 }

interface Options {
  asked?: string[]
  opened?: string[]
  said?: { you: string; desk?: string; at?: number }
  /** The right panel; given, the page is laid out beside it as on a wide terminal. */
  panel?: () => JSX.Element
}

async function open(width: number, page: CompanyData, initial: CompanyView = "overview", options: Options = {}) {
  const [view, setView] = createSignal<CompanyView>(initial)
  const app = await testRender(
    () => (
      <CompanyPage
        theme={theme}
        ticker="ORCL"
        view={view()}
        data={page}
        said={options.said}
        actions={{
          back: () => {},
          onView: setView,
          open: (url) => options.opened?.push(url),
          ask: (text) => options.asked?.push(text),
          undo: () => options.asked?.push("undo"),
        }}
        panel={options.panel ? options.panel() : <box />}
        wide={options.panel !== undefined}
        width={options.panel ? width - 56 - 6 : width - 6}
        study="ai-buildout"
        account={account}
        onAccount={() => {}}
        model={{ providerID: "openrouter", modelID: "DeepSeek V4.1 Flash" }}
      />
    ),
    { width, height: 48 },
  )
  const click = async (label: string) => {
    const frame = await app.waitForFrame((f) => f.includes(label))
    const y = frame.split("\n").findIndex((line) => line.includes(label))
    app.renderer.clearSelection()
    await app.mockMouse.click(frame.split("\n")[y]!.indexOf(label) + 1, y)
  }
  return { app, click }
}

const markets = (): CompanyData["markets"] => [
  {
    title: "Oracle downgraded to junk by Moody's or S&P?",
    rows: [
      { ticker: "JUNK-2026.Y", label: "31 Dec 2026", yes: 0.05, move: 0.008, holds: false },
      { ticker: "JUNK-2027.Y", label: "30 June 2027", yes: 0.295, move: -0.015, holds: true },
    ],
  },
]

const lineOf = (frame: string, text: string) => frame.split("\n").find((line) => line.includes(text)) ?? ""

describe.each([76, 120])("company page, %i wide", (width) => {
  test("the overview: top line, header, dates, last quarter with its link, news and filings in order", async () => {
    const asked: string[] = []
    const opened: string[] = []
    const { app, click } = await open(width, data(), "overview", { asked, opened })
    const frame = await app.waitForFrame((f) => f.includes("NEXT DATES"))
    if (process.env.SHOW) console.log(frame)
    expect(frame).toContain("ai-buildout › Oracle")
    expect(frame).toContain("paper $10,000.00")
    expect(frame).toContain("Oracle   ORCL · NYSE   also ORCL-PD")
    expect(frame).toContain("$103.88")
    expect(frame).toContain("1 month")
    expect(frame).toContain("consensus EPS $1.56")
    expect(lineOf(frame, "LAST QUARTER")).toContain("all numbers")
    // One story is all the fixture has, so there is no "more news" to offer.
    expect(frame).not.toContain("more news")
    expect(lineOf(frame, "FILINGS")).toContain("all filings")
    const order = ["NEXT DATES", "LAST QUARTER", "NEWS", "FILINGS"].map((title) => frame.indexOf(title))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(frame).toContain("Aug 2026")
    expect(frame).toContain("a year earlier")
    expect(frame).toContain("Revenue")
    expect(frame).toContain("Operating margin")
    expect(frame).toContain("Yahoo")
    expect(frame).toContain("8-K")
    expect(frame).toContain("Desk · DeepSeek V4.1 Flash openrouter")
    expect(frame).toContain("tab views   esc back   ctrl+p commands")
    await click("Bond yields")
    expect(opened).toEqual(["https://finance.yahoo.com/a"])
    await click("Model")
    const model = await app.waitForFrame((f) => f.includes("Wall Street"))
    expect(model).toContain("Capacity and backlog model · version 1 · 26 Nov")
    app.renderer.destroy()
  })
})

describe.each([100, 76])("the model table, %i wide", (width) => {
  test("reported and forecast columns: five and three at 100, fewer when narrower", async () => {
    const { app } = await open(width, data(), "model")
    const frame = await app.waitForFrame((f) => f.includes("$ billions"))
    if (process.env.SHOW) console.log(frame)
    const header = lineOf(frame, "$ billions")
    expect(header).toContain("Nov 26")
    expect(header).toContain("May 27")
    if (width === 100) {
      expect(header).toContain("Aug 25")
      expect(lineOf(frame, "Revenue")).toContain("15.00")
    }
    if (width === 76) expect(header).not.toContain("Aug 25")
    app.renderer.destroy()
  })
})

test("the model's sub-tabs, legend, and the default selected free cash flow with its section", async () => {
  const { app, click } = await open(100, data(), "model")
  const frame = await app.waitForFrame((f) => f.includes("FREE CASH FLOW · NOV 26"))
  if (process.env.SHOW) console.log(frame)
  for (const tab of ["Summary", "Drivers", "Statements", "Schedules", "Valuation", "Log"]) expect(frame).toContain(tab)
  expect(frame).toContain("■ filed")
  expect(frame).toContain("worked out")
  expect(frame).toContain("AI estimate")
  expect(frame).toContain("yours")
  expect(frame).toContain("just changed")
  expect(frame).not.toContain("click a number")
  expect(frame).toContain("[−8.10]")
  expect(lineOf(frame, "FREE CASH FLOW · NOV 26")).toContain("set it yourself")
  expect(frame).toContain("operating cash flow 16.90 − capital spending 25.00")
  await click("set it yourself")
  const filled = await app.waitForFrame((f) => f.includes("Set capital spending for Nov 26 to"))
  expect(filled).toContain("Set capital spending for Nov 26 to")
  app.renderer.destroy()
})

test("clicking a revenue cell opens its section, and a cell the trader set is drawn in brackets", async () => {
  const { app, click } = await open(100, data(), "model")
  await app.waitForFrame((f) => f.includes("FREE CASH FLOW"))
  await click("21.12")
  const cell = await app.waitForFrame((f) => f.includes("REVENUE · NOV 26"))
  expect(cell).toContain("backlog converting")
  expect(cell).toContain("[21.12]")
  app.renderer.destroy()

  const yours = data([{ ...versions[0]!, assumptions: { "2026-11": forecast(driver(32, "trader")) } }])
  const next = await open(100, yours, "model")
  const frame = await next.app.waitForFrame((f) => f.includes("FREE CASH FLOW"))
  expect(frame).toContain("[32.0%]")
  next.app.renderer.destroy()
})

test("the reply above the input: the desk's answer, with undo only for a change made after the question", async () => {
  const asked: string[] = []
  const said = { you: "Assume revenue grows 31% next quarter.", desk: "Done, and locked as yours.", at: Date.parse("2026-11-26T11:59:00Z") }
  const { app, click } = await open(100, data(), "overview", { asked, said })
  const frame = await app.waitForFrame((f) => f.includes("Done, and locked as yours."))
  if (process.env.SHOW) console.log(frame)
  expect(lineOf(frame, "You")).toContain("Assume revenue grows 31% next quarter.")
  expect(lineOf(frame, "Desk")).toContain("Done, and locked as yours.")
  await click("undo")
  expect(asked).toEqual(["undo"])
  app.renderer.destroy()

  const older = { ...said, at: Date.parse("2026-11-26T13:00:00Z") }
  const late = await open(100, data(), "overview", { said: older })
  const plainFrame = await late.app.waitForFrame((f) => f.includes("Done, and locked as yours."))
  expect(plainFrame).not.toContain("undo")
  late.app.renderer.destroy()
})

test("the filings and numbers views", async () => {
  const opened: string[] = []
  const { app, click } = await open(120, data(), "overview", { opened })
  await app.waitForFrame((f) => f.includes("NEXT DATES"))
  await click("all filings")
  // The overview lists the same filing, so wait for the overview to go before reading the filings view.
  const filings = await app.waitForFrame((f) => !f.includes("NEXT DATES") && f.includes("Shareholder vote results"))
  await click("Shareholder vote results")
  expect(opened).toEqual(["https://www.sec.gov/a"])
  expect(filings).toContain("8-K")
  await click("Numbers")
  const numbers = await app.waitForFrame((f) => f.includes("$ billions"))
  expect(numbers).toContain("Revenue")
  expect(numbers).toContain("Quarters")
  app.renderer.destroy()
})

test("the schedules print their headings; the valuation offers the multiples when none are set", async () => {
  const asked: string[] = []
  const { app, click } = await open(100, data(), "model", { asked })
  await app.waitForFrame((f) => f.includes("FREE CASH FLOW"))
  await click("Schedules")
  const schedules = await app.waitForFrame((f) => f.includes("PROPERTY"))
  expect(schedules).toContain("BACKLOG")
  expect(schedules).toContain("CASH")
  await click("Valuation")
  const missing = await app.waitForFrame((f) => f.includes("Set the multiples"))
  expect(missing).toContain("Set a P/E or EV/EBITDA multiple")
  await click("Set the multiples")
  expect(asked).toEqual(["Set valuation multiples for ORCL."])
  app.renderer.destroy()
})

test("the valuation with a P/E multiple: the method, its value a share, the price and the sensitivity", async () => {
  // Earnings come from the general pack's margin and tax drivers: the capacity fixture has no property history to earn on.
  const general = { revenue_growth_pct: driver(32), operating_margin_pct: driver(34), other_income_bn: driver(-1), tax_rate_pct: driver(15), diluted_shares_bn: driver(3) }
  const quarters = Object.fromEntries(["2026-11", "2027-02", "2027-05", "2027-08"].map((key) => [key, general]))
  const withMultiple = data([{ ...versions[0]!, assumptions: { ...quarters, valuation: { pe_multiple: driver(24) } } }], "general")
  const { app, click } = await open(120, withMultiple, "model")
  await app.waitForFrame((f) => f.includes("EPS, GAAP"))
  await click("Valuation")
  const frame = await app.waitForFrame((f) => f.includes("PRICE / EARNINGS"))
  if (process.env.SHOW) console.log(frame)
  expect(frame).toContain("Based on")
  expect(frame).toContain("Multiple")
  expect(frame).toContain("Value a share")
  expect(frame).toContain("Price now $103.88")
  app.renderer.destroy()
})

test("a model with no assumptions offers to build it", async () => {
  const asked: string[] = []
  const { app, click } = await open(100, data([]), "model", { asked })
  await click("Build the model")
  expect(asked).toEqual(["Build the model for ORCL."])
  app.renderer.destroy()
})

test("the markets panel: chips, weekly moves, and the filter narrows the rows", async () => {
  const page: CompanyData = { ...data([]), markets: markets() }
  const opened: string[] = []
  const app = await testRender(() => <CompanyMarkets theme={theme} data={page} openMarket={(ticker) => opened.push(ticker)} />, { width: 56, height: 22 })
  const frame = await app.waitForFrame((f) => f.includes("Weekly change"))
  if (process.env.SHOW) console.log(frame)
  expect(frame).toContain("Filter markets…")
  expect(frame).toContain("All 2")
  expect(frame).toContain("Holding 1")
  expect(frame).toContain("about Oracle")
  expect(lineOf(frame, "31 Dec 2026")).toContain("5.0¢")
  expect(lineOf(frame, "31 Dec 2026")).toContain("+0.8 pts")
  expect(lineOf(frame, "30 June 2027")).toContain("−1.5 pts")
  await app.mockMouse.click(2, frame.split("\n").findIndex((line) => line.includes("Filter markets")))
  await app.mockInput.typeText("june")
  const narrowed = await app.waitForFrame((f) => !f.includes("31 Dec 2026"))
  expect(narrowed).toContain("30 June 2027")
  app.renderer.destroy()
})

test("on a wide terminal the model sits beside the markets panel, with all eight columns", async () => {
  const page: CompanyData = { ...data(), markets: markets() }
  const { app } = await open(150, page, "model", {
    // The app gives the panel 56 columns; the page takes the rest.
    panel: () => (
      <box width={56} flexShrink={0}>
        <CompanyMarkets theme={theme} data={page} openMarket={() => {}} />
      </box>
    ),
  })
  const frame = await app.waitForFrame((f) => f.includes("$ billions"))
  if (process.env.SHOW) console.log(frame)
  expect(lineOf(frame, "$ billions")).toContain("Aug 25")
  expect(lineOf(frame, "$ billions")).toContain("May 27")
  expect(frame).toContain("Filter markets…")
  expect(frame).toContain("All 2")
  app.renderer.destroy()
})

test("a bank beside the markets panel: margins as percentages, summary labels in full, a long list of tickers cut", async () => {
  const bank: Company = {
    ...company,
    shortName: "Jpmorgan Chase",
    otherTickers: ["JPM-PC", "AMJB", "JPM-PD", "JPM-PJ", "JPM-PK", "JPM-PL", "JPM-PM"],
    statements: {
      quarters: ends.map((end) => ({
        end,
        figures: {
          revenue: figure(50e9),
          assets: figure(4000e9),
          equity: figure(350e9),
          bank_goodwill: figure(50e9),
          bank_net_interest_income: figure(24e9),
          bank_noninterest_expense: figure(25e9),
          net_income: figure(14e9),
          bank_preferred_dividends: figure(0.3e9),
          shares: figure(2.5e9),
        },
      })),
      years: [{ end: "2026-05-31", figures: { revenue: figure(200e9) } }],
    },
  }
  const { statements: _, ...profile } = bank
  const page: CompanyData = { page: "company", company: profile, model: modelData(bank, [], { pack: "bank" }), markets: markets() }
  const { app, click } = await open(150, page, "overview", {
    panel: () => (
      <box width={56} flexShrink={0}>
        <CompanyMarkets theme={theme} data={page} openMarket={() => {}} />
      </box>
    ),
  })
  const overview = await app.waitForFrame((f) => f.includes("LAST QUARTER"))
  if (process.env.SHOW) console.log(overview)
  expect(lineOf(overview, "Net interest margin")).toContain("2.4%")
  expect(lineOf(overview, "Efficiency ratio")).toContain("50.0%")
  expect(lineOf(overview, "ORCL · NYSE")).toMatch(/also JPM-PC.* \+\d .*Overview .*Model/)
  await click("Model")
  const model = await app.waitForFrame((f) => f.includes("$ billions"))
  if (process.env.SHOW) console.log(model)
  expect(model).toContain("Tangible book a share ")
  expect(model).toContain("Return on tang. eq. ")
  expect(lineOf(model, "$ billions")).toContain("Aug 25")
  app.renderer.destroy()
})

test("the last exchange is the last question and the desk's reply, without tables or Markdown marks", () => {
  const messages = [
    { type: "user", text: "Build the model", time: { created: 1 } },
    { type: "assistant", content: [{ type: "text", text: "old" }] },
    { type: "user", text: "Why did **EPS** move?", time: { created: 5 } },
    { type: "assistant", content: [{ type: "tool" }] },
    { type: "assistant", content: [{ type: "text", text: "Growth rose, per [the 10-Q](https://x).\n| a | b |\n|---|---|\n- Cash fell." }] },
    { type: "idle" },
  ] as unknown as Parameters<typeof lastExchange>[0]
  expect(lastExchange(messages)).toEqual({ you: "Why did EPS move?", desk: "Growth rose, per the 10-Q. - Cash fell.", at: 5 })
  expect(lastExchange(messages.slice(0, 4))).toEqual({ you: "Why did EPS move?", desk: undefined, at: 5 })
})
