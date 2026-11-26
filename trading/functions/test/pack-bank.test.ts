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
/** Quarterly flows, and the fiscal year (June to May) that they add up to. */
const flow = (values: number[]) => [...quarterly(values), fact("2025-06-01", "2026-05-31", values.reduce((sum, x) => sum + x, 0))]

/**
 * A bank with a May year end, in billions. Net interest income 10, 10.5, 11, 11.5; fee income 4, 4.2, 4.4, 4.6;
 * expenses 9, 9.2, 9.4, 9.6; provision 1 a quarter, so pretax income is 4, 4.5, 5, 5.5 and tax at 20% leaves
 * net income 3.2, 3.6, 4.0, 4.4. Assets 1000, 1040, 1080, 1120; loans 600, 620, 640, 660; deposits 800, 830, 860,
 * 890; goodwill 20 and intangibles 5 at each quarter end; preferred stock 10, preferred dividends 0.2 a quarter;
 * equity 150, 154, 158, 162. Revenue is not reported, so it is net interest income plus fee income.
 */
const reported: Reported = {
  InterestIncomeExpenseNet: units("USD", flow([10e9, 10.5e9, 11e9, 11.5e9])),
  NoninterestIncome: units("USD", flow([4e9, 4.2e9, 4.4e9, 4.6e9])),
  NoninterestExpense: units("USD", flow([9e9, 9.2e9, 9.4e9, 9.6e9])),
  ProvisionForLoanLeaseAndOtherLosses: units("USD", flow([1e9, 1e9, 1e9, 1e9])),
  IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest: units("USD", flow([4e9, 4.5e9, 5e9, 5.5e9])),
  IncomeTaxExpenseBenefit: units("USD", flow([0.8e9, 0.9e9, 1e9, 1.1e9])),
  NetIncomeLoss: units("USD", flow([3.2e9, 3.6e9, 4e9, 4.4e9])),
  PreferredStockDividendsIncomeStatementImpact: units("USD", flow([0.2e9, 0.2e9, 0.2e9, 0.2e9])),
  EarningsPerShareDiluted: units("USD/shares", quarterly([1.5, 1.7, 1.9, 2.1])),
  WeightedAverageNumberOfDilutedSharesOutstanding: units("shares", quarterly([2e9, 2e9, 2e9, 2e9])),
  PaymentsOfDividendsCommonStock: units("USD", quarterly([0.5e9, 0.5e9, 0.5e9, 0.5e9])),
  PaymentsForRepurchaseOfCommonStock: units("USD", quarterly([0.3e9, 0.3e9, 0.3e9, 0.3e9])),
  Assets: units("USD", balance([1000e9, 1040e9, 1080e9, 1120e9])),
  LoansAndLeasesReceivableNetReportedAmount: units("USD", balance([600e9, 620e9, 640e9, 660e9])),
  Deposits: units("USD", balance([800e9, 830e9, 860e9, 890e9])),
  Goodwill: units("USD", balance([20e9, 20e9, 20e9, 20e9])),
  IntangibleAssetsNetExcludingGoodwill: units("USD", balance([5e9, 5e9, 5e9, 5e9])),
  PreferredStockIncludingAdditionalPaidInCapitalNetOfDiscount: units("USD", balance([10e9, 10e9, 10e9, 10e9])),
  StockholdersEquity: units("USD", balance([150e9, 154e9, 158e9, 162e9])),
}

