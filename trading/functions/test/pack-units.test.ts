import { describe, expect, test } from "bun:test"
import { World } from "@aryabhata/world"
import { DummyVenue } from "@aryabhata/venue-sdk"
import type { Company } from "../src/company"
import { changeModel, contextOf, versionsOf } from "../src/company-model"
import { type Change, modelData, type ModelData, type ModelRow, packOf, PACK_LABEL, problems } from "../src/model"
import { packLines } from "../src/packs"
import { type Fact, type Reported, statements } from "../src/statements"

const fact = (start: string | undefined, end: string, val: number, filed = end): Fact => ({ start, end, val, filed, form: "10-Q" })
const units = (unit: string, facts: Fact[]) => ({ units: { [unit]: facts } })
/** Quarterly flows over four quarters ending May 2026 (the year before them ends a year earlier). */
const ENDS = ["2025-08-31", "2025-11-30", "2026-02-28", "2026-05-31"]
const STARTS = ["2025-06-01", "2025-09-01", "2025-12-01", "2026-03-01"]
const quarterly = (values: number[]) => ENDS.map((end, i) => fact(STARTS[i], end, values[i]!))
const balance = (values: number[]) => ENDS.map((end, i) => fact(undefined, end, values[i]!))

/**
 * A company selling units: revenue 10, 12, 14 and 16 billion a quarter, a 30% gross margin, selling and admin of 1 a
 * quarter, no research and no other income. Inventory 8, 9, 10 and 11 at each quarter end, receivables 5 to 8,
 * payables 6 to 7.5; debt 40 and cash 30 at May 2026.
 */
const reported: Reported = {
  Revenues: units("USD", quarterly([10e9, 12e9, 14e9, 16e9])),
  CostOfGoodsAndServicesSold: units("USD", quarterly([7e9, 8.4e9, 9.8e9, 11.2e9])),
  SellingGeneralAndAdministrativeExpense: units("USD", quarterly([1e9, 1e9, 1e9, 1e9])),
  OperatingIncomeLoss: units("USD", quarterly([2e9, 2.6e9, 3.2e9, 3.8e9])),
  IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest: units("USD", quarterly([2e9, 2.6e9, 3.2e9, 3.8e9])),
  IncomeTaxExpenseBenefit: units("USD", quarterly([0.4e9, 0.52e9, 0.64e9, 0.76e9])),
  NetIncomeLoss: units("USD", quarterly([1.6e9, 2.08e9, 2.56e9, 3.04e9])),
  WeightedAverageNumberOfDilutedSharesOutstanding: units("shares", quarterly([2e9, 2e9, 2e9, 2e9])),
  DepreciationDepletionAndAmortization: units("USD", quarterly([0.5e9, 0.5e9, 0.5e9, 0.5e9])),
  PaymentsToAcquirePropertyPlantAndEquipment: units("USD", quarterly([1e9, 1e9, 1e9, 1e9])),
  NetCashProvidedByUsedInOperatingActivities: units("USD", quarterly([2e9, 2e9, 2e9, 2e9])),
  InventoryNet: units("USD", balance([8e9, 9e9, 10e9, 11e9])),
  AccountsReceivableNetCurrent: units("USD", balance([5e9, 6e9, 7e9, 8e9])),
  AccountsPayableCurrent: units("USD", balance([6e9, 6.5e9, 7e9, 7.5e9])),
  LongTermDebtNoncurrent: units("USD", balance([40e9, 40e9, 40e9, 40e9])),
  CashAndCashEquivalentsAtCarryingValue: units("USD", balance([25e9, 26e9, 28e9, 30e9])),
}

const company: Company = {
  ticker: "TEST",
  cik: "0000000001",
  name: "TEST CORP",
  shortName: "Test",
  otherTickers: [],
  dates: [],
  consensus: [],
  filings: [{ filed: "2026-05-31", form: "10-Q", what: "Quarterly report", url: "https://www.sec.gov/q4" }],
  news: [],
  statements: statements(reported, undefined, packLines()),
  notes: [],
  readAt: "2026-06-01T00:00:00Z",
}

const FORECAST = ["2026-08", "2026-11", "2027-02", "2027-05"]
const change = (driver: string, base: number, quarter = "2026-08", extra: Partial<Change> = {}): Change => ({ quarter, driver, low: base, base, high: base, why: "test", ...extra })
const setup = () => new World({ path: ":memory:", venues: [new DummyVenue()] })

/**
 * The same assumptions in every forecast quarter. Volume 10% and price 5% grow revenue 15.5% on the year before;
 * inventory, receivables and payables are 91 days of cost, revenue and cost.
 */
const everyQuarter: Record<string, number> = {
  volume_growth_pct: 10,
  price_growth_pct: 5,
  gross_margin_pct: 30,
  sga_pct: 10,
  tax_rate_pct: 20,
  diluted_shares_bn: 2,
  eps_adjustment: 0.1,
  da_bn: 0.6,
  capex_bn: 1.2,
  inventory_days: 91,
  receivable_days: 91,
  payable_days: 91,
}
const assumed = (values: Record<string, number>) => FORECAST.flatMap((quarter) => Object.entries(values).map(([driver, base]) => change(driver, base, quarter)))

