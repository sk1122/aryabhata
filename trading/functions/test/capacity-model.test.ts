import { describe, expect, test } from "bun:test"
import { World } from "@aryabhata/world"
import { DummyVenue } from "@aryabhata/venue-sdk"
import type { Company } from "../src/company"
import { changeModel, contextOf, modelText, recordFacts, versionsOf } from "../src/company-model"
import { type Change, modelData, type ModelData, packOf, PACK_LABEL, type ModelRow } from "../src/model"
import { type Fact, type Reported, statements } from "../src/statements"

const fact = (start: string | undefined, end: string, val: number, filed = end): Fact => ({ start, end, val, filed, form: "10-Q" })
const units = (unit: string, facts: Fact[]) => ({ units: { [unit]: facts } })
/** Quarterly flows over four quarters ending May 2026 (the year before them ends a year earlier). */
const ENDS = ["2025-08-31", "2025-11-30", "2026-02-28", "2026-05-31"]
const STARTS = ["2025-06-01", "2025-09-01", "2025-12-01", "2026-03-01"]
const quarterly = (values: number[]) => ENDS.map((end, i) => fact(STARTS[i], end, values[i]!))
const balance = (values: number[]) => ENDS.map((end, i) => fact(undefined, end, values[i]!))

/**
 * A company with a May year end and four reported quarters, in billions: revenue 10, 12, 14, 16; depreciation 1 a
 * quarter; property 100, 110, 120, 130; debt 40 at each quarter end; cash 25, 26, 28, 30; backlog 200 at May.
 */
const reported: Reported = {
  Revenues: units("USD", quarterly([10e9, 12e9, 14e9, 16e9])),
  OperatingIncomeLoss: units("USD", quarterly([3e9, 3e9, 3e9, 3e9])),
  DepreciationDepletionAndAmortization: units("USD", quarterly([1e9, 1e9, 1e9, 1e9])),
  InterestExpense: units("USD", quarterly([1e9, 1e9, 1e9, 1e9])),
  PaymentsToAcquirePropertyPlantAndEquipment: units("USD", quarterly([5e9, 5e9, 5e9, 5e9])),
  NetCashProvidedByUsedInOperatingActivities: units("USD", quarterly([6e9, 6e9, 6e9, 6e9])),
  WeightedAverageNumberOfDilutedSharesOutstanding: units("shares", quarterly([2e9, 2e9, 2e9, 2e9])),
  PropertyPlantAndEquipmentNet: units("USD", balance([100e9, 110e9, 120e9, 130e9])),
  LongTermDebtNoncurrent: units("USD", balance([40e9, 40e9, 40e9, 40e9])),
  CashAndCashEquivalentsAtCarryingValue: units("USD", balance([25e9, 26e9, 28e9, 30e9])),
  RevenueRemainingPerformanceObligation: units("USD", balance([0, 0, 0, 200e9])),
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
  statements: statements(reported),
  notes: [],
  readAt: "2026-06-01T00:00:00Z",
}

const FORECAST = ["2026-08", "2026-11", "2027-02", "2027-05"]
const change = (driver: string, base: number, quarter = "2026-08", extra: Partial<Change> = {}): Change => ({ quarter, driver, low: base, base, high: base, why: "test", ...extra })
const setup = () => new World({ path: ":memory:", venues: [new DummyVenue()] })

/** The first forecast quarter of the capacity pack, worked out by hand in the comments below. */
const capacityFirstQuarter: Change[] = [
  change("revenue_growth_pct", 20),
  change("margin_before_depreciation_pct", 50),
  change("depreciation_rate_pct", 2),
  change("interest_rate_pct", 8),
  change("tax_rate_pct", 20),
  change("diluted_shares_bn", 2),
  change("cash_flow_margin_pct", 50),
  change("capex_bn", 5),
  change("bookings_bn", 15),
]

/** The same assumptions in every forecast quarter, so every quarter rolls forward from the one before. */
const capacityEveryQuarter = FORECAST.flatMap((quarter) => capacityFirstQuarter.map((c) => ({ ...c, quarter })).filter((c) => c.driver !== "bookings_bn"))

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

