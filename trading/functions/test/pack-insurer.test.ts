import { describe, expect, test } from "bun:test"
import { World } from "@aryabhata/world"
import { DummyVenue } from "@aryabhata/venue-sdk"
import type { Company } from "../src/company"
import { packLines } from "../src/packs"
import { changeModel, contextOf, versionsOf } from "../src/company-model"
import { type Change, modelData, type ModelData, type ModelRow, packOf, PACK_LABEL } from "../src/model"
import { type Fact, type Reported, statements } from "../src/statements"

const fact = (start: string | undefined, end: string, val: number, filed = end): Fact => ({ start, end, val, filed, form: "10-Q" })
const units = (unit: string, facts: Fact[]) => ({ units: { [unit]: facts } })
/** Quarterly flows over four quarters ending May 2026 (the year before them ends a year earlier). */
const ENDS = ["2025-08-31", "2025-11-30", "2026-02-28", "2026-05-31"]
const STARTS = ["2025-06-01", "2025-09-01", "2025-12-01", "2026-03-01"]
const quarterly = (values: number[]) => ENDS.map((end, i) => fact(STARTS[i], end, values[i]!))
const balance = (values: number[]) => ENDS.map((end, i) => fact(undefined, end, values[i]!))

/**
 * A synthetic insurer with a May year end, in billions. Premiums 10, 11, 12, 13. Investments 100 at each quarter end,
 * so they earn 2 a quarter: 8% a year. Claims 6 a quarter; benefits and expenses 9.1, of which interest is 0.1, so
 * expenses are 3 a quarter. Revenue is premiums plus investment income, so other revenue is nothing. Equity 40, 41,
 * 42, 43 at each quarter end. Two billion diluted shares.
 */
const reported: Reported = {
  PremiumsEarnedNet: units("USD", quarterly([10e9, 11e9, 12e9, 13e9])),
  NetInvestmentIncome: units("USD", quarterly([2e9, 2e9, 2e9, 2e9])),
  PolicyholderBenefitsAndClaimsIncurredNet: units("USD", quarterly([6e9, 6e9, 6e9, 6e9])),
  BenefitsLossesAndExpenses: units("USD", quarterly([9.1e9, 9.1e9, 9.1e9, 9.1e9])),
  InterestExpense: units("USD", quarterly([0.1e9, 0.1e9, 0.1e9, 0.1e9])),
  Revenues: units("USD", quarterly([12e9, 13e9, 14e9, 15e9])),
  Investments: units("USD", balance([100e9, 100e9, 100e9, 100e9])),
  StockholdersEquity: units("USD", balance([40e9, 41e9, 42e9, 43e9])),
  WeightedAverageNumberOfDilutedSharesOutstanding: units("shares", quarterly([2e9, 2e9, 2e9, 2e9])),
}

