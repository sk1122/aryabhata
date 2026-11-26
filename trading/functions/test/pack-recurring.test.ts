import { describe, expect, test } from "bun:test"
import { World } from "@aryabhata/world"
import { DummyVenue } from "@aryabhata/venue-sdk"
import type { Company } from "../src/company"
import { changeModel, contextOf, versionsOf } from "../src/company-model"
import { packLines } from "../src/packs"
import { type Change, modelData, type ModelData, type ModelRow, packOf, PACK_LABEL, problems } from "../src/model"
import { type Fact, type Reported, statements } from "../src/statements"

const fact = (start: string | undefined, end: string, val: number, filed = end): Fact => ({ start, end, val, filed, form: "10-Q" })
const units = (unit: string, facts: Fact[]) => ({ units: { [unit]: facts } })
/** Four reported quarters ending May 2026, the year before them ending a year earlier. */
const ENDS = ["2025-08-31", "2025-11-30", "2026-02-28", "2026-05-31"]
const STARTS = ["2025-06-01", "2025-09-01", "2025-12-01", "2026-03-01"]
const quarterly = (values: number[]) => ENDS.map((end, i) => fact(STARTS[i], end, values[i]!))
const balance = (values: number[]) => ENDS.map((end, i) => fact(undefined, end, values[i]!))

/**
 * A software company with a May year end, in billions. Revenue 10, 12, 14, 16. Cost of revenue is reported and gross
 * profit is not, so gross profit is revenue less cost: 7, 8.4, 9.8, 11.2. Research and development is 20% of revenue,
 * sales and marketing 30%, general and admin 10%, so operating income is 10%: 1, 1.2, 1.4, 1.6. Other income is 0.2 a
 * quarter. Operating cash flow 4 and capital spending 1 a quarter. Deferred revenue, current and noncurrent: 24, 25,
 * 26, 29 at each quarter end (current 20, 21, 22, 24; noncurrent 4, 4, 4, 5). Debt 40, cash 25, 26, 28, 30.
 */
const reported: Reported = {
  Revenues: units("USD", quarterly([10e9, 12e9, 14e9, 16e9])),
  CostOfRevenue: units("USD", quarterly([3e9, 3.6e9, 4.2e9, 4.8e9])),
  ResearchAndDevelopmentExpense: units("USD", quarterly([2e9, 2.4e9, 2.8e9, 3.2e9])),
  SellingAndMarketingExpense: units("USD", quarterly([3e9, 3.6e9, 4.2e9, 4.8e9])),
  GeneralAndAdministrativeExpense: units("USD", quarterly([1e9, 1.2e9, 1.4e9, 1.6e9])),
  OperatingIncomeLoss: units("USD", quarterly([1e9, 1.2e9, 1.4e9, 1.6e9])),
  IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest: units("USD", quarterly([1.2e9, 1.4e9, 1.6e9, 1.8e9])),
  NetCashProvidedByUsedInOperatingActivities: units("USD", quarterly([4e9, 4e9, 4e9, 4e9])),
  PaymentsToAcquirePropertyPlantAndEquipment: units("USD", quarterly([1e9, 1e9, 1e9, 1e9])),
  WeightedAverageNumberOfDilutedSharesOutstanding: units("shares", quarterly([2e9, 2e9, 2e9, 2e9])),
  ContractWithCustomerLiabilityCurrent: units("USD", balance([20e9, 21e9, 22e9, 24e9])),
  ContractWithCustomerLiabilityNoncurrent: units("USD", balance([4e9, 4e9, 4e9, 5e9])),
  LongTermDebtNoncurrent: units("USD", balance([40e9, 40e9, 40e9, 40e9])),
  CashAndCashEquivalentsAtCarryingValue: units("USD", balance([25e9, 26e9, 28e9, 30e9])),
}