describe("the capacity and backlog pack", () => {
  test("is chosen per company, and ORCL and CRWV get it unless a pack was chosen", () => {
    expect(packOf("ORCL")).toBe("capacity")
    expect(packOf("CRWV")).toBe("capacity")
    expect(packOf("MSFT")).toBe("general")
    expect(packOf("MSFT", "capacity")).toBe("capacity")
    expect(PACK_LABEL.capacity).toBe("Capacity and backlog model")
  })

  test("works out the first forecast quarter by hand, from revenue to the closing balances", () => {
    const world = setup()
    const saved = changeModel(world, company, { changes: capacityFirstQuarter, reason: "first draft", pack: "capacity" })
    expect(saved.saved).toBe(true)
    expect(contextOf(world, company).pack).toBe("capacity")
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    // Revenue 10 a year earlier grown 20%; depreciation 2% of property 130; margin before depreciation 50%.
    near(statement(data, "revenue", "2026-08"), 12e9)
    near(statement(data, "depreciation", "2026-08"), 2.6e9)
    near(statement(data, "operating_income", "2026-08"), 3.4e9)
    // Interest 8% a year on debt of 40 for a quarter; no other income.
    near(statement(data, "interest", "2026-08"), 0.8e9)
    near(statement(data, "pretax_income", "2026-08"), 2.6e9)
    near(statement(data, "tax", "2026-08"), 0.52e9)
    near(statement(data, "net_income", "2026-08"), 2.08e9)
    near(statement(data, "eps", "2026-08"), 1.04)
    near(statement(data, "operating_cash_flow", "2026-08"), 6e9)
    near(cell(data, data.quarters.summary, "free_cash_flow", "2026-08").v!, 1e9)
    // Property 130 + capital spending 5 − depreciation 2.6; cash 30 + 6 − 5; debt unchanged; backlog 200 + 15 − 12.
    near(statement(data, "property", "2026-08"), 132.4e9)
    near(statement(data, "cash", "2026-08"), 31e9)
    near(statement(data, "debt", "2026-08"), 40e9)
    near(statement(data, "debt", "2026-08")! - statement(data, "cash", "2026-08")!, 9e9)
    near(statement(data, "backlog", "2026-08"), 203e9)
    expect(cell(data, data.quarters.summary, "margin", "2026-08").v).toBeCloseTo(3.4 / 12, 9)
  })

  test("the schedules tie: each closing is its opening plus the flows in, less the flows out", () => {
    const world = setup()
    changeModel(world, company, { changes: capacityFirstQuarter, reason: "first draft", pack: "capacity" })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    const quarter = "2026-08"
    near(scheduled(data, "BACKLOG", "s_backlog_open", quarter)! + scheduled(data, "BACKLOG", "s_bookings", quarter)! - scheduled(data, "BACKLOG", "s_delivered", quarter)!, scheduled(data, "BACKLOG", "backlog", quarter)!)
    near(scheduled(data, "PROPERTY", "s_property_open", quarter)! + scheduled(data, "PROPERTY", "capex", quarter)! - scheduled(data, "PROPERTY", "depreciation", quarter)!, scheduled(data, "PROPERTY", "property", quarter)!)
    const cash = (key: string) => scheduled(data, "CASH", key, quarter)!
    near(cash("s_cash_open") + cash("operating_cash_flow") - cash("capex") - cash("s_dividends") + cash("s_debt_raised") + cash("s_equity_raised"), cash("cash"))
    near(scheduled(data, "DEBT", "s_debt_open", quarter)! + scheduled(data, "DEBT", "s_debt_raised", quarter)!, scheduled(data, "DEBT", "s_debt_close", quarter)!)
  })

  test("says when dividends are left out of a company that pays them", () => {
    const paying: Company = { ...company, statements: statements({ ...reported, PaymentsOfDividendsCommonStock: units("USD", quarterly([1e9, 1e9, 1e9, 2e9])) }) }
    const warned = (changes: Change[]) => {
      const world = setup()
      changeModel(world, paying, { changes, reason: "draft", pack: "capacity" })
      return modelData(paying, versionsOf(world, "TEST"), contextOf(world, paying)).warnings.join(" ")
    }
    expect(warned(capacityFirstQuarter)).toContain("No dividends are assumed for Aug 26, though 2.00 billion")
    expect(warned([...capacityFirstQuarter, change("dividends_bn", 2)])).not.toContain("No dividends")
  })

  test("warns when forecast cash goes below zero, and says how far", () => {
    const world = setup()
    const spend = [...capacityFirstQuarter.filter((c) => c.driver !== "capex_bn"), change("capex_bn", 50)]
    changeModel(world, company, { changes: spend, reason: "a big build", pack: "capacity" })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    // Cash 30 + operating cash flow 6 − capital spending 50 = −14.
    expect(data.warnings).toContain("Aug 26 cash would be −14.00 billion: add funding.")
  })

  test("the desk reads the pack, and asks for segment revenue when a capacity company has none", () => {
    const world = setup()
    changeModel(world, company, { changes: capacityFirstQuarter, reason: "first draft", pack: "capacity" })
    const text = modelText(world, company)
    expect(text).toContain("Pack: Capacity and backlog model.")
    expect(text).toContain("Record the company's segment revenue with model_facts")
    expect(text).toContain("Schedules")
  })
})