const company: Company = {
  ticker: "TEST",
  cik: "0000000001",
  name: "TEST INSURANCE CORP",
  shortName: "Test Insurance",
  otherTickers: [],
  sic: 6331,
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
 * The assumptions of every forecast quarter. Worked out by hand for 2026-08, the first quarter: premiums 10 a year
 * earlier grown 20% to 12; claims 60% of that, 7.2; expenses 25%, 3.0; underwriting profit 1.8. Investments 100 a
 * year earlier grown 10% to 110; they earn 8% a year on the average of 100 and 110, 2.1 a quarter. Revenue 14.1.
 * Interest 0.1, so pretax income is 1.8 + 2.1 − 0.1 = 3.8. Tax 20% gives 3.04 of net income, 1.52 a share.
 */
const insurerEveryQuarter = FORECAST.flatMap((quarter) => [
  change("premium_growth_pct", 20, quarter),
  change("loss_ratio_pct", 60, quarter),
  change("expense_ratio_pct", 25, quarter),
  change("investment_growth_pct", 10, quarter),
  change("investment_yield_pct", 8, quarter),
  change("interest_expense_bn", 0.1, quarter),
  change("dividends_bn", 0.5, quarter),
  change("buybacks_bn", 1, quarter),
  change("tax_rate_pct", 20, quarter),
  change("diluted_shares_bn", 2, quarter),
  change("eps_adjustment", 0.1, quarter),
])

const near = (actual: number | undefined, expected: number) => {
  expect(actual).toBeDefined()
  expect(Math.abs(actual! - expected)).toBeLessThanOrEqual(Math.abs(expected) * 1e-6 + 1e-6)
}

/** A row's cell in a quarter. A row with no figure in any quarter is not shown at all, so it is undefined. */
function cell(data: ModelData, rows: ModelRow[], key: string, quarter: string) {
  const index = data.quarters.columns.findIndex((c) => c.key === quarter)
  return rows.find((r) => r.key === key)?.cells[index]
}
const statement = (data: ModelData, key: string, quarter: string) => cell(data, data.quarters.statements, key, quarter)?.v
const summary = (data: ModelData, key: string, quarter: string) => cell(data, data.quarters.summary, key, quarter)?.v
const scheduled = (data: ModelData, section: string, key: string, quarter: string) => {
  const index = data.quarters.columns.findIndex((c) => c.key === quarter)
  return data.quarters.schedules.find((r) => r.section === section && r.key === key)!.cells[index]!.v
}

describe("the insurer pack", () => {
  test("is chosen by SIC code, and says what it is called", () => {
    expect(packOf("PGR", undefined, 6331)).toBe("insurer")
    expect(packOf("MET", undefined, 6331)).toBe("insurer")
    expect(packOf("TRV", undefined, 6351)).toBe("insurer")
    expect(packOf("ZZZZ", undefined, 6500)).toBe("general")
    expect(packOf("PGR", "insurer")).toBe("insurer")
    expect(PACK_LABEL.insurer).toBe("Insurer model")
    const world = setup()
    expect(contextOf(world, company).pack).toBe("insurer")
  })

  test("works out the first forecast quarter by hand, from premiums to book value and return on equity", () => {
    const world = setup()
    const saved = changeModel(world, company, { changes: insurerEveryQuarter, reason: "first draft", pack: "insurer" })
    expect(saved.saved).toBe(true)
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    const quarter = "2026-08"
    near(statement(data, "insurer_premiums", quarter), 12e9)
    near(statement(data, "insurer_claims", quarter), 7.2e9)
    near(scheduled(data, "UNDERWRITING", "insurer_expenses", quarter), 3e9)
    near(summary(data, "underwriting_profit", quarter), 1.8e9)
    near(statement(data, "insurer_investment_income", quarter), 2.1e9)
    near(statement(data, "revenue", quarter), 14.1e9)
    near(statement(data, "pretax_income", quarter), 3.8e9)
    near(statement(data, "tax", quarter), 0.76e9)
    near(statement(data, "net_income", quarter), 3.04e9)
    near(summary(data, "eps", quarter), 1.52)
    near(summary(data, "eps_adjusted", quarter), 1.62)
    near(statement(data, "equity", quarter), 44.54e9)
    // Equity 44.54 over two billion shares; return is net income 3.04 × 4 over the average equity of 43 and 44.54.
    near(summary(data, "book_value_share", quarter), 22.27)
    expect(summary(data, "roe", quarter)).toBeCloseTo(12.16 / 43.77, 9)
    expect(summary(data, "premium_growth", quarter)).toBeCloseTo(0.2, 9)
    expect(summary(data, "loss_ratio", quarter)).toBeCloseTo(0.6, 9)
    expect(summary(data, "expense_ratio", quarter)).toBeCloseTo(0.25, 9)
    expect(summary(data, "combined_ratio", quarter)).toBeCloseTo(0.85, 9)
  })

  test("the schedules tie, and the equity roll holds across all four forecast quarters", () => {
    const world = setup()
    changeModel(world, company, { changes: insurerEveryQuarter, reason: "first draft", pack: "insurer" })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    const quarter = "2026-08"
    near(scheduled(data, "UNDERWRITING", "insurer_premiums", quarter)! - scheduled(data, "UNDERWRITING", "insurer_claims", quarter)! - scheduled(data, "UNDERWRITING", "insurer_expenses", quarter)!, scheduled(data, "UNDERWRITING", "underwriting_profit", quarter)!)
    const equity = (key: string, q: string) => scheduled(data, "EQUITY", key, q)!
    for (const q of FORECAST) {
      near(equity("s_equity_open", q) + equity("net_income", q) - equity("s_dividends", q) - equity("s_buybacks", q) + equity("s_equity_other", q), equity("equity", q))
    }
    // Equity: 43 + 3.04 − 1.5 = 44.54; then +3.264, +3.408 and +3.552 each less 1.5 for dividends and buybacks.
    near(equity("equity", "2027-05"), 50.264e9)
  })

  test("values the company on P/E for the next four quarters, and on P/B for the latest book value", () => {
    const world = setup()
    const valued = [...insurerEveryQuarter, change("pe_multiple", 20, "valuation", { low: 18, high: 22 }), change("pb_multiple", 2, "valuation", { low: 1.5, high: 2.5 })]
    changeModel(world, company, { changes: valued, reason: "valuation", pack: "insurer" })
    const { valuation } = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    // Adjusted EPS: 1.62 + 1.632 + 1.704 + 1.776 = 6.632 + 0.4 = 7.032 dollars a share, at 18x, 20x and 22x.
    // Q2 premiums 11 a year earlier grown 20% to 13.2: 13.2 × 0.15 = 1.98 underwriting, + 2.2 investment income − 0.1
    // interest = 4.08 pretax, 3.264 net, 1.632 a share. Q3 and Q4 follow the same way: 1.704 and 1.776.
    const pe = valuation.methods.find((m) => m.key === "pe")!
    expect(pe.basis).toBe("adjusted EPS, next four quarters: 7.03")
    expect(pe.value.base).toBeCloseTo(140.64, 6)
    expect(pe.value.low).toBeCloseTo(126.576, 6)
    expect(pe.value.high).toBeCloseTo(154.704, 6)
    // Book value a share at the latest reported quarter: 43 billion of equity over two billion shares is 21.50.
    const pb = valuation.methods.find((m) => m.key === "pb")!
    expect(pb).toMatchObject({ label: "Price / book", basis: "book a share, latest reported: 21.50" })
    expect(pb.value.base).toBeCloseTo(43, 6)
    expect(pb.value.low).toBeCloseTo(32.25, 6)
    expect(pb.value.high).toBeCloseTo(53.75, 6)
  })

  test("reads the history: loss, expense and combined ratios, and book value a share", () => {
    const data = modelData(company, [], contextOf(setup(), company))
    // August 2025: claims 6 on premiums 10; expenses are benefits 9.1 less claims 6 less interest 0.1, so 3.
    expect(summary(data, "loss_ratio", "2025-08")).toBeCloseTo(0.6, 9)
    expect(summary(data, "expense_ratio", "2025-08")).toBeCloseTo(0.3, 9)
    expect(summary(data, "combined_ratio", "2025-08")).toBeCloseTo(0.9, 9)
    near(summary(data, "underwriting_profit", "2025-08"), 1e9)
    // May 2026: equity 43 over two billion shares.
    near(summary(data, "book_value_share", "2026-05"), 21.5)
  })

  test("leaves a figure absent, not zero, when an assumption it needs is not given", () => {
    const world = setup()
    const withoutInvestments = insurerEveryQuarter.filter((c) => c.driver !== "investment_growth_pct" && c.driver !== "investment_yield_pct")
    changeModel(world, company, { changes: withoutInvestments, reason: "no investment view", pack: "insurer" })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    near(statement(data, "insurer_premiums", "2026-08"), 12e9)
    expect(statement(data, "revenue", "2026-08")).toBeUndefined()
    expect(statement(data, "pretax_income", "2026-08")).toBeUndefined()
  })

  test("warns when the combined ratio is above 100, and says underwriting loses money", () => {
    const world = setup()
    const loses = insurerEveryQuarter.map((c) => (c.driver === "loss_ratio_pct" ? { ...c, base: 80, low: 80, high: 80 } : c.driver === "expense_ratio_pct" ? { ...c, base: 30, low: 30, high: 30 } : c))
    changeModel(world, company, { changes: loses, reason: "a bad year", pack: "insurer" })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    // Claims 80% and expenses 30% of premiums is 110%.
    expect(data.warnings).toContain("Aug 26 combined ratio of 110.0% means underwriting loses money: claims and expenses are more than premiums.")
  })

  test("refuses a wrong unit: a loss ratio as a fraction is fine, but 600 percent is refused, and so is a P/B multiple of 50", () => {
    const world = setup()
    expect(() => changeModel(world, company, { changes: [change("loss_ratio_pct", 600)], reason: "x", pack: "insurer" })).toThrow("Nothing was changed")
    expect(() => changeModel(world, company, { changes: [change("pb_multiple", 50, "valuation")], reason: "x", pack: "insurer" })).toThrow("Nothing was changed")
    expect(() => changeModel(world, company, { changes: [change("loss_ratio_pct", 60)], reason: "x", pack: "insurer" })).not.toThrow()
  })
})
