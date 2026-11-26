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
 * A drug maker with a May year end, in billions a quarter: revenue 10, 12, 14, 16; cost of revenue 2 a quarter; research
 * 5 a quarter; general and administrative 2 (no selling line, so the pack reads G&A); operating income 1, 3, 5, 7; no
 * other income and no tax; operating cash flow −2, −1, 0, 1; capital spending 1 a quarter. Cash 4, 5, 6, 7; current
 * securities 2 (under the AFS tag); noncurrent securities 6; debt 4 noncurrent and 1 current, so 5 in all.
 */
const reported: Reported = {
  Revenues: units("USD", quarterly([10e9, 12e9, 14e9, 16e9])),
  CostOfGoodsAndServicesSold: units("USD", quarterly([2e9, 2e9, 2e9, 2e9])),
  ResearchAndDevelopmentExpense: units("USD", quarterly([5e9, 5e9, 5e9, 5e9])),
  GeneralAndAdministrativeExpense: units("USD", quarterly([2e9, 2e9, 2e9, 2e9])),
  OperatingIncomeLoss: units("USD", quarterly([1e9, 3e9, 5e9, 7e9])),
  IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest: units("USD", quarterly([1e9, 3e9, 5e9, 7e9])),
  IncomeTaxExpenseBenefit: units("USD", quarterly([0, 0, 0, 0])),
  NetIncomeLoss: units("USD", quarterly([1e9, 3e9, 5e9, 7e9])),
  EarningsPerShareDiluted: units("USD/shares", quarterly([0.5, 1.5, 2.5, 3.5])),
  WeightedAverageNumberOfDilutedSharesOutstanding: units("shares", quarterly([2e9, 2e9, 2e9, 2e9])),
  ShareBasedCompensation: units("USD", quarterly([0.5e9, 0.5e9, 0.5e9, 0.5e9])),
  NetCashProvidedByUsedInOperatingActivities: units("USD", quarterly([-2e9, -1e9, 0, 1e9])),
  PaymentsToAcquirePropertyPlantAndEquipment: units("USD", quarterly([1e9, 1e9, 1e9, 1e9])),
  CashAndCashEquivalentsAtCarryingValue: units("USD", balance([4e9, 5e9, 6e9, 7e9])),
  AvailableForSaleSecuritiesDebtSecuritiesCurrent: units("USD", balance([2e9, 2e9, 2e9, 2e9])),
  MarketableSecuritiesNoncurrent: units("USD", balance([6e9, 6e9, 6e9, 6e9])),
  LongTermDebtNoncurrent: units("USD", balance([4e9, 4e9, 4e9, 4e9])),
  LongTermDebtCurrent: units("USD", balance([1e9, 1e9, 1e9, 1e9])),
}

