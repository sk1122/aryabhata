import { describe, expect, test } from "bun:test"
import { World } from "@aryabhata/world"
import { DummyVenue } from "@aryabhata/venue-sdk"
import type { Company } from "../src/company"
import { changeModel, contextOf, versionsOf } from "../src/company-model"
import { type Change, type ModelCell, type ModelData, type ModelRow, modelData, packOf, PACK_LABEL, problems } from "../src/model"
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
 * A trust with a May year end and four reported quarters, in billions: revenue 10, 12, 14, 16; operating income 4 a
 * quarter; depreciation 1; interest 1; pretax income and net income 3; gains on sales 0.5; dividends 1.00 a share; two
 * billion shares. Real estate 100, 110, 120, 130; debt 40 at each quarter end; cash 25, 26, 28, 30.
 */
const reported: Reported = {
  Revenues: units("USD", quarterly([10e9, 12e9, 14e9, 16e9])),
  OperatingIncomeLoss: units("USD", quarterly([4e9, 4e9, 4e9, 4e9])),
  DepreciationDepletionAndAmortization: units("USD", quarterly([1e9, 1e9, 1e9, 1e9])),
  InterestExpense: units("USD", quarterly([1e9, 1e9, 1e9, 1e9])),
  IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest: units("USD", quarterly([3e9, 3e9, 3e9, 3e9])),
  NetIncomeLoss: units("USD", quarterly([3e9, 3e9, 3e9, 3e9])),
  WeightedAverageNumberOfDilutedSharesOutstanding: units("shares", quarterly([2e9, 2e9, 2e9, 2e9])),
  GainLossOnSaleOfProperties: units("USD", quarterly([0.5e9, 0.5e9, 0.5e9, 0.5e9])),
  CommonStockDividendsPerShareCashPaid: units("USD/shares", quarterly([1, 1, 1, 1])),
  RealEstateInvestmentPropertyNet: units("USD", balance([100e9, 110e9, 120e9, 130e9])),
  LongTermDebt: units("USD", balance([40e9, 40e9, 40e9, 40e9])),
  CashAndCashEquivalentsAtCarryingValue: units("USD", balance([25e9, 26e9, 28e9, 30e9])),
}