describe("segment revenue", () => {
  const facts = [
    ["Cloud", [6e9, 7e9, 8e9, 9.6e9]],
    ["Apps", [3e9, 4e9, 4e9, 5e9]],
  ] as const
  const recorded = (world: World) => {
    const input = facts.flatMap(([segment, values]) => ENDS.map((end, i) => ({ segment, quarter: end.slice(0, 7), value: values[i]! / 1e9, source: `https://example.com/${segment}`.toLowerCase() })))
    return recordFacts(world, company, input)
  }

  test("records each segment, and works out Other from what the company reported", () => {
    const world = setup()
    expect(recorded(world)).toEqual({ saved: 8 })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    const other = data.quarters.schedules.find((r) => r.key === "segment:Other")!
    // Revenue 10 less Cloud 6 and Apps 3 is 1 in August 2025.
    expect(other.cells[data.quarters.columns.findIndex((c) => c.key === "2025-08")]!.v).toBe(1e9)
    expect(other.cells[data.quarters.columns.findIndex((c) => c.key === "2025-08")]!.basis).toBe("worked")
    const cloud = data.quarters.schedules.find((r) => r.key === "segment:Cloud")!
    expect(cloud.cells[data.quarters.columns.findIndex((c) => c.key === "2025-08")]).toMatchObject({ v: 6e9, basis: "read" })
    expect(cloud.section).toBe("REVENUE")
  })

  test("revenue is the sum of the segments when every segment and Other has growth, with a formula that shows them", () => {
    const world = setup()
    recorded(world)
    const growth = [change("segment:Cloud", 50), change("segment:Apps", 10), change("segment:Other", 0)]
    changeModel(world, company, { changes: growth, reason: "segments" })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    // Cloud 6 × 1.5 = 9; Apps 3 × 1.1 = 3.3; Other 1 × 1.
    near(statement(data, "revenue", "2026-08"), 13.3e9)
    expect(cell(data, data.quarters.summary, "growth", "2026-08").v).toBeCloseTo(0.33, 9)
    expect(cell(data, data.quarters.statements, "revenue", "2026-08").detail?.formula).toBe("Apps 3.30 + Cloud 9.00 + Other 1.00")
    expect(data.quarters.drivers.find((r) => r.key === "segment:Cloud")!.label).toBe("Cloud growth")
  })

  test("refuses facts that are wrong, and saves none of them", () => {
    const world = setup()
    const bad = [
      { segment: "Cloud", quarter: "2026-01", value: 1, source: "https://example.com/a" },
      { segment: "Other", quarter: "2025-08", value: 1, source: "https://example.com/a" },
      { segment: "Apps", quarter: "2025-08", value: 1, source: "ftp://example.com/a" },
      { segment: "Cloud", quarter: "2025-08", value: 20, source: "https://example.com/a" },
    ]
    for (const input of bad) expect(() => recordFacts(world, company, [input])).toThrow("Nothing was saved")
    expect(world.models.facts("TEST")).toHaveLength(0)
  })
})

