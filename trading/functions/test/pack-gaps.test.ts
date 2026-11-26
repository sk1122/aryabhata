import { describe, expect, test } from "bun:test"
import type { Company } from "../src/company"
import { type Assumptions, forecastQuarters, type ModelData, modelData, outputs, quarterKeys } from "../src/model"
import { packLines } from "../src/packs"
import { type Fact, type Reported, statements } from "../src/statements"

// What real filings leave out, found by running the packs on real companies.

const fact = (start: string | undefined, end: string, val: number): Fact => ({ start, end, val, filed: end, form: "10-Q" })
const units = (unit: string, facts: Fact[]) => ({ units: { [unit]: facts } })

const ENDS = ["2025-08-31", "2025-11-30", "2026-02-28", "2026-05-31"]
const STARTS = ["2025-06-01", "2025-09-01", "2025-12-01", "2026-03-01"]
const flow = (values: (number | undefined)[]) => units("USD", ENDS.flatMap((end, i) => (values[i] === undefined ? [] : [fact(STARTS[i], end, values[i]!)])))
const balance = (values: (number | undefined)[]) => units("USD", ENDS.flatMap((end, i) => (values[i] === undefined ? [] : [fact(undefined, end, values[i]!)])))

const companyOf = (reported: Reported): Company => ({
  ticker: "TEST",
  cik: "0000000001",
  name: "TEST CORP",
  shortName: "Test",
  otherTickers: [],
  dates: [],
  consensus: [],
  filings: [],
  news: [],
  statements: statements(reported, undefined, packLines()),
  notes: [],
  readAt: "2026-06-01T00:00:00Z",
})

const latest = (data: ModelData, key: string) => {
  const at = data.quarters.columns.findLastIndex((c) => !c.forecast)
  const rows = [...data.quarters.summary, ...data.quarters.statements, ...data.quarters.schedules]
  return rows.find((r) => r.key === key)?.cells[at]
}

const set = (base: number) => ({ low: base, base, high: base, why: "test", by: "desk" as const, at: "2026-06-01T00:00:00Z" })
const everyQuarter = (company: Company, drivers: Record<string, number>): Assumptions =>
  Object.fromEntries(forecastQuarters(company).map((q) => [q, Object.fromEntries(Object.entries(drivers).map(([key, value]) => [key, set(value)]))]))

describe("quarters that end mid-month", () => {
  // Twelve-week quarters and a sixteen-week fourth, as a warehouse chain files them.
  const company = companyOf({
    Revenues: units("USD", [
      fact("2024-09-02", "2025-08-31", 270e9),
      fact("2025-02-17", "2025-05-11", 63e9),
      fact("2025-09-01", "2025-11-23", 67e9),
      fact("2025-11-24", "2026-02-15", 69e9),
      fact("2026-02-16", "2026-05-10", 70e9),
    ]),
  })

  test("keeps every quarter three months apart, so the year-earlier quarter is found", () => {
    const keyOf = quarterKeys(company)
    expect(company.statements.quarters.map((q) => keyOf(q.end))).toEqual(["2025-05", "2025-08", "2025-11", "2026-02", "2026-05"])
    expect(forecastQuarters(company)).toEqual(["2026-08", "2026-11", "2027-02", "2027-05"])
    const growth = everyQuarter(company, { revenue_growth_pct: 10 })
    expect(outputs(company, growth, { pack: "general" })["2027-05"]!.revenue).toBeCloseTo(70e9 * 1.1 * 1.0, -3)
  })
})

describe("a forecast with no year-earlier quarter", () => {
  const company = companyOf({ Revenues: units("USD", [fact("2026-03-01", "2026-05-31", 10e9)]) })

  test("says which quarter is missing", () => {
    const versions = [{ version: 1, at: "2026-06-01T00:00:00Z", author: "desk" as const, summary: "draft", assumptions: everyQuarter(company, { revenue_growth_pct: 10 }), outputs: {} }]
    expect(modelData(company, versions, { pack: "general" }).warnings[0]).toContain("No revenue is read for Aug 25")
  })
})

