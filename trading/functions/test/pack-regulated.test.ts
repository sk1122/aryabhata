import { describe, expect, test } from "bun:test"
import { World } from "@aryabhata/world"
import { DummyVenue } from "@aryabhata/venue-sdk"
import type { Company } from "../src/company"
import { changeModel, contextOf, versionsOf } from "../src/company-model"
import { type Change, modelData, type ModelData, packOf, PACK_LABEL, problems } from "../src/model"
import { regulated } from "../src/packs/regulated"
import { type Fact, type Reported, statements } from "../src/statements"

const fact = (start: string | undefined, end: string, val: number, filed = end): Fact => ({ start, end, val, filed, form: "10-Q" })
const units = (unit: string, facts: Fact[]) => ({ units: { [unit]: facts } })
/** Quarterly flows over four quarters ending May 2026 (the year before them ends a year earlier). */
const ENDS = ["2025-08-31", "2025-11-30", "2026-02-28", "2026-05-31"]
const STARTS = ["2025-06-01", "2025-09-01", "2025-12-01", "2026-03-01"]
const quarterly = (values: number[]) => ENDS.map((end, i) => fact(STARTS[i], end, values[i]!))
const balance = (values: number[]) => ENDS.map((end, i) => fact(undefined, end, values[i]!))

/**
 * A utility with a May year end and four reported quarters, in billions: revenue 10, 12, 14, 16; net income 1.0,
 * 1.2, 1.4, 1.6; depreciation 2 a quarter; capital spending 4 a quarter; net utility property 100, 110, 120, 130;
 * debt 40; cash 25, 26, 28, 30; equity 55, 56, 58, 60; dividends 0.5 a share a quarter on 2 billion shares.
 */
const reported: Reported = {
  Revenues: units("USD", quarterly([10e9, 12e9, 14e9, 16e9])),
  NetIncomeLoss: units("USD", quarterly([1.0e9, 1.2e9, 1.4e9, 1.6e9])),
  WeightedAverageNumberOfDilutedSharesOutstanding: units("shares", quarterly([2e9, 2e9, 2e9, 2e9])),
  DepreciationDepletionAndAmortization: units("USD", quarterly([2e9, 2e9, 2e9, 2e9])),
  PaymentsToAcquirePropertyPlantAndEquipment: units("USD", quarterly([4e9, 4e9, 4e9, 4e9])),
  CommonStockDividendsPerShareDeclared: units("USD/shares", quarterly([0.5, 0.5, 0.5, 0.5])),
  PublicUtilitiesPropertyPlantAndEquipmentNet: units("USD", balance([100e9, 110e9, 120e9, 130e9])),
  LongTermDebtNoncurrent: units("USD", balance([40e9, 40e9, 40e9, 40e9])),
  CashAndCashEquivalentsAtCarryingValue: units("USD", balance([25e9, 26e9, 28e9, 30e9])),
  StockholdersEquity: units("USD", balance([55e9, 56e9, 58e9, 60e9])),
}

const utility: Company = {
  ticker: "TEST",
  cik: "0000000002",
  name: "TEST POWER CORP",
  shortName: "Test Power",
  otherTickers: [],
  sic: 4911,
  dates: [],
  consensus: [],
  filings: [{ filed: "2026-05-31", form: "10-Q", what: "Quarterly report", url: "https://www.sec.gov/q4" }],
  news: [],
  // The pack's own lines are read the way the live company page reads them.
  statements: statements(reported, undefined, regulated.lines),
  notes: [],
  readAt: "2026-06-01T00:00:00Z",
}

const FORECAST = ["2026-08", "2026-11", "2027-02", "2027-05"]
const change = (driver: string, base: number, quarter = "2026-08", extra: Partial<Change> = {}): Change => ({ quarter, driver, low: base, base, high: base, why: "test", ...extra })
const setup = () => new World({ path: ":memory:", venues: [new DummyVenue()] })

