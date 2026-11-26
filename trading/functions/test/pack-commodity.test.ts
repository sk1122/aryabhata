import { describe, expect, test } from "bun:test"
import { World } from "@aryabhata/world"
import { DummyVenue } from "@aryabhata/venue-sdk"
import type { Company } from "../src/company"
import { changeModel, contextOf, versionsOf } from "../src/company-model"
import { type Change, modelData, type ModelData, type ModelRow, packOf, PACK_LABEL, problems } from "../src/model"
import { type Fact, type Reported, statements } from "../src/statements"

const fact = (start: string | undefined, end: string, val: number, filed = end): Fact => ({ start, end, val, filed, form: "10-Q" })
const units = (unit: string, facts: Fact[]) => ({ units: { [unit]: facts } })
/** Quarterly flows over four quarters ending May 2026. */
const ENDS = ["2025-08-31", "2025-11-30", "2026-02-28", "2026-05-31"]
const STARTS = ["2025-06-01", "2025-09-01", "2025-12-01", "2026-03-01"]
const quarterly = (values: number[]) => ENDS.map((end, i) => fact(STARTS[i], end, values[i]!))
const balance = (values: number[]) => ENDS.map((end, i) => fact(undefined, end, values[i]!))

/**
 * A producer with a May year end that reports no operating income: revenue 10, 12, 14, 16 billion; pretax income 2, 2.5,
 * 3, 3.5; interest 1 a quarter; depreciation 2 a quarter; operating cash flow 4, 4.4, 4.8, 5.2; capital spending 3 a
 * quarter; dividends 1 a quarter; 2 billion diluted shares; tax 20% of pretax; cash 25, 26, 28, 30; debt 40 at each
 * quarter end. So EBITDA is pretax plus interest plus depreciation: 5, 5.5, 6, 6.5. Cash costs are revenue less EBITDA:
 * 5, 6.5, 8, 9.5.
 */
const reported: Reported = {
  Revenues: units("USD", quarterly([10e9, 12e9, 14e9, 16e9])),
  IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest: units("USD", quarterly([2e9, 2.5e9, 3e9, 3.5e9])),
  InterestExpense: units("USD", quarterly([1e9, 1e9, 1e9, 1e9])),
  DepreciationDepletionAndAmortization: units("USD", quarterly([2e9, 2e9, 2e9, 2e9])),
  IncomeTaxExpenseBenefit: units("USD", quarterly([0.4e9, 0.5e9, 0.6e9, 0.7e9])),
  NetIncomeLoss: units("USD", quarterly([1.6e9, 2e9, 2.4e9, 2.8e9])),
  NetCashProvidedByUsedInOperatingActivities: units("USD", quarterly([4e9, 4.4e9, 4.8e9, 5.2e9])),
  PaymentsToAcquirePropertyPlantAndEquipment: units("USD", quarterly([3e9, 3e9, 3e9, 3e9])),
  PaymentsOfDividendsCommonStock: units("USD", quarterly([1e9, 1e9, 1e9, 1e9])),
  WeightedAverageNumberOfDilutedSharesOutstanding: units("shares", quarterly([2e9, 2e9, 2e9, 2e9])),
  CashAndCashEquivalentsAtCarryingValue: units("USD", balance([25e9, 26e9, 28e9, 30e9])),
  LongTermDebtNoncurrent: units("USD", balance([40e9, 40e9, 40e9, 40e9])),
}

const company: Company = {
  ticker: "TEST",
  cik: "0000000002",
  name: "TEST MINING CORP",
  shortName: "Test Mining",
  otherTickers: [],
  sic: 1000,
  dates: [],
  consensus: [],
  filings: [{ filed: "2026-05-31", form: "10-Q", what: "Quarterly report", url: "https://www.sec.gov/q4" }],
  news: [],
  statements: statements(reported),
  notes: [],
  readAt: "2026-06-01T00:00:00Z",
}

const FORECAST = ["2026-08", "2026-11", "2027-02", "2027-05"]
const change = (driver: string, base: number, quarter = "2026-08", extra: Partial<Change> = {}): Change => ({ quarter, driver, low: base, base, high: base, why: "test", ...extra })
const setup = () => new World({ path: ":memory:", venues: [new DummyVenue()] })