const company: Company = {
  ticker: "TEST",
  cik: "0000000001",
  name: "TEST TRUST",
  shortName: "Test",
  sic: 6798,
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
/** The reported figures without the tags listed. */
const without = (...tags: string[]): Reported => Object.fromEntries(Object.entries(reported).filter(([tag]) => !tags.includes(tag)))
const setup = () => new World({ path: ":memory:", venues: [new DummyVenue()] })
const PACK = { pack: "reit" }

/** The assumptions of one forecast quarter: 20% revenue growth on a year earlier, a 50% EBITDA margin, and so on. */
const assumedIn = (quarter: string): Change[] => [
  change("revenue_growth_pct", 20, quarter),
  change("ebitda_margin_pct", 50, quarter),
  change("da_bn", 1, quarter),
  change("interest_rate_pct", 8, quarter),
  change("gains_bn", 0.5, quarter),
  change("maintenance_capex_bn", 0.4, quarter),
  change("acquisitions_bn", 2, quarter),
  change("dividend_per_share", 1.5, quarter),
  change("diluted_shares_bn", 2, quarter),
]
const everyQuarter = FORECAST.flatMap(assumedIn)

const near = (actual: number | undefined, expected: number) => {
  expect(actual).toBeDefined()
  expect(Math.abs(actual! - expected)).toBeLessThanOrEqual(Math.abs(expected) * 1e-6 + 1e-6)
}

/** A row's cell for a quarter: empty when the row has no figures at all, so a missing figure reads as undefined. */
function cell(data: ModelData, rows: ModelRow[], key: string, quarter: string): ModelCell {
  const index = data.quarters.columns.findIndex((c) => c.key === quarter)
  return rows.find((r) => r.key === key)?.cells[index] ?? {}
}
const statement = (data: ModelData, key: string, quarter: string) => cell(data, data.quarters.statements, key, quarter).v
const summaryOf = (data: ModelData, key: string, quarter: string) => cell(data, data.quarters.summary, key, quarter).v
const scheduled = (data: ModelData, section: string, key: string, quarter: string) => {
  const index = data.quarters.columns.findIndex((c) => c.key === quarter)
  return data.quarters.schedules.find((r) => r.section === section && r.key === key)!.cells[index]!.v
}

describe("the property trust pack", () => {
  test("is chosen by SIC code 6798, and a pack chosen by hand wins", () => {
    expect(packOf("PLD", undefined, 6798)).toBe("reit")
    expect(packOf("O", undefined, 6798)).toBe("reit")
    expect(packOf("PLD")).toBe("general")
    expect(packOf("PLD", "general", 6798)).toBe("general")
    expect(PACK_LABEL.reit).toBe("Property trust model")
  })

  test("reads the history: EBITDA margin, the rate on debt, debt, FFO and FFO a share", () => {
    const data = modelData(company, [], PACK)
    // EBITDA is operating income plus depreciation: 4 + 1 over revenue 16 in May 2026.
    near(summaryOf(data, "ebitda_margin", "2026-05"), 5 / 16)
    // Interest of 1 a quarter, four times over the debt of 40 at the quarter before: 10% a year.
    expect(cell(data, data.quarters.drivers, "interest_rate_pct", "2026-05").v).toBeCloseTo(10, 9)
    near(statement(data, "debt", "2026-05"), 40e9)
    // Net income 3, plus depreciation 1, less the gain of 0.5: FFO 3.5 billion, 1.75 a share on two billion shares.
    near(summaryOf(data, "ffo", "2026-05"), 3.5e9)
    near(summaryOf(data, "ffo_per_share", "2026-05"), 1.75)
    near(summaryOf(data, "net_debt", "2026-05"), 10e9)
    near(statement(data, "property", "2026-05"), 130e9)
  })

  test("works out the first forecast quarter by hand, from revenue to the balances", () => {
    const world = setup()
    const saved = changeModel(world, company, { changes: everyQuarter, reason: "first draft", pack: "reit" })
    expect(saved.saved).toBe(true)
    expect(contextOf(world, company).pack).toBe("reit")
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    // Revenue 10 a year earlier grown 20%; EBITDA 50% of it, less depreciation 1: operating income 5.
    near(statement(data, "revenue", "2026-08"), 12e9)
    near(statement(data, "operating_income", "2026-08"), 5e9)
    // Interest 8% a year on debt of 40, a quarter of it: 0.8. Pretax 5 − 0.8 + gains 0.5 = 4.7, taxed at nothing.
    near(statement(data, "interest", "2026-08"), 0.8e9)
    near(statement(data, "pretax_income", "2026-08"), 4.7e9)
    near(statement(data, "net_income", "2026-08"), 4.7e9)
    near(statement(data, "eps", "2026-08"), 2.35)
    // FFO 4.7 + depreciation 1 − gains 0.5 = 5.2, or 2.60 on two billion shares. AFFO takes 0.4 of maintenance: 4.8, 2.40.
    near(summaryOf(data, "ffo", "2026-08"), 5.2e9)
    near(summaryOf(data, "ffo_per_share", "2026-08"), 2.6)
    near(summaryOf(data, "affo_per_share", "2026-08"), 2.4)
    // Dividends of 1.50 on AFFO of 2.40 a share: 62.5% of AFFO is paid out.
    near(summaryOf(data, "payout", "2026-08"), 0.625)
    // Property 130 + acquisitions 2 + maintenance 0.4 − depreciation 1 = 131.4. Debt 40 unchanged, cash held at 30.
    near(statement(data, "property", "2026-08"), 131.4e9)
    near(statement(data, "debt", "2026-08"), 40e9)
    near(statement(data, "cash", "2026-08"), 30e9)
    near(summaryOf(data, "net_debt", "2026-08"), 10e9)
  })

  test("the schedules tie: each closing is its opening plus the flows in, less the flows out", () => {
    const world = setup()
    changeModel(world, company, { changes: everyQuarter, reason: "first draft", pack: "reit" })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    const quarter = "2026-08"
    const property = (key: string) => scheduled(data, "PROPERTY", key, quarter)!
    near(property("s_property_open") + property("s_acquisitions") + property("s_maintenance") - property("depreciation"), property("property"))
    const debt = (key: string) => scheduled(data, "DEBT", key, quarter)!
    near(debt("s_debt_open") + debt("s_debt_raised"), debt("debt"))
    const funds = (key: string) => scheduled(data, "FUNDS FROM OPERATIONS", key, quarter)!
    near(funds("net_income") + funds("depreciation") + funds("s_gains_deducted"), funds("ffo"))
    near(funds("ffo") - funds("s_maintenance"), funds("affo"))
  })

  test("each valuation method by hand: FFO, AFFO and P/E on the next four quarters", () => {
    const world = setup()
    const multiples = [
      change("pffo_multiple", 20, "valuation", { low: 18, high: 22 }),
      change("paffo_multiple", 20, "valuation", { low: 18, high: 22 }),
      change("pe_multiple", 20, "valuation", { low: 18, high: 22 }),
    ]
    changeModel(world, company, { changes: [...everyQuarter, ...multiples], reason: "valuation", pack: "reit" })
    const { valuation } = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    // Revenue 12, 14.4, 16.8, 19.2 billion; FFO 5.2, 6.4, 7.6, 8.8 billion, or 2.60, 3.20, 3.80, 4.40 a share: 14.00 in all.
    // AFFO takes 0.4 a quarter: 2.40, 3.00, 3.60, 4.20, or 13.20 in all. Net income 4.7, 5.9, 7.1, 8.3: EPS 13.00 in all.
    expect(valuation.missing).toBeUndefined()
    expect(valuation.methods.map((m) => m.key)).toEqual(["pffo", "paffo", "pe"])
    const [ffo, affo, earnings] = valuation.methods
    expect(ffo!.basis).toBe("FFO a share, next four quarters: 14.00")
    near(ffo!.value.low, 14 * 18)
    near(ffo!.value.base, 14 * 20)
    near(ffo!.value.high, 14 * 22)
    expect(affo!.basis).toBe("AFFO a share, next four quarters: 13.20")
    near(affo!.value.base, 13.2 * 20)
    expect(earnings!.basis).toBe("GAAP EPS, next four quarters: 13.00")
    near(earnings!.value.base, 13 * 20)
    expect(valuation.sensitivity!.rowLabel).toBe("FFO a share, next four quarters")
  })

  test("refuses a wrong unit: depreciation given as dollars is far outside its range", () => {
    const refused = problems(company, [change("da_bn", 1e9)], PACK)
    expect(refused).toEqual([expect.stringContaining("falls outside 0 to 32")])
    expect(problems(company, [change("da_bn", 1)], PACK)).toEqual([])
  })

  test("reads a trust's own tags where the shared ones are missing: notes and loans, operating interest", () => {
    // A trust that files notes and loans payable under its own tags, and operating interest rather than interest.
    const filed: Reported = {
      ...without("LongTermDebt", "InterestExpense"),
      NotesPayable: units("USD", balance([38e9, 38e9, 38e9, 38e9])),
      LoansPayable: units("USD", balance([2e9, 2e9, 2e9, 2e9])),
      InterestExpenseOperating: units("USD", quarterly([1e9, 1e9, 1e9, 1e9])),
    }
    const other: Company = { ...company, statements: statements(filed, undefined, packLines()) }
    const data = modelData(other, [], PACK)
    near(statement(data, "debt", "2026-05"), 40e9)
    near(summaryOf(data, "net_debt", "2026-05"), 10e9)
    expect(cell(data, data.quarters.drivers, "interest_rate_pct", "2026-05").v).toBeCloseTo(10, 9)
  })

  test("without a gains tag there is no FFO history, and a forecast takes no gains unless one is set", () => {
    const other: Company = { ...company, statements: statements(without("GainLossOnSaleOfProperties"), undefined, packLines()) }
    const history = modelData(other, [], PACK)
    expect(summaryOf(history, "ffo", "2026-05")).toBeUndefined()
    const world = setup()
    const plain = FORECAST.flatMap((quarter) => assumedIn(quarter).filter((c) => c.driver !== "gains_bn"))
    changeModel(world, other, { changes: plain, reason: "no gains", pack: "reit" })
    const data = modelData(other, versionsOf(world, "TEST"), contextOf(world, other))
    // Revenue 12, operating income 5 and interest 0.8: pretax and net income 4.2, FFO 4.2 + 1 = 5.2 with no gains.
    near(statement(data, "net_income", "2026-08"), 4.2e9)
    near(summaryOf(data, "ffo", "2026-08"), 5.2e9)
  })
})