const company: Company = {
  ticker: "TEST",
  cik: "0000000002",
  name: "TEST SOFTWARE CORP",
  shortName: "Test Software",
  otherTickers: [],
  sic: 7372,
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

/** The same assumptions in every forecast quarter: 20% growth, the same cost ratios, and a 20% deferred revenue growth. */
const steady: [string, number][] = [
  ["revenue_growth_pct", 20],
  ["gross_margin_pct", 70],
  ["r_and_d_pct", 20],
  ["sales_marketing_pct", 30],
  ["admin_pct", 10],
  ["other_opex_pct", 0],
  ["other_income_bn", 0.2],
  ["tax_rate_pct", 20],
  ["diluted_shares_bn", 2],
  ["eps_adjustment", 0.1],
  ["fcf_margin_pct", 25],
  ["deferred_revenue_growth_pct", 20],
]
const everyQuarter = FORECAST.flatMap((quarter) => steady.map(([driver, base]) => change(driver, base, quarter)))

const near = (actual: number | undefined, expected: number) => {
  expect(actual).toBeDefined()
  expect(Math.abs(actual! - expected)).toBeLessThanOrEqual(Math.abs(expected) * 1e-6 + 1e-6)
}

/** A row's figure for a quarter; a row with no figure at all is not in the table, so its value is undefined. */
function cell(data: ModelData, rows: ModelRow[], key: string, quarter: string) {
  const index = data.quarters.columns.findIndex((c) => c.key === quarter)
  return rows.find((r) => r.key === key)?.cells[index]
}
const statement = (data: ModelData, key: string, quarter: string) => cell(data, data.quarters.statements, key, quarter)?.v
const summary = (data: ModelData, key: string, quarter: string) => cell(data, data.quarters.summary, key, quarter)?.v
const driver = (data: ModelData, key: string, quarter: string) => cell(data, data.quarters.drivers, key, quarter)?.v
const scheduled = (data: ModelData, section: string, key: string, quarter: string) => {
  const index = data.quarters.columns.findIndex((c) => c.key === quarter)
  return data.quarters.schedules.find((r) => r.section === section && r.key === key)?.cells[index]?.v
}

/** The reported figures without some tags, so a company that does not report them. */
const without = (...tags: string[]): Reported => Object.fromEntries(Object.entries(reported).filter(([key]) => !tags.includes(key)))

/** The model with the given changes, or with no assumptions at all, which shows the reported history only. */
function modelWith(changes: Change[], source: Company = company) {
  if (!changes.length) return modelData(source, [], { pack: "recurring" })
  const world = setup()
  const saved = changeModel(world, source, { changes, reason: "test", pack: "recurring" })
  expect(saved.saved).toBe(true)
  return modelData(source, versionsOf(world, "TEST"), contextOf(world, source))
}

describe("the recurring revenue pack", () => {
  test("is chosen by its SIC codes, and a chosen pack wins", () => {
    expect(packOf("CRM", undefined, 7372)).toBe("recurring")
    expect(packOf("VZ", undefined, 4813)).toBe("recurring")
    expect(packOf("XYZ", undefined, 6282)).toBe("recurring")
    expect(packOf("ORCL", undefined, 7372)).toBe("capacity")
    expect(packOf("CRM", "general", 7372)).toBe("general")
    expect(PACK_LABEL.recurring).toBe("Recurring revenue model")
  })

  test("works out the first forecast quarter by hand, from revenue to billings", () => {
    // Revenue 10 a year earlier grown 20%: 12. Gross profit 70%: 8.4. Research and development 20%: 2.4; sales and
    // marketing 30%: 3.6; general and admin 10%: 1.2; other operating expense 0. Operating income 8.4 − 7.2 = 1.2, a
    // margin of 10%. Other income 0.2: pretax income 1.4. Tax 20%: 0.28; net income 1.12; over 2 billion shares,
    // EPS 0.56 (0.66 adjusted with 0.1 added).
    // Free cash flow 25% of revenue: 3.0, a margin of 25%. Rule of 40: growth 20 + margin 25 = 45.
    // Deferred revenue: a year earlier 24 grown 20%: 28.8. Billings: revenue 12 + deferred 28.8 − 29 before = 11.8.
    const data = modelWith(everyQuarter)
    const q = "2026-08"
    near(statement(data, "revenue", q), 12e9)
    near(statement(data, "gross_profit", q), 8.4e9)
    near(statement(data, "r_and_d", q), 2.4e9)
    near(statement(data, "recurring_sales_marketing", q), 3.6e9)
    near(statement(data, "recurring_general_admin", q), 1.2e9)
    near(statement(data, "operating_income", q), 1.2e9)
    near(statement(data, "pretax_income", q), 1.4e9)
    near(statement(data, "tax", q), 0.28e9)
    near(statement(data, "net_income", q), 1.12e9)
    near(statement(data, "eps", q), 0.56)
    near(statement(data, "shares", q), 2e9)
    near(summary(data, "eps_adjusted", q), 0.66)
    near(summary(data, "free_cash_flow", q), 3e9)
    near(summary(data, "fcf_margin", q), 0.25)
    near(summary(data, "rule_of_40", q), 45)
    near(summary(data, "gross_margin", q), 0.7)
    near(summary(data, "margin", q), 0.1)
    near(summary(data, "growth", q), 0.2)
    near(summary(data, "deferred", q), 28.8e9)
    near(summary(data, "billings", q), 11.8e9)
    near(scheduled(data, "DEFERRED REVENUE", "s_deferred_open", q), 29e9)
    near(scheduled(data, "DEFERRED REVENUE", "s_recognised", q), 12e9)
  })

  test("the deferred revenue schedule ties in every quarter, reported and forecast", () => {
    const data = modelWith(everyQuarter)
    for (const quarter of ["2025-11", "2026-02", "2026-05", ...FORECAST]) {
      const open = scheduled(data, "DEFERRED REVENUE", "s_deferred_open", quarter)!
      const billings = scheduled(data, "DEFERRED REVENUE", "billings", quarter)!
      const recognised = scheduled(data, "DEFERRED REVENUE", "s_recognised", quarter)!
      near(open + billings - recognised, scheduled(data, "DEFERRED REVENUE", "deferred", quarter)!)
    }
    // Reported billings: Nov 25 is revenue 12 + deferred 25 − 24 before = 13.
    near(scheduled(data, "DEFERRED REVENUE", "billings", "2025-11"), 13e9)
    near(scheduled(data, "DEFERRED REVENUE", "billings", "2026-05"), 19e9)
  })

  test("the cost history comes from the filings: gross profit where it is not reported, and other expense as the remainder", () => {
    const data = modelWith([])
    // May 26: gross profit 16 − cost 4.8 = 11.2, research and development 20%, general and admin 10%, and nothing left
    // over once operating income of 1.6 is reached.
    near(statement(data, "gross_profit", "2026-05"), 11.2e9)
    near(driver(data, "gross_margin_pct", "2026-05"), 70)
    near(driver(data, "r_and_d_pct", "2026-05"), 20)
    near(driver(data, "admin_pct", "2026-05"), 10)
    near(driver(data, "other_opex_pct", "2026-05"), 0)
    near(driver(data, "other_income_bn", "2026-05"), 0.2)
    // Free cash flow 4 − 1 = 3 a quarter: 18.75% of May's 16.
    near(summary(data, "free_cash_flow", "2026-05"), 3e9)
    near(summary(data, "fcf_margin", "2026-05"), 3 / 16)
    near(summary(data, "deferred", "2026-05"), 29e9)
  })

  test("general and admin is selling, general and admin less selling and marketing where no split is given", () => {
    const merged: Company = {
      ...company,
      statements: statements(
        {
          ...without("GeneralAndAdministrativeExpense"),
          SellingGeneralAndAdministrativeExpense: units("USD", quarterly([4e9, 4.8e9, 5.6e9, 6.4e9])),
        },
        undefined,
        packLines(),
      ),
    }
    const data = modelWith([], merged)
    // May 26: selling, general and admin 6.4 less selling and marketing 4.8 is 1.6, 10% of 16.
    near(driver(data, "admin_pct", "2026-05"), 10)
    near(statement(data, "admin", "2026-05"), 6.4e9)
  })

  test("a company that gives selling, general and admin only has no general and admin history, rather than a guess", () => {
    const merged: Company = {
      ...company,
      statements: statements(
        {
          ...without("SellingAndMarketingExpense", "GeneralAndAdministrativeExpense"),
          SellingGeneralAndAdministrativeExpense: units("USD", quarterly([4e9, 4.8e9, 5.6e9, 6.4e9])),
        },
        undefined,
        packLines(),
      ),
    }
    const data = modelWith([], merged)
    expect(driver(data, "admin_pct", "2026-05")).toBeUndefined()
    expect(driver(data, "r_and_d_pct", "2026-05")).toBeCloseTo(20, 6)
  })

  test("a forecast with no gross margin assumption leaves operating income, earnings and EPS absent, not zero", () => {
    const data = modelWith(everyQuarter.filter((c) => c.driver !== "gross_margin_pct"))
    expect(statement(data, "gross_profit", "2026-08")).toBeUndefined()
    expect(statement(data, "operating_income", "2026-08")).toBeUndefined()
    expect(statement(data, "net_income", "2026-08")).toBeUndefined()
    expect(summary(data, "eps", "2026-08")).toBeUndefined()
    // Revenue, deferred revenue and billings do not depend on the margin, so they stay.
    near(statement(data, "revenue", "2026-08"), 12e9)
    near(summary(data, "billings", "2026-08"), 11.8e9)
  })

  test("P/E on the next four quarters' adjusted EPS", () => {
    // EPS by quarter: 0.56, 0.656, 0.752, 0.848 (revenue 12, 14.4, 16.8, 19.2, a 10% margin, 0.2 of other income, 20%
    // tax, 2 billion shares). Adding 0.1 each: 3.216 in all. At 18x, 20x and 22x: 57.89, 64.32 and 70.75.
    const data = modelWith([...everyQuarter, change("pe_multiple", 20, "valuation", { low: 18, high: 22 })])
    const method = data.valuation.methods.find((m) => m.key === "pe")!
    expect(method.basis).toBe("adjusted EPS, next four quarters: 3.22")
    near(method.value.base, 3.216 * 20)
    near(method.value.low, 3.216 * 18)
    near(method.value.high, 3.216 * 22)
  })

  test("EV / sales on the next four quarters' revenue, less net debt over the first quarter's shares", () => {
    // Revenue 12 + 14.4 + 16.8 + 19.2 = 62.4 billion. Net debt is debt 40 less cash 30 = 10 billion. Shares 2 billion.
    // At 4x, 5x and 6x: (249.6 − 10) / 2 = 119.8, (312 − 10) / 2 = 151, (374.4 − 10) / 2 = 182.2.
    const data = modelWith([...everyQuarter, change("evsales_multiple", 5, "valuation", { low: 4, high: 6 })])
    const method = data.valuation.methods.find((m) => m.key === "evsales")!
    expect(method.basis).toBe("Revenue, next four quarters: 62.40 billion, net debt 10.00 billion")
    near(method.value.low, 119.8)
    near(method.value.base, 151)
    near(method.value.high, 182.2)
  })

  test("price to free cash flow on the next four quarters' free cash flow a share", () => {
    // Free cash flow 25% of revenue: 3 + 3.6 + 4.2 + 4.8 = 15.6 billion; over 2 billion shares, 7.80 a share.
    // At 18x, 20x and 22x: 140.4, 156 and 171.6.
    const data = modelWith([...everyQuarter, change("pfcf_multiple", 20, "valuation", { low: 18, high: 22 })])
    const method = data.valuation.methods.find((m) => m.key === "pfcf")!
    expect(method.label).toBe("Price / free cash flow")
    expect(method.basis).toBe("free cash flow a share, next four quarters: 7.80")
    near(method.value.low, 140.4)
    near(method.value.base, 156)
    near(method.value.high, 171.6)
  })

  test("refuses a wrong unit and an assumption the pack does not have", () => {
    const wrongUnit = problems(company, [change("gross_margin_pct", 500)], { pack: "recurring" })
    expect(wrongUnit.join(" ")).toContain("falls outside -100 to 100")
    const wrongName = problems(company, [change("operating_margin_pct", 25)], { pack: "recurring" })
    expect(wrongName.join(" ")).toContain("assumptions are revenue_growth_pct")
    const world = setup()
    expect(() => changeModel(world, company, { changes: [change("gross_margin_pct", 500)], reason: "x", pack: "recurring" })).toThrow("Nothing was changed")
  })
})