/** The assumptions of the first forecast quarter, worked out by hand in the test below. */
const firstQuarter: Change[] = [
  change("volume_growth_pct", 5),
  change("price_change_pct", 15),
  change("unit_cost_change_pct", 10),
  change("da_bn", 2),
  change("interest_expense_bn", 1),
  change("other_income_bn", 0.2),
  change("tax_rate_pct", 20),
  change("diluted_shares_bn", 2),
  change("cash_conversion_pct", 80),
  change("capex_bn", 3),
  change("dividends_bn", 1),
  change("buybacks_bn", 0.5),
  change("debt_raised_bn", 2),
]

/** The same assumptions in all four forecast quarters. */
const everyQuarter = FORECAST.flatMap((quarter) => firstQuarter.map((c) => ({ ...c, quarter })))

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

describe("the commodity pack", () => {
  test("is chosen by SIC code, and a pack chosen by hand wins", () => {
    expect(packOf("XOM", undefined, 2911)).toBe("commodity")
    expect(packOf("EOG", undefined, 1311)).toBe("commodity")
    expect(packOf("FCX", undefined, 1000)).toBe("commodity")
    expect(packOf("NUE", undefined, 3312)).toBe("commodity")
    expect(packOf("XOM", undefined, 2800)).toBe("commodity")
    expect(packOf("XOM", undefined, 2899)).toBe("commodity")
    expect(packOf("XOM", undefined, 1500)).toBe("general")
    expect(packOf("XOM", "general", 2911)).toBe("general")
    expect(PACK_LABEL.commodity).toBe("Commodity model")
  })

  test("works out the first forecast quarter by hand, from revenue to net debt", () => {
    const world = setup()
    const saved = changeModel(world, company, { changes: firstQuarter, reason: "first draft", pack: "commodity" })
    expect(saved.saved).toBe(true)
    expect(contextOf(world, company).pack).toBe("commodity")
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    // Revenue: 10 a year earlier, times 1.05 volume and 1.15 price: 12.075.
    near(statement(data, "revenue", "2026-08"), 12.075e9)
    // Cash costs: 5 a year earlier, times 1.05 volume and 1.10 unit cost: 5.775. EBITDA: 12.075 − 5.775 = 6.3.
    near(cell(data, data.quarters.summary, "ebitda", "2026-08").v, 6.3e9)
    near(cell(data, data.quarters.summary, "ebitda_margin", "2026-08").v, 6.3 / 12.075)
    // Operating income: 6.3 − depreciation 2 = 4.3. Pretax: 4.3 − interest 1 + other income 0.2 = 3.5.
    near(statement(data, "operating_income", "2026-08"), 4.3e9)
    near(statement(data, "pretax_income", "2026-08"), 3.5e9)
    // Tax: 20% of 3.5 is 0.7; net income 2.8; EPS: 2.8 over 2 billion shares is 1.40.
    near(statement(data, "tax", "2026-08"), 0.7e9)
    near(statement(data, "net_income", "2026-08"), 2.8e9)
    near(statement(data, "eps", "2026-08"), 1.4)
    // Operating cash flow: EBITDA 6.3 times 80% is 5.04. Free cash flow: 5.04 − capital spending 3 = 2.04.
    near(statement(data, "operating_cash_flow", "2026-08"), 5.04e9)
    near(cell(data, data.quarters.summary, "free_cash_flow", "2026-08").v, 2.04e9)
    // Cash: 30 + 2.04 − dividends 1 − buybacks 0.5 + debt raised 2 = 32.54. Debt: 40 + 2 = 42. Net debt: 42 − 32.54 = 9.46.
    near(statement(data, "cash", "2026-08"), 32.54e9)
    near(scheduled(data, "DEBT", "s_debt_close", "2026-08"), 42e9)
    near(cell(data, data.quarters.summary, "net_debt", "2026-08").v, 9.46e9)
  })

  test("the schedules tie: each closing is its opening plus the flows in, less the flows out", () => {
    const world = setup()
    changeModel(world, company, { changes: firstQuarter, reason: "first draft", pack: "commodity" })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    const quarter = "2026-08"
    const cash = (key: string) => scheduled(data, "CASH", key, quarter)!
    near(cash("s_cash_open") + cash("operating_cash_flow") - cash("capex") - cash("s_dividends") - cash("s_buybacks") + cash("s_debt_raised"), cash("cash"))
    near(scheduled(data, "DEBT", "s_debt_open", quarter)! + scheduled(data, "DEBT", "s_debt_raised", quarter)!, scheduled(data, "DEBT", "s_debt_close", quarter)!)
  })

  test("history: EBITDA falls back to pretax income plus interest plus depreciation, and other income is left absent", () => {
    const world = setup()
    const data = modelData(company, [], contextOf(world, company))
    // The last reported quarter: pretax 3.5 plus interest 1 plus depreciation 2 is EBITDA 6.5 on revenue 16, so cash costs 9.5.
    near(cell(data, data.quarters.summary, "ebitda", "2026-05").v, 6.5e9)
    near(cell(data, data.quarters.summary, "ebitda_margin", "2026-05").v, 6.5 / 16)
    near(statement(data, "cash", "2026-05"), 30e9)
    expect(cell(data, data.quarters.drivers, "cash_conversion_pct", "2026-05").v).toBeCloseTo(80, 9)
    // No operating income is reported, so other income cannot be separated from the pretax total.
    expect(data.quarters.drivers.some((r) => r.key === "other_income_bn")).toBe(false)
    expect(data.quarters.statements.some((r) => r.key === "operating_income")).toBe(false)
  })

  test("a figure whose inputs are missing is absent, not zero", () => {
    const world = setup()
    const withoutCapex = firstQuarter.filter((c) => c.driver !== "capex_bn")
    changeModel(world, company, { changes: withoutCapex, reason: "no capital spending yet", pack: "commodity" })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    near(statement(data, "operating_cash_flow", "2026-08"), 5.04e9)
    expect(cell(data, data.quarters.summary, "free_cash_flow", "2026-08").v).toBeUndefined()
    expect(statement(data, "cash", "2026-08")).toBeUndefined()
  })

  test("warns when forecast cash goes below zero, and says how far", () => {
    const world = setup()
    const spend = [...firstQuarter.filter((c) => c.driver !== "capex_bn"), change("capex_bn", 40)]
    changeModel(world, company, { changes: spend, reason: "a big build", pack: "commodity" })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    // Cash 30 + operating cash flow 5.04 − capital spending 40 − dividends 1 − buybacks 0.5 + debt raised 2 = −4.46.
    expect(data.warnings).toContain("Aug 26 cash would be −4.46 billion: add funding.")
  })

  test("valuation: EV/EBITDA, price to free cash flow and P/E on the next four quarters, by hand", () => {
    const world = setup()
    // Each forecast quarter grows from the same quarter a year before, so the four quarters are:
    // EBITDA 6.3, 6.9825, 7.665, 8.3475 (sum 29.295); free cash flow 2.04, 2.586, 3.132, 3.678 (sum 11.436);
    // net income 2.8, 3.346, 3.892, 4.438 (sum 14.476, EPS 7.238 on 2 billion shares each quarter).
    const multiples = [change("ev_ebitda_multiple", 8, "valuation"), change("pfcf_multiple", 15, "valuation"), change("pe_multiple", 20, "valuation")]
    changeModel(world, company, { changes: [...everyQuarter, ...multiples], reason: "valuation", pack: "commodity" })
    const { valuation } = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    const method = (key: string) => valuation.methods.find((m) => m.key === key)!
    // Enterprise value: 29.295 × 8 = 234.36, less net debt 40 − 30 = 10, over 2 billion shares: 112.18 dollars.
    expect(method("ev_ebitda").basis).toContain("EBITDA, next four quarters:")
    expect(method("ev_ebitda").basis).toContain("net debt 10.00 billion")
    expect(method("ev_ebitda").value.base).toBeCloseTo(112.18, 6)
    // Price to free cash flow: 11.436 over 2 billion shares is 5.718 a share, times 15: 85.77 dollars.
    expect(method("pfcf").value.base).toBeCloseTo(85.77, 6)
    // P/E: 7.238 a share, times 20: 144.76 dollars. Adjusted EPS is not forecast here, so GAAP is used.
    expect(method("pe").basis).toBe("GAAP EPS, next four quarters: 7.24")
    expect(method("pe").value.base).toBeCloseTo(144.76, 6)
    expect(valuation.missing).toBeUndefined()
  })

  test("refuses a wrong unit, such as dollars typed for billions, and a growth rate out of range", () => {
    const world = setup()
    changeModel(world, company, { changes: firstQuarter, reason: "first draft", pack: "commodity" })
    const dollars = problems(company, [change("da_bn", 2e9)], { pack: "commodity" })
    expect(dollars).toHaveLength(1)
    expect(dollars[0]).toContain("2026-08 da_bn")
    expect(dollars[0]).toContain("falls outside 0 to 80")
    expect(problems(company, [change("price_change_pct", -200)], { pack: "commodity" })[0]).toContain("falls outside -90 to 500")
    expect(problems(company, [change("da_bn", 2)], { pack: "commodity" })).toEqual([])
  })
})