/** The same assumptions in every forecast quarter, so each quarter rolls forward from the one before. */
const every = FORECAST.flatMap((quarter) => [
  change("revenue_growth_pct", 20, quarter),
  change("capex_bn", 5, quarter),
  change("da_bn", 2, quarter),
  change("allowed_roe_pct", 10, quarter),
  change("equity_share_pct", 50, quarter),
  change("season_pct", 25, quarter),
  change("parent_cost_bn", 0.1, quarter),
  change("diluted_shares_bn", 2, quarter),
  change("dividend_per_share", 0.5, quarter),
  change("eps_adjustment", 0.1, quarter),
])

const near = (actual: number | undefined, expected: number) => {
  expect(actual).toBeDefined()
  expect(Math.abs(actual! - expected)).toBeLessThanOrEqual(Math.abs(expected) * 1e-6 + 1e-6)
}

function cell(data: ModelData, rows: ModelData["quarters"]["summary"], key: string, quarter: string) {
  const index = data.quarters.columns.findIndex((c) => c.key === quarter)
  return rows.find((r) => r.key === key)!.cells[index]!
}
const statement = (data: ModelData, key: string, quarter: string) => cell(data, data.quarters.statements, key, quarter).v
const scheduled = (data: ModelData, section: string, key: string, quarter: string) => {
  const index = data.quarters.columns.findIndex((c) => c.key === quarter)
  return data.quarters.schedules.find((r) => r.section === section && r.key === key)!.cells[index]!.v
}