const company: Company = {
  ticker: "TEST",
  cik: "0000000002",
  name: "TEST THERAPEUTICS INC",
  shortName: "Test Therapeutics",
  otherTickers: [],
  sic: 2834,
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
 * The same assumptions in every forecast quarter, so each quarter rolls forward from the one before. Worked by hand for
 * the first quarter (Aug 26) in the tests below: revenue 20; gross margin 80% so gross profit 16; research 6 and
 * admin 2.5 so operating income 7.5; other income 0.5 so pretax 8; tax 20% so 1.6, net income 6.4 on 2 billion shares,
 * EPS 3.20; operating cash flow 6.4 + stock pay 0.5 = 6.9; capital spending 1 so free cash flow 5.9.
 */
const profitable = FORECAST.flatMap((quarter) => [
  change("revenue_bn", 20, quarter),
  change("gross_margin_pct", 80, quarter),
  change("r_and_d_bn", 6, quarter),
  change("admin_bn", 2.5, quarter),
  change("other_income_bn", 0.5, quarter),
  change("tax_rate_pct", 20, quarter),
  change("diluted_shares_bn", 2, quarter),
  change("stock_pay_bn", 0.5, quarter),
  change("capex_bn", 1, quarter),
])

/** The same costs with no revenue: operating loss 8.5, free cash flow −8.5 a quarter, from cash of 15 at May 26. */
const burning = profitable.map((c) => (c.driver === "revenue_bn" ? { ...c, base: 0, low: 0, high: 0 } : c))

const near = (actual: number | undefined, expected: number) => {
  expect(actual).toBeDefined()
  expect(Math.abs(actual! - expected)).toBeLessThanOrEqual(Math.abs(expected) * 1e-6 + 1e-6)
}

function cell(data: ModelData, rows: ModelRow[], key: string, quarter: string) {
  const index = data.quarters.columns.findIndex((c) => c.key === quarter)
  return rows.find((r) => r.key === key)!.cells[index]!
}
const statement = (data: ModelData, key: string, quarter: string) => cell(data, data.quarters.statements, key, quarter).v
const summary = (data: ModelData, key: string, quarter: string) => cell(data, data.quarters.summary, key, quarter).v
const scheduled = (data: ModelData, section: string, key: string, quarter: string) => {
  const index = data.quarters.columns.findIndex((c) => c.key === quarter)
  return data.quarters.schedules.find((r) => r.section === section && r.key === key)!.cells[index]!.v
}

function modelOf(changes: Change[]) {
  const world = setup()
  const saved = changeModel(world, company, { changes, reason: "test", pack: "pipeline" })
  expect(saved.saved).toBe(true)
  return modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
}

describe("the pipeline pack", () => {
  test("is chosen by SIC code for drug makers and biotechs, unless a pack was chosen", () => {
    expect(packOf("VKTX", undefined, 2836)).toBe("pipeline")
    expect(packOf("VRTX", undefined, 2834)).toBe("pipeline")
    expect(packOf("XYZ", undefined, 8731)).toBe("pipeline")
    expect(packOf("MSFT")).toBe("general")
    expect(packOf("XYZ", undefined, 2840)).toBe("units")
    expect(packOf("VRTX", "general", 2834)).toBe("general")
    expect(PACK_LABEL.pipeline).toBe("Pipeline model")
  })

  test("reads the history: research, general and admin as selling and admin, and the cash and investments", () => {
    const data = modelOf(profitable)
    // Research 5 and general and administrative 2 in August 2025: G&A stands in for selling and admin.
    near(statement(data, "r_and_d", "2025-08"), 5e9)
    near(statement(data, "admin", "2025-08"), 2e9)
    near(statement(data, "operating_income", "2026-05"), 7e9)
    // Cash 4 plus current securities 2 plus noncurrent 6.
    near(summary(data, "cash_and_investments", "2025-08"), 12e9)
    near(summary(data, "cash_and_investments", "2026-05"), 15e9)
    // Operating cash flow −2 less capital spending 1 is a burn of 3.
    near(summary(data, "burn", "2025-08"), 3e9)
    expect(summary(data, "runway", "2025-08")).toBeCloseTo(4, 9)
    near(summary(data, "burn", "2026-05"), 0)
    expect(summary(data, "runway", "2026-05")).toBeUndefined()
  })

  test("works out the first forecast quarter by hand, from revenue to cash", () => {
    const data = modelOf(profitable)
    near(statement(data, "revenue", "2026-08"), 20e9)
    near(statement(data, "gross_profit", "2026-08"), 16e9)
    near(statement(data, "operating_income", "2026-08"), 7.5e9)
    near(statement(data, "pretax_income", "2026-08"), 8e9)
    near(statement(data, "tax", "2026-08"), 1.6e9)
    near(statement(data, "net_income", "2026-08"), 6.4e9)
    near(statement(data, "eps", "2026-08"), 3.2)
    near(statement(data, "operating_cash_flow", "2026-08"), 6.9e9)
    near(statement(data, "capex", "2026-08"), 1e9)
    // Cash and investments 15 at May 26, plus free cash flow 5.9; no burn, so no runway.
    near(summary(data, "cash_and_investments", "2026-08"), 20.9e9)
    near(summary(data, "burn", "2026-08"), 0)
    expect(summary(data, "runway", "2026-08")).toBeUndefined()
    // Each quarter rolls forward: 20.9 + 5.9 = 26.8 in November, then 32.7 and 38.6 in May 27.
    near(summary(data, "cash_and_investments", "2026-11"), 26.8e9)
    near(summary(data, "cash_and_investments", "2027-05"), 38.6e9)
  })

  test("the schedules tie: each closing is its opening plus the flows in, less the flows out", () => {
    const data = modelOf(profitable)
    const quarter = "2026-08"
    const cash = (key: string) => scheduled(data, "CASH", key, quarter)!
    near(cash("s_cash_open") + cash("operating_cash_flow") - cash("capex") + cash("s_equity_raised") + cash("s_debt_raised"), cash("cash_and_investments"))
    near(scheduled(data, "DEBT", "s_debt_open", quarter)! + scheduled(data, "DEBT", "s_debt_raised", quarter)!, scheduled(data, "DEBT", "s_debt_close", quarter)!)
    near(scheduled(data, "DEBT", "s_debt_close", quarter), 5e9)
  })

  test("a company that burns cash has a runway in quarters, and is warned when it is short of cash", () => {
    const data = modelOf(burning)
    // Cash 15 less a burn of 8.5 is 6.5 at Aug 26: a runway of 6.5 ÷ 8.5 quarters.
    near(summary(data, "burn", "2026-08"), 8.5e9)
    expect(summary(data, "runway", "2026-08")).toBeCloseTo(6.5 / 8.5, 6)
    // November would be −2 with no funding: the runway is zero, and the warnings say so.
    expect(summary(data, "runway", "2026-11")).toBe(0)
    expect(data.warnings).toContain("Nov 26 cash and investments would be −2.00 billion: add funding.")
    expect(data.warnings).toContain("Aug 26 runway would be 0.8 quarters: the company would need funding within six quarters.")
  })

  test("the pipeline is valued on its risk-adjusted value plus net cash, and P/E on the next four quarters", () => {
    const valuation = [
      ...profitable,
      change("pipeline_value_bn", 10, "valuation", { low: 5, high: 15 }),
      change("pe_multiple", 10, "valuation", { low: 9, high: 11 }),
    ]
    const { valuation: data } = modelOf(valuation)
    // Net cash: cash and investments 15 at May 26, less debt 5, is 10 billion. Two billion shares.
    // Pipeline 10 billion: (10 + 10) ÷ 2 = $10 a share, at 5 and 15 billion $7.50 and $12.50.
    expect(data.missing).toBeUndefined()
    expect(data.methods.map((m) => m.key)).toEqual(["pipeline", "pe"])
    expect(data.methods[0]).toMatchObject({ key: "pipeline", label: "Pipeline plus net cash", basis: "risk-adjusted pipeline value, with 10.00 billion net cash" })
    expect(data.methods[0]!.multiple.unit).toBe("bn")
    near(data.methods[0]!.value.low, 7.5)
    near(data.methods[0]!.value.base, 10)
    near(data.methods[0]!.value.high, 12.5)
    // Earnings: 3.20 a quarter, 12.80 over the next four; at 9, 10 and 11 times, $115.20, $128 and $140.80.
    expect(data.methods[1]).toMatchObject({ key: "pe", basis: "GAAP EPS, next four quarters: 12.80" })
    near(data.methods[1]!.value.low, 115.2)
    near(data.methods[1]!.value.base, 128)
    near(data.methods[1]!.value.high, 140.8)
  })

  test("a company that loses money has no P/E, though its pipeline is still valued", () => {
    const losing = [...burning, change("pipeline_value_bn", 10, "valuation"), change("pe_multiple", 10, "valuation")]
    const { valuation: data } = modelOf(losing)
    // Net cash 10 from May 26 and a 10 billion pipeline: (10 + 10) ÷ 2 billion shares. Earnings are negative, so no P/E.
    expect(data.methods.map((m) => m.key)).toEqual(["pipeline"])
    near(data.methods[0]!.value.base, 10)
  })

  test("refuses a unit that is wrong for the pack", () => {
    const wrongRevenue = problems(company, [change("revenue_bn", 20e9)], { pack: "pipeline" })
    expect(wrongRevenue).toEqual([expect.stringContaining("2026-08 revenue_bn: 20000000000, 20000000000, 20000000000 falls outside 0 to 200")])
    const wrongPipeline = problems(company, [change("pipeline_value_bn", 10e9, "valuation")], { pack: "pipeline" })
    expect(wrongPipeline).toEqual([expect.stringContaining("valuation pipeline_value_bn: 10000000000")])
    expect(problems(company, [change("revenue_bn", 20)], { pack: "pipeline" })).toEqual([])
  })
})