describe("a bank that files no other intangibles", () => {
  const company = companyOf({
    InterestIncomeExpenseNet: flow([10e9, 10e9, 10e9, 10e9]),
    NoninterestIncome: flow([4e9, 4e9, 4e9, 4e9]),
    Assets: balance([1000e9, 1000e9, 1000e9, 1000e9]),
    StockholdersEquity: balance([150e9, 150e9, 150e9, 150e9]),
    Goodwill: balance([20e9, 20e9, 20e9, 20e9]),
    // Preferred stock stops being filed after February.
    PreferredStockValueOutstanding: balance([10e9, 10e9, 10e9, undefined]),
    NetIncomeLoss: flow([4e9, 4e9, 4e9, 4e9]),
    WeightedAverageNumberOfDilutedSharesOutstanding: units("shares", ENDS.map((end, i) => fact(STARTS[i], end, 2e9))),
  })

  test("still has a tangible book, from the last filed preferred stock, and says so", () => {
    const data = modelData(company, [], { pack: "bank" })
    // 150 of equity, less 20 of goodwill and the 10 of preferred last filed, over 2 shares.
    expect(latest(data, "tangible_book")!.v).toBeCloseTo(120e9, -3)
    expect(latest(data, "tangible_book_share")!.v).toBeCloseTo(60, 8)
    expect(latest(data, "tangible_book_share")!.detail!.notes[0]![1]).toBe(
      "Other intangible assets are not filed and count as none. Preferred stock is not filed for this period: the last filed figure is used.",
    )
  })
})

describe("a property trust that files no operating income", () => {
  const company = companyOf({
    Revenues: flow([10e9, 10e9, 10e9, 10e9]),
    IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest: flow([3e9, 3e9, 3e9, 3e9]),
    InterestExpenseOperating: flow([1e9, 1e9, 1e9, 1e9]),
    DepreciationDepletionAndAmortization: flow([4e9, 4e9, 4e9, 4e9]),
    GainLossOnSaleOfProperties: flow([0.5e9, 0.5e9, 0.5e9, 0.5e9]),
  })

  test("works its margin from pretax income, and says so", () => {
    const margin = latest(modelData(company, [], { pack: "reit" }), "ebitda_margin")!
    // 3 pretax + 1 interest + 4 depreciation - 0.5 gains, over 10 of revenue.
    expect(margin.v).toBeCloseTo(0.75, 8)
    expect(margin.detail!.notes[0]![1]).toContain("Operating income is not filed")
  })
})

describe("a drug maker that pays dividends", () => {
  const company = companyOf({
    Revenues: flow([20e9, 20e9, 20e9, 20e9]),
    CashAndCashEquivalentsAtCarryingValue: balance([10e9, 10e9, 10e9, 10e9]),
    PaymentsOfDividends: flow([1e9, 1e9, 1e9, 1e9]),
  })
  const drivers = { revenue_bn: 20, gross_margin_pct: 80, r_and_d_bn: 4, admin_bn: 3, tax_rate_pct: 0, diluted_shares_bn: 1, capex_bn: 1 }

  test("takes payouts out of its cash", () => {
    const out = outputs(company, everyQuarter(company, { ...drivers, dividends_bn: 2, buybacks_bn: 1 }), { pack: "pipeline" })["2026-08"]!
    // Net income 16 - 4 - 3 = 9; less capex 1 = 8; cash 10 + 8 - 2 - 1 = 15.
    expect(out.cash_and_investments).toBeCloseTo(15e9, -3)
  })

  test("warns when it has been paying and none is assumed", () => {
    const versions = [{ version: 1, at: "2026-06-01T00:00:00Z", author: "desk" as const, summary: "draft", assumptions: everyQuarter(company, drivers), outputs: {} }]
    expect(modelData(company, versions, { pack: "pipeline" }).warnings.join(" ")).toContain("No dividends are assumed")
  })
})