const near = (actual: number | undefined, expected: number) => {
  expect(actual).toBeDefined()
  expect(Math.abs(actual! - expected)).toBeLessThanOrEqual(Math.abs(expected) * 1e-6 + 1e-6)
}

function cell(data: ModelData, rows: ModelRow[], key: string, quarter: string) {
  const index = data.quarters.columns.findIndex((c) => c.key === quarter)
  return rows.find((r) => r.key === key)!.cells[index]!
}
const statement = (data: ModelData, key: string, quarter: string) => cell(data, data.quarters.statements, key, quarter).v
const scheduled = (data: ModelData, section: string, key: string, quarter: string) => {
  const index = data.quarters.columns.findIndex((c) => c.key === quarter)
  return data.quarters.schedules.find((r) => r.section === section && r.key === key)!.cells[index]!.v
}

describe("the units and price pack", () => {
  test("is chosen by SIC code, or when a pack is chosen", () => {
    expect(packOf("ZZZZ", undefined, 5331)).toBe("units")
    expect(packOf("ZZZZ", undefined, 3674)).toBe("units")
    expect(packOf("ZZZZ", undefined, 3571)).toBe("units")
    expect(packOf("MSFT")).toBe("general")
    expect(packOf("MSFT", "units")).toBe("units")
    expect(PACK_LABEL.units).toBe("Units and price model")
  })

  test("works out the first forecast quarter by hand, from revenue to free cash flow", () => {
    const world = setup()
    const saved = changeModel(world, company, { changes: assumed(everyQuarter), reason: "first draft", pack: "units" })
    expect(saved.saved).toBe(true)
    expect(contextOf(world, company).pack).toBe("units")
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    // Revenue 10 a year earlier times 1.10 × 1.05 = 1.155: 11.55. Growth 15.5%.
    near(statement(data, "revenue", "2026-08"), 11.55e9)
    near(cell(data, data.quarters.summary, "growth", "2026-08").v!, 0.155)
    // Gross margin 30%: gross profit 3.465 and cost of sales 8.085. Selling and admin 10% of revenue: 1.155.
    // No research, so operating income is 3.465 − 1.155 = 2.31 and the margin is 20%.
    near(statement(data, "gross_profit", "2026-08"), 3.465e9)
    near(statement(data, "cost_of_revenue", "2026-08"), 8.085e9)
    near(statement(data, "admin", "2026-08"), 1.155e9)
    near(statement(data, "operating_income", "2026-08"), 2.31e9)
    expect(cell(data, data.quarters.summary, "margin", "2026-08").v).toBeCloseTo(0.2, 9)
    // No other income, so pretax is 2.31; tax 20% is 0.462; net income 1.848. Over 2 billion shares: EPS 0.924, and 1.024 adjusted.
    near(statement(data, "pretax_income", "2026-08"), 2.31e9)
    near(statement(data, "tax", "2026-08"), 0.462e9)
    near(statement(data, "net_income", "2026-08"), 1.848e9)
    near(statement(data, "eps", "2026-08"), 0.924)
    near(cell(data, data.quarters.summary, "eps_adjusted", "2026-08").v!, 1.024)
    // 91 days: inventory equals cost of sales, 8.085; receivables equal revenue, 11.55; payables equal cost, 8.085.
    near(statement(data, "inventory", "2026-08"), 8.085e9)
    near(statement(data, "receivables", "2026-08"), 11.55e9)
    near(statement(data, "units_accounts_payable", "2026-08"), 8.085e9)
    // Cash tied up: inventory 8.085 less 11 is −2.915; receivables 11.55 less 8 is +3.55; payables 8.085 less 7.5 is +0.585.
    // Tied up: −2.915 + 3.55 − 0.585 = 0.05.
    near(scheduled(data, "WORKING CAPITAL", "s_wc_change", "2026-08"), 0.05e9)
    // Free cash flow: net income 1.848 + depreciation 0.6 − capital spending 1.2 − 0.05 = 1.198.
    near(cell(data, data.quarters.summary, "free_cash_flow", "2026-08").v!, 1.198e9)
  })

  test("reads the history: margins, days and payables, and no volume or price", () => {
    const data = modelData(company, [], { pack: "units" })
    // Last reported quarter, May 2026: revenue 16, cost of sales 11.2, gross profit 4.8, selling and admin 1.
    expect(cell(data, data.quarters.summary, "gross_margin_pct", "2026-05").v).toBeCloseTo(30, 9)
    expect(cell(data, data.quarters.drivers, "sga_pct", "2026-05").v).toBeCloseTo(6.25, 9)
    expect(cell(data, data.quarters.drivers, "other_opex_pct", "2026-05").v).toBeCloseTo(0, 9)
    // Inventory 11 over cost 11.2 is 91 × 0.982 = 89.375 days; payables 7.5 over cost is 60.9375 days; receivables 8 over revenue 16 is 45.5 days.
    expect(cell(data, data.quarters.drivers, "inventory_days", "2026-05").v).toBeCloseTo(89.375, 9)
    expect(cell(data, data.quarters.drivers, "payable_days", "2026-05").v).toBeCloseTo(60.9375, 9)
    expect(cell(data, data.quarters.drivers, "receivable_days", "2026-05").v).toBeCloseTo(45.5, 9)
    // Volume and price are not in filings, so with no forecast their rows have no figure and are not shown.
    expect(data.quarters.drivers.map((r) => r.key)).not.toContain("volume_growth_pct")
    expect(data.quarters.summary.map((r) => r.key)).not.toContain("price_growth_pct")
  })

  test("a missing input leaves its figure absent, and the change in working capital is left out", () => {
    const world = setup()
    const withoutDays = Object.fromEntries(Object.entries(everyQuarter).filter(([driver]) => !driver.endsWith("_days")))
    changeModel(world, company, { changes: assumed(withoutDays), reason: "no days", pack: "units" })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    expect(statement(data, "inventory", "2026-08")).toBeUndefined()
    expect(data.quarters.schedules.map((r) => r.key)).not.toContain("s_wc_change")
    // Free cash flow without working capital: 1.848 + 0.6 − 1.2 = 1.248.
    near(cell(data, data.quarters.summary, "free_cash_flow", "2026-08").v!, 1.248e9)
  })

  test("the schedules tie in every forecast quarter", () => {
    const world = setup()
    changeModel(world, company, { changes: assumed(everyQuarter), reason: "first draft", pack: "units" })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    FORECAST.forEach((quarter, i) => {
      const before = i ? FORECAST[i - 1]! : "2026-05"
      const balance = (key: string, q: string) => statement(data, key, q)!
      // The change in working capital is the change in each balance, payables taken away.
      const change =
        balance("inventory", quarter) - balance("inventory", before) + (balance("receivables", quarter) - balance("receivables", before)) - (balance("units_accounts_payable", quarter) - balance("units_accounts_payable", before))
      near(scheduled(data, "WORKING CAPITAL", "s_wc_change", quarter), change)
      near(scheduled(data, "WORKING CAPITAL", "inventory", quarter), balance("inventory", quarter))
      // Net income plus depreciation, less capital spending and the change, is the free cash flow.
      const fcf = scheduled(data, "FREE CASH FLOW", "net_income", quarter)! + scheduled(data, "FREE CASH FLOW", "depreciation", quarter)! - scheduled(data, "FREE CASH FLOW", "capex", quarter)! - scheduled(data, "FREE CASH FLOW", "s_wc_change", quarter)!
      near(scheduled(data, "FREE CASH FLOW", "free_cash_flow", quarter), fcf)
    })
  })

  test("P/E on the next four quarters' adjusted earnings, and EV/EBITDA on their operating income plus depreciation, each by hand", () => {
    const world = setup()
    const multiples = [change("pe_multiple", 20, "valuation", { low: 18, high: 22 }), change("ev_ebitda_multiple", 10, "valuation", { low: 8, high: 12 })]
    changeModel(world, company, { changes: [...assumed(everyQuarter), ...multiples], reason: "valuation", pack: "units" })
    const { valuation } = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    expect(valuation.missing).toBeUndefined()
    // Revenue over the four quarters is 1.155 × (10 + 12 + 14 + 16) = 60.06 billion. Earnings are 16% of it
    // (operating margin 20%, less 20% tax), over 2 billion shares: GAAP EPS sums to 4.8048, and adjusted (+0.10 a quarter) to 5.2048.
    const pe = valuation.methods.find((m) => m.key === "pe")!
    expect(pe.basis).toBe("adjusted EPS, next four quarters: 5.20")
    expect(pe.value.low).toBeCloseTo(93.6864, 4)
    expect(pe.value.base).toBeCloseTo(104.096, 4)
    expect(pe.value.high).toBeCloseTo(114.5056, 4)
    // EBITDA: operating income 0.2 × 60.06 = 12.012, plus depreciation 4 × 0.6 = 2.4, is 14.412 billion. Net debt 40 − 30 = 10.
    // Per share: (14.412 × multiple − 10) ÷ 2 billion shares.
    const ev = valuation.methods.find((m) => m.key === "ev_ebitda")!
    expect(ev.basis).toBe("EBITDA, next four quarters: 14.41 billion, net debt 10.00 billion")
    expect(ev.value.low).toBeCloseTo(52.648, 6)
    expect(ev.value.base).toBeCloseTo(67.06, 6)
    expect(ev.value.high).toBeCloseTo(81.472, 6)
  })

  test("refuses a figure in the wrong unit, and a gross margin above 100", () => {
    // Depreciation in dollars rather than billions, and a gross margin of 300 rather than 30.
    const messages = problems(company, [change("da_bn", 6e8, "2026-08"), change("gross_margin_pct", 300, "2026-08")], { pack: "units" })
    expect(messages).toHaveLength(2)
    expect(messages[0]).toContain("falls outside 0 to 16")
    expect(messages[1]).toContain("falls outside -100 to 100")
    expect(problems(company, assumed(everyQuarter), { pack: "units" })).toEqual([])
  })
})