describe("the regulated utility pack", () => {
  test("is chosen by SIC code, and a chosen pack wins", () => {
    expect(packOf("TEST", undefined, 4911)).toBe("regulated")
    expect(packOf("TEST", undefined, 4931)).toBe("regulated")
    expect(packOf("TEST", undefined, 4941)).toBe("regulated")
    expect(packOf("TEST", "capacity", 4911)).toBe("capacity")
    expect(packOf("TEST")).toBe("general")
    expect(PACK_LABEL.regulated).toBe("Regulated utility model")
  })

  test("works out the first forecast quarter by hand, from the rate base to earnings and equity", () => {
    const world = setup()
    expect(changeModel(world, utility, { changes: every, reason: "first draft" }).saved).toBe(true)
    expect(contextOf(world, utility).pack).toBe("regulated")
    const data = modelData(utility, versionsOf(world, "TEST"), contextOf(world, utility))
    // Revenue 10 a year earlier grown 20%.
    near(statement(data, "revenue", "2026-08"), 12e9)
    // Rate base: 130 at May, plus capital spending 5, less depreciation 2, is 133. A year earlier it was 100.
    near(statement(data, "regulated_net_property", "2026-08"), 133e9)
    near(cell(data, data.quarters.summary, "rate_base_growth", "2026-08").v!, 0.33)
    // Earnings: the average rate base (130 + 133) / 2 = 131.5, times equity share 50%, allowed return 10% and a
    // quarter's 25% of the year, is 1.64375. Less parent costs of 0.1 is net income 1.54375.
    near(scheduled(data, "EARNINGS", "regulated_earnings", "2026-08"), 1.64375e9)
    near(statement(data, "net_income", "2026-08"), 1.54375e9)
    // EPS: 1.54375 over 2 billion shares; adjusted EPS adds 0.10.
    near(statement(data, "eps", "2026-08"), 0.771875)
    near(cell(data, data.quarters.summary, "eps_adjusted", "2026-08").v!, 0.871875)
    // Return on equity: 1.54375 × 4 over 133 × 50% is 13/140.
    near(cell(data, data.quarters.summary, "return_on_equity", "2026-08").v!, 13 / 140)
    // Equity: 60 at May, plus net income 1.54375, plus shares sold 0, less dividends 0.5 × 2 = 1, is 60.54375.
    near(statement(data, "equity", "2026-08"), 60.54375e9)
    // Debt is held flat when nothing is raised.
    near(cell(data, data.quarters.summary, "total_debt", "2026-08").v!, 40e9)
  })

  test("reads the implied return on equity of the quarter ending May 2026 from its own figures", () => {
    const world = setup()
    changeModel(world, utility, { changes: every, reason: "first draft" })
    const data = modelData(utility, versionsOf(world, "TEST"), contextOf(world, utility))
    // Net income 1.6 × 4 over rate base 130 × equity share 60 / (60 + 40) = 60%.
    near(cell(data, data.quarters.summary, "return_on_equity", "2026-05").v!, 6.4 / 78)
    near(cell(data, data.quarters.summary, "equity_share_pct", "2026-05").v!, 60)
  })

  test("the schedules tie: each closing is its opening plus the flows in, less the flows out", () => {
    const world = setup()
    changeModel(world, utility, { changes: every, reason: "first draft" })
    const data = modelData(utility, versionsOf(world, "TEST"), contextOf(world, utility))
    const quarter = "2026-08"
    const at = (section: string, key: string) => scheduled(data, section, key, quarter)!
    near(at("RATE BASE", "s_rate_base_open") + at("RATE BASE", "capex") - at("RATE BASE", "depreciation"), at("RATE BASE", "regulated_net_property"))
    near(at("EARNINGS", "regulated_earnings") - at("EARNINGS", "s_parent_cost"), at("EARNINGS", "net_income"))
    near(at("DEBT", "s_debt_open") + at("DEBT", "s_debt_raised"), at("DEBT", "s_debt_close"))
    near(at("EQUITY", "s_equity_open") + at("EQUITY", "net_income") + at("EQUITY", "s_equity_raised") - at("EQUITY", "s_dividends"), at("EQUITY", "equity"))
    // The next quarter opens where this one closed.
    near(scheduled(data, "RATE BASE", "s_rate_base_open", "2026-11"), at("RATE BASE", "regulated_net_property"))
  })

  test("a figure whose inputs are missing is absent: no dividend a share, no equity roll", () => {
    const world = setup()
    const without = every.filter((c) => c.driver !== "dividend_per_share")
    changeModel(world, utility, { changes: without, reason: "no dividend" })
    const data = modelData(utility, versionsOf(world, "TEST"), contextOf(world, utility))
    expect(statement(data, "equity", "2026-08")).toBeUndefined()
    expect(statement(data, "eps", "2026-08")).toBeDefined()
  })

  test("values by P/E on adjusted EPS, and by EV/rate base, each worked out by hand", () => {
    const world = setup()
    const valuation = [change("pe_multiple", 20, "valuation", { low: 18, high: 22 }), change("prb_multiple", 1.2, "valuation", { low: 1, high: 1.4 })]
    changeModel(world, utility, { changes: [...every, ...valuation], reason: "valuation" })
    const { valuation: data } = modelData(utility, versionsOf(world, "TEST"), contextOf(world, utility))
    expect(data.missing).toBeUndefined()
    expect(data.methods.map((m) => m.key)).toEqual(["pe", "prb"])
    // Adjusted EPS over the next four quarters: 0.871875 + 0.890625 + 0.909375 + 0.928125 = 3.60, at 18x, 20x and 22x.
    const pe = data.methods[0]!
    expect(pe).toMatchObject({ label: "Price / earnings", basis: "adjusted EPS, next four quarters: 3.60" })
    near(pe.value.low, 64.8)
    near(pe.value.base, 72)
    near(pe.value.high, 79.2)
    expect(data.sensitivity).toMatchObject({ rowLabel: "adjusted EPS, next four quarters", columnLabel: "P/E multiple", columns: ["18.0x", "20.0x", "22.0x"] })
    // Rate base 130 at May times 1.2, less net debt 40 − 30 = 10, over 2 billion shares: (156 − 10) / 2 = 73.
    const prb = data.methods[1]!
    expect(prb).toMatchObject({ label: "EV / rate base", basis: "rate base 130.0 billion at the last reported quarter, net debt 10.00 billion" })
    near(prb.value.low, 60)
    near(prb.value.base, 73)
    near(prb.value.high, 86)
  })

  test("refuses a capital spending figure that is in the wrong unit, and saves none of it", () => {
    const world = setup()
    // Revenue at May is 16 billion, so capital spending is kept between 0 and 80 billion a quarter.
    expect(problems(utility, [change("capex_bn", 5000)]).join(" ")).toContain("falls outside 0 to 80")
    expect(() => changeModel(world, utility, { changes: [change("capex_bn", 5000)], reason: "x" })).toThrow("Nothing was changed")
  })
})