describe("valuation", () => {
  test("P/E on the next four quarters' earnings, with its sensitivity", () => {
    const world = setup()
    const general = FORECAST.flatMap((quarter) => [
      change("revenue_growth_pct", 20, quarter),
      change("operating_margin_pct", 25, quarter),
      change("other_income_bn", 0, quarter),
      change("tax_rate_pct", 20, quarter),
      change("diluted_shares_bn", 2, quarter),
    ])
    changeModel(world, company, { changes: [...general, change("pe_multiple", 20, "valuation", { low: 18, high: 22 })], reason: "valuation" })
    const { valuation } = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    // Earnings: 1.20 + 1.44 + 1.68 + 1.92 = 6.24 dollars a share, at 18x, 20x and 22x.
    expect(valuation.missing).toBeUndefined()
    expect(valuation.methods).toHaveLength(1)
    expect(valuation.methods[0]).toMatchObject({ key: "pe", label: "Price / earnings", basis: "GAAP EPS, next four quarters: 6.24" })
    expect(valuation.methods[0]!.value.low).toBeCloseTo(112.32, 6)
    expect(valuation.methods[0]!.value.base).toBeCloseTo(124.8, 6)
    expect(valuation.methods[0]!.value.high).toBeCloseTo(137.28, 6)
    expect(valuation.sensitivity).toEqual({
      rowLabel: "GAAP EPS, next four quarters",
      columnLabel: "P/E multiple",
      columns: ["18.0x", "20.0x", "22.0x"],
      rows: [
        { label: "−10%: 5.62", values: ["$101", "$112", "$124"] },
        { label: "as modelled: 6.24", values: ["$112", "$125", "$137"] },
        { label: "+10%: 6.86", values: ["$124", "$137", "$151"] },
      ],
    })
  })

  test("EV/EBITDA for a capacity company, worked out from the four quarters' operating income and depreciation", () => {
    const world = setup()
    const forecast = [...capacityEveryQuarter, change("ev_ebitda_multiple", 10, "valuation", { low: 8, high: 12 })]
    changeModel(world, company, { changes: forecast, reason: "valuation", pack: "capacity" })
    const { valuation } = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    // EBITDA over the four quarters: 6 + 7.2 + 8.4 + 9.6 = 31.2 billion; net debt 40 − 30 = 10; 2 billion shares.
    const method = valuation.methods.find((m) => m.key === "ev_ebitda")!
    expect(method.basis).toBe("EBITDA, next four quarters: 31.20 billion, net debt 10.00 billion")
    expect(method.value.base).toBeCloseTo(151, 6)
    expect(method.value.low).toBeCloseTo(119.8, 6)
    expect(method.value.high).toBeCloseTo(182.2, 6)
    expect(valuation.sensitivity!.rows).toEqual([
      { label: "−10%: 28.08 billion", values: ["$107", "$135", "$163"] },
      { label: "as modelled: 31.20 billion", values: ["$120", "$151", "$182"] },
      { label: "+10%: 34.32 billion", values: ["$132", "$167", "$201"] },
    ])
  })

  test("says what is needed when no multiple is set, and when the quarters are not all forecast", () => {
    const world = setup()
    expect(modelData(company, [], contextOf(world, company)).valuation).toMatchObject({ methods: [], missing: "Set a P/E or EV/EBITDA multiple: ask the desk." })
    changeModel(world, company, { changes: [change("pe_multiple", 20, "valuation")], reason: "multiple only" })
    expect(modelData(company, versionsOf(world, "TEST"), contextOf(world, company)).valuation).toMatchObject({ methods: [], missing: expect.stringContaining("forecast all four quarters") })
  })

  test("refuses a multiple out of range, and a multiple in a forecast quarter", () => {
    const world = setup()
    expect(() => changeModel(world, company, { changes: [change("pe_multiple", 500, "valuation")], reason: "x" })).toThrow("Nothing was changed")
    expect(() => changeModel(world, company, { changes: [change("pe_multiple", 20, "2026-08")], reason: "x" })).toThrow("belongs to the \"valuation\" quarter")
  })
})