const company: Company = {
  ticker: "TEST",
  cik: "0000000001",
  name: "TEST BANK CORP",
  shortName: "Test Bank",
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

/** The assumptions of the first forecast quarter, worked out by hand in the test below. */
const bankFirstQuarter: Change[] = [
  change("asset_growth_pct", 10),
  change("nim_pct", 4),
  change("fee_growth_pct", 5),
  change("efficiency_ratio_pct", 60),
  change("loan_growth_pct", 4),
  change("provision_rate_pct", 0.6),
  change("deposit_growth_pct", 3),
  change("preferred_dividends_bn", 0.2),
  change("dividends_bn", 0.5),
  change("buybacks_bn", 0.3),
  change("tax_rate_pct", 20),
  change("diluted_shares_bn", 2),
]

/** The same assumptions in every forecast quarter, so each quarter rolls forward from the one before. */
const bankEveryQuarter = FORECAST.flatMap((quarter) => bankFirstQuarter.map((c) => ({ ...c, quarter })))

const near = (actual: number | undefined, expected: number) => {
  expect(actual).toBeDefined()
  expect(Math.abs(actual! - expected)).toBeLessThanOrEqual(Math.abs(expected) * 1e-6 + 1e-6)
}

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

describe("the bank pack", () => {
  test("is chosen by SIC code for banks, and by name when a pack is chosen", () => {
    expect(packOf("JPM", undefined, 6021)).toBe("bank")
    expect(packOf("BAC", undefined, 6022)).toBe("bank")
    expect(packOf("RF", undefined, 6199)).toBe("bank")
    expect(packOf("SCHW", undefined, 6211)).toBe("bank")
    expect(packOf("DOCS", undefined, 8011)).toBe("general")
    expect(packOf("JPM")).toBe("general")
    expect(packOf("JPM", "bank")).toBe("bank")
    expect(PACK_LABEL.bank).toBe("Bank model")
  })

  test("works out the first forecast quarter by hand, from assets to tangible book", () => {
    const world = setup()
    const saved = changeModel(world, company, { changes: bankFirstQuarter, reason: "first draft", pack: "bank" })
    expect(saved.saved).toBe(true)
    expect(contextOf(world, company).pack).toBe("bank")
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    // Assets: 1000 a year earlier, grown 10%. Net interest: the average of 1120 and 1100 at 4% a year, a quarter.
    near(statement(data, "assets", "2026-08"), 1100e9)
    near(statement(data, "bank_net_interest_income", "2026-08"), 11.1e9)
    // Fees: 4 a year earlier, grown 5%. Revenue: 11.1 + 4.2.
    near(statement(data, "bank_noninterest_income", "2026-08"), 4.2e9)
    near(statement(data, "revenue", "2026-08"), 15.3e9)
    // Expenses: 60% of revenue. Loans: 600 grown 4%. Provision: 624 at 0.6% a year, a quarter. Deposits: 800 grown 3%.
    near(statement(data, "bank_noninterest_expense", "2026-08"), 9.18e9)
    near(statement(data, "bank_loans", "2026-08"), 624e9)
    near(statement(data, "bank_provision", "2026-08"), 0.936e9)
    near(statement(data, "bank_deposits", "2026-08"), 824e9)
    // Pretax: 15.3 − 9.18 − 0.936 = 5.184. Tax 20%: 1.0368. Net income 4.1472.
    near(statement(data, "pretax_income", "2026-08"), 5.184e9)
    near(statement(data, "tax", "2026-08"), 1.0368e9)
    near(statement(data, "net_income", "2026-08"), 4.1472e9)
    // Earnings per share are to common holders: (4.1472 − 0.2 preferred) ÷ 2 billion shares.
    near(statement(data, "eps", "2026-08"), 1.9736)
    // Equity: 162 + 4.1472 − 0.2 − 0.5 − 0.3 = 165.1472.
    near(statement(data, "equity", "2026-08"), 165.1472e9)
    // Tangible book: goodwill 20, intangibles 5 and preferred 10 are held at the quarter before: 165.1472 − 35 = 130.1472.
    near(scheduled(data, "TANGIBLE BOOK", "tangible_book", "2026-08"), 130.1472e9)
    near(summary(data, "tangible_book_share", "2026-08"), 130.1472e9 / 2e9)
    // Return on tangible equity: (4.1472 − 0.2) × 4 over the average of 127 (May) and 130.1472.
    near(summary(data, "return_on_tangible_equity", "2026-08"), (3.9472 * 4) / ((127 + 130.1472) / 2))
    near(summary(data, "nim_pct", "2026-08"), 4)
    near(summary(data, "efficiency_ratio_pct", "2026-08"), 60)
  })

  test("the schedules tie: income, equity and tangible book each add up", () => {
    const world = setup()
    changeModel(world, company, { changes: bankEveryQuarter, reason: "first draft", pack: "bank" })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    FORECAST.forEach((quarter) => {
      const income = (key: string) => scheduled(data, "INCOME", key, quarter)!
      near(income("bank_net_interest_income") + income("bank_noninterest_income") - income("bank_noninterest_expense") - income("bank_provision"), income("pretax_income"))
      const equity = (key: string) => scheduled(data, "EQUITY", key, quarter)!
      near(equity("s_equity_open") + equity("net_income") - equity("bank_preferred_dividends") - equity("dividends") - equity("buybacks"), equity("equity"))
      const book = (key: string) => scheduled(data, "TANGIBLE BOOK", key, quarter)!
      near(book("equity") - book("bank_goodwill") - book("bank_intangibles") - book("bank_preferred_stock"), book("tangible_book"))
    })
  })

  test("values the bank on price over tangible book and on P/E, each by hand", () => {
    const world = setup()
    const valuation = [change("pe_multiple", 10, "valuation", { low: 8, high: 12 }), change("ptbv_multiple", 1.5, "valuation", { low: 1.2, high: 1.8 })]
    changeModel(world, company, { changes: [...bankEveryQuarter, ...valuation], reason: "valuation", pack: "bank" })
    const { valuation: result } = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    expect(result.methods.map((m) => m.key)).toEqual(["pe", "ptbv"])
    // Tangible book a share at May 2026: (162 − 20 − 5 − 10) ÷ 2 billion shares = 63.50.
    const ptbv = result.methods[1]!
    expect(ptbv).toMatchObject({ basis: "tangible book a share, latest reported: 63.50", multiple: { unit: "x" } })
    near(ptbv.value.low, 63.5 * 1.2)
    near(ptbv.value.base, 63.5 * 1.5)
    near(ptbv.value.high, 63.5 * 1.8)
    // GAAP EPS of the four quarters: 1.9736 + 2.01392 + 2.10544 + 2.19696 = 8.28992. Each quarter's figure is worked
    // out by the same steps as the first quarter: assets, net interest, fees, expenses, provision, then tax.
    const pe = result.methods[0]!
    expect(pe.basis).toBe("GAAP EPS, next four quarters: 8.29")
    near(pe.value.low, 8.28992 * 8)
    near(pe.value.base, 8.28992 * 10)
    near(pe.value.high, 8.28992 * 12)
  })

  test("a figure whose inputs are missing is absent: no loans reported, so no provision, pretax income or EPS", () => {
    const withoutLoans: Company = {
      ...company,
      statements: statements(Object.fromEntries(Object.entries(reported).filter(([tag]) => tag !== "LoansAndLeasesReceivableNetReportedAmount")), undefined, packLines()),
    }
    const world = setup()
    changeModel(world, withoutLoans, { changes: bankFirstQuarter, reason: "no loans", pack: "bank" })
    const data = modelData(withoutLoans, versionsOf(world, "TEST"), contextOf(world, withoutLoans))
    expect(statement(data, "bank_loans", "2026-08")).toBeUndefined()
    expect(statement(data, "bank_provision", "2026-08")).toBeUndefined()
    expect(statement(data, "pretax_income", "2026-08")).toBeUndefined()
    expect(statement(data, "eps", "2026-08")).toBeUndefined()
    // Net interest income does not need loans, so it is still there.
    near(statement(data, "bank_net_interest_income", "2026-08"), 11.1e9)
  })

  test("a fiscal year adds up its four quarters: margin on average assets and tangible book a share at year end", () => {
    const world = setup()
    changeModel(world, company, { changes: bankEveryQuarter, reason: "year", pack: "bank" })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    const year = (column: string, row: string) => data.years.summary.find((r) => r.key === row)!.cells[data.years.columns.findIndex((c) => c.key === column)]!.v
    expect(data.years.columns.map((c) => c.key)).toEqual(["FY26", "FY27"])
    // Net interest income: 11.1 + 11.22 + 11.66 + 12.1 = 46.08 over the average of assets at May 2026 (1120) and May 2027 (1232).
    near(year("FY27", "nim_pct"), (46.08 / ((1120 + 1232) / 2)) * 100)
    // Earnings per share: the four quarters' 8.28992. Tangible book at May 2027: 175.37984 − 35 = 140.37984 over 2 billion shares.
    near(year("FY27", "eps"), 8.28992)
    near(year("FY27", "tangible_book_share"), 140.37984e9 / 2e9)
  })

  test("refuses a wrong unit, a percentage typed as a fraction is out of range, and a multiple out of range", () => {
    const wrongMargin = problems(company, [change("nim_pct", 40)], { pack: "bank" })
    expect(wrongMargin).toEqual([expect.stringContaining("falls outside 0 to 15")])
    const world = setup()
    expect(() => changeModel(world, company, { changes: [change("dividends_bn", 500000000)], reason: "x", pack: "bank" })).toThrow("Nothing was changed")
    expect(() => changeModel(world, company, { changes: [change("ptbv_multiple", 50, "valuation")], reason: "x", pack: "bank" })).toThrow("Nothing was changed")
  })

  test("a reported quarter shows the bank's history: margin, efficiency, tangible book and the filed EPS", () => {
    const banked = modelData(company, [], { pack: "bank" })
    expect(banked.pack).toBe("bank")
    // May 2026: net interest income 11.5 a quarter, annualised, over the average of assets at February (1080) and May (1120).
    near(summary(banked, "nim_pct", "2026-05"), ((11.5 * 4) / ((1080 + 1120) / 2)) * 100)
    // Efficiency: expenses 9.6 over revenue of 11.5 + 4.6 (no revenue line is reported).
    near(summary(banked, "efficiency_ratio_pct", "2026-05"), (9.6 / 16.1) * 100)
    // Tangible book at May 2026 is 127 billion over 2 billion shares.
    near(summary(banked, "tangible_book_share", "2026-05"), 63.5)
    near(summary(banked, "eps", "2026-05"), 2.1)
  })
})