describe("cell detail", () => {
  test("a forecast cell gives its formula, its ranges, its reason, its source and how to set it", () => {
    const world = setup()
    changeModel(world, company, {
      changes: [change("revenue_growth_pct", 20, "2026-08", { source: "https://www.example.com/guide" }), change("operating_margin_pct", 25)],
      reason: "draft",
    })
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    const revenue = cell(data, data.quarters.statements, "revenue", "2026-08")
    expect(revenue.basis).toBe("estimate")
    expect(revenue.detail).toEqual({
      formula: "revenue a year earlier 10.00 × (1 + growth 20.0%)",
      ranges: [{ label: "Revenue growth", low: "20.0%", base: "20.0%", high: "20.0%" }],
      notes: [["Why", "test"]],
      source: { text: "example.com", url: "https://www.example.com/guide" },
      set: "Set revenue growth for Aug 26 to ",
    })
  })

  test("a reported cell gives the filing it was read from, with its address", () => {
    const world = setup()
    const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
    const revenue = cell(data, data.quarters.statements, "revenue", "2026-05")
    expect(revenue).toMatchObject({ v: 16e9, basis: "filed" })
    expect(revenue.detail).toEqual({ ranges: [], notes: [], source: { text: "10-Q filed 31 May", url: "https://www.sec.gov/q4" } })
    const margin = cell(data, data.quarters.summary, "margin", "2026-05")
    expect(margin.detail).toEqual({ ranges: [], notes: [], formula: "calculated from reported figures" })
  })

})

test("the capacity pack shows its own assumptions, and not the general pack's operating margin", () => {
  const world = setup()
  changeModel(world, company, { changes: capacityFirstQuarter, reason: "first draft", pack: "capacity" })
  const data = modelData(company, versionsOf(world, "TEST"), contextOf(world, company))
  expect(data.quarters.drivers.map((r) => r.key)).toContain("margin_before_depreciation_pct")
  expect(data.quarters.drivers.map((r) => r.key)).not.toContain("operating_margin_pct")
  expect(data.quarters.statements.find((r) => r.key === "revenue")!.label).toBe("Revenue")
})

test("rates read the same by year as by quarter", () => {
  const years = (value: number) => [fact("2024-06-01", "2025-05-31", value), fact("2025-06-01", "2026-05-31", value)]
  const closing = (value: number) => [fact(undefined, "2025-05-31", value), fact(undefined, "2026-05-31", value)]
  const annual: Company = {
    ...company,
    statements: statements({
      ...reported,
      Revenues: units("USD", [...reported.Revenues!.units.USD!, ...years(50e9)]),
      InterestExpense: units("USD", [...reported.InterestExpense!.units.USD!, ...years(4e9)]),
      DepreciationDepletionAndAmortization: units("USD", [...reported.DepreciationDepletionAndAmortization!.units.USD!, ...years(8e9)]),
      LongTermDebtNoncurrent: units("USD", [...reported.LongTermDebtNoncurrent!.units.USD!, ...closing(40e9)]),
      PropertyPlantAndEquipmentNet: units("USD", [...reported.PropertyPlantAndEquipmentNet!.units.USD!.slice(0, 3), ...closing(100e9)]),
    }),
  }
  const data = modelData(annual, [], { pack: "capacity" })
  const at = data.years.columns.findIndex((c) => c.key === "FY26")
  const rate = (key: string) => data.years.drivers.find((r) => r.key === key)!.cells[at]!.v!
  // A year's interest of 4 on debt of 40 is 10% a year; depreciation of 8 on property of 100 is 2% a quarter.
  expect(rate("interest_rate_pct")).toBeCloseTo(10)
  expect(rate("depreciation_rate_pct")).toBeCloseTo(2)
})
