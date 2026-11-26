import { describe, expect, test } from "bun:test"
import { World } from "@aryabhata/world"
import { DummyVenue } from "@aryabhata/venue-sdk"
import { type Company, shorten } from "../src/company"
import { changeModel, modelText, undoModel, versionsOf } from "../src/company-model"
import { type Change, forecastQuarters, modelData, problems, quarterKey } from "../src/model"
import { type Fact, type Reported, statements } from "../src/statements"

const fact = (start: string | undefined, end: string, val: number, filed = end): Fact => ({ start, end, val, filed, form: "10-Q" })
const units = (unit: string, facts: Fact[]) => ({ units: { [unit]: facts } })

/** A company with a May year end: three quarters reported singly or year to date, the fourth only in the year. */
const reported: Reported = {
  Revenues: units("USD", [
    fact("2024-06-01", "2024-08-31", 100e9),
    fact("2024-09-01", "2024-11-30", 100e9),
    fact("2024-12-01", "2025-02-28", 100e9),
    fact("2024-06-01", "2025-02-28", 300e9),
    fact("2024-06-01", "2025-05-31", 400e9),
    fact("2025-06-01", "2025-08-31", 120e9),
    // Restated later: the latest filing wins.
    fact("2025-06-01", "2025-08-31", 125e9, "2025-12-01"),
  ]),
  NetCashProvidedByUsedInOperatingActivities: units("USD", [fact("2024-06-01", "2024-08-31", 10e9), fact("2024-06-01", "2024-11-30", 25e9)]),
  PaymentsToAcquirePropertyPlantAndEquipment: units("USD", [fact("2024-06-01", "2024-08-31", 4e9), fact("2024-06-01", "2024-11-30", 10e9)]),
  OperatingIncomeLoss: units("USD", [fact("2025-06-01", "2025-08-31", 25e9)]),
  WeightedAverageNumberOfDilutedSharesOutstanding: units("shares", [fact("2024-06-01", "2025-02-28", 2e9), fact("2024-06-01", "2025-05-31", 2e9), fact("2025-06-01", "2025-08-31", 2e9)]),
  Assets: units("USD", [fact(undefined, "2025-08-31", 900e9)]),
}

describe("a company's quarters", () => {
  const read = statements(reported)
  const quarter = (end: string) => read.quarters.find((q) => q.end === end)!.figures

  test("reads a quarter where filed and works it out from the year to date or the year elsewhere", () => {
    expect(read.quarters.map((q) => q.end)).toEqual(["2024-08-31", "2024-11-30", "2025-02-28", "2025-05-31", "2025-08-31"])
    expect(quarter("2024-11-30").operating_cash_flow).toMatchObject({ v: 15e9, basis: "worked" })
    expect(quarter("2025-05-31").revenue).toMatchObject({ v: 100e9, basis: "worked" })
    expect(quarter("2025-08-31").revenue).toMatchObject({ v: 125e9, basis: "filed", filed: "2025-12-01" })
  })

  test("never derives a share count", () => {
    expect(quarter("2025-05-31").shares).toBeUndefined()
    expect(read.years.at(-1)!.figures.shares).toMatchObject({ v: 2e9, basis: "filed" })
  })

  test("a week that spills into the next month keeps its month", () => {
    expect(quarterKey("2025-09-02")).toBe("2025-08")
    expect(quarterKey("2025-08-31")).toBe("2025-08")
  })
})

const company: Company = {
  ticker: "TEST",
  cik: "0000000001",
  name: "TEST CORP",
  shortName: "Test",
  otherTickers: [],
  dates: [],
  consensus: [{ quarter: "2025-11", eps: 11, analysts: 5 }],
  filings: [],
  news: [],
  statements: statements(reported),
  notes: [],
  readAt: "2025-10-01T00:00:00Z",
}

const change = (driver: Change["driver"], base: number, quarter = "2025-11"): Change => ({ quarter, driver, low: base, base, high: base, why: "test" })
const whole = (quarter: string) => [
  change("revenue_growth_pct", 20, quarter),
  change("operating_margin_pct", 25, quarter),
  change("other_income_bn", -5, quarter),
  change("tax_rate_pct", 20, quarter),
  change("diluted_shares_bn", 2, quarter),
  change("cash_flow_margin_pct", 30, quarter),
  change("capex_bn", 50, quarter),
]
const setup = () => new World({ path: ":memory:", venues: [new DummyVenue()] })
const row = (world: World, key: string, quarter = "2025-11") => {
  const data = modelData(company, versionsOf(world, "TEST"))
  const rows = [...data.quarters.summary, ...data.quarters.statements, ...data.quarters.drivers]
  return rows.find((r) => r.key === key)!.cells[data.quarters.columns.findIndex((c) => c.key === quarter)]!
}

describe("the model", () => {
  test("calculates a forecast quarter from its assumptions and the quarter a year before", () => {
    const world = setup()
    expect(forecastQuarters(company)).toEqual(["2025-11", "2026-02", "2026-05", "2026-08"])
    const saved = changeModel(world, company, { changes: whole("2025-11"), reason: "first draft" })
    expect(saved.version).toBe(1)
    // 100 a year earlier, grown 20% = 120; 25% margin = 30; less 5 = 25; 20% tax = 20; over 2 shares = 10.
    expect(row(world, "revenue").v).toBeCloseTo(120e9)
    expect(row(world, "eps").v).toBeCloseTo(10)
    expect(row(world, "free_cash_flow").v).toBeCloseTo(-14e9)
    expect(row(world, "consensus")).toMatchObject({ v: 11, basis: "consensus" })
    expect(saved.effects).toContain("Nov 25 GAAP EPS none → 10.00")
    expect(row(world, "revenue").detail?.formula).toBe("revenue a year earlier 100.0 × (1 + growth 20.0%)")
  })

  test("a value the trader set stays theirs until they release it", () => {
    const world = setup()
    changeModel(world, company, { changes: whole("2025-11"), reason: "first draft" })
    changeModel(world, company, { changes: [change("revenue_growth_pct", 30)], reason: "trader asked", trader: true })
    expect(row(world, "revenue")).toMatchObject({ basis: "yours", changed: true })
    const refused = changeModel(world, company, { changes: [change("revenue_growth_pct", 10)], reason: "new filing" })
    expect(refused.saved).toBe(false)
    expect(refused.kept[0]).toContain("stays at the trader's 30")
    expect(row(world, "revenue").v).toBeCloseTo(130e9)
    changeModel(world, company, { changes: [change("revenue_growth_pct", 10)], reason: "handed back", release: ["2025-11.revenue_growth_pct"] })
    expect(row(world, "revenue")).toMatchObject({ basis: "estimate" })
    expect(row(world, "revenue").v).toBeCloseTo(110e9)
  })

  test("undo goes back one change at a time, and every version is kept", () => {
    const world = setup()
    changeModel(world, company, { changes: whole("2025-11"), reason: "first draft" })
    changeModel(world, company, { changes: [change("revenue_growth_pct", 30)], reason: "higher" })
    expect(undoModel(world, company).restored).toBe(1)
    expect(row(world, "revenue").v).toBeCloseTo(120e9)
    expect(undoModel(world, company).restored).toBe(0)
    expect(modelData(company, versionsOf(world, "TEST")).quarters.summary.find((r) => r.key === "revenue")!.cells.at(-4)).toEqual({})
    expect(versionsOf(world, "TEST")).toHaveLength(4)
    expect(() => undoModel(world, company)).toThrow("no change to undo")
  })

  test("refuses a wrong unit, a bad range and an unknown quarter, and saves nothing", () => {
    const world = setup()
    const bad: Change[] = [change("diluted_shares_bn", 2000), { ...change("operating_margin_pct", 25), low: 30 }, change("tax_rate_pct", 20, "2030-01")]
    expect(problems(company, bad)).toHaveLength(3)
    expect(() => changeModel(world, company, { changes: bad, reason: "x" })).toThrow("Nothing was changed")
    expect(versionsOf(world, "TEST")).toHaveLength(0)
  })

  test("points out a forecast far from the record, and scores it once reported", () => {
    const world = setup()
    changeModel(world, company, { changes: [...whole("2025-11"), change("operating_margin_pct", 70)], reason: "draft" })
    expect(modelData(company, versionsOf(world, "TEST")).warnings[0]).toContain("far from")
    const later: Company = {
      ...company,
      statements: statements({ ...reported, Revenues: units("USD", [...reported.Revenues!.units.USD!, fact("2025-09-01", "2025-11-30", 118e9, "2099-01-01")]) }),
    }
    const scores = modelData(later, versionsOf(world, "TEST")).scores
    expect(scores).toContainEqual(expect.objectContaining({ quarter: "Nov 25", label: "Revenue", forecast: 120e9, actual: 118e9 }))
  })

  test("the desk reads the model with each assumption's reason, and a fiscal year appears once its quarters are all forecast", () => {
    const world = setup()
    expect(modelText(world, company)).toContain("No assumptions yet")
    for (const quarter of ["2025-11", "2026-02", "2026-05"]) changeModel(world, company, { changes: whole(quarter), reason: "draft" })
    const data = modelData(company, versionsOf(world, "TEST"))
    expect(data.years.columns.at(-1)).toEqual({ key: "FY26", label: "FY26", forecast: true })
    expect(modelText(world, company)).toContain("2025-11 revenue_growth_pct = 20 (20 to 20), yours: test")
  })
})

test("a company's short name drops the legal endings", () => {
  expect(shorten("ORACLE CORP")).toBe("Oracle")
  expect(shorten("ExxonMobil Holdings Corp")).toBe("ExxonMobil")
  expect(shorten("Duke Energy CORP")).toBe("Duke Energy")
  expect(shorten("JPMORGAN CHASE & CO")).toBe("Jpmorgan Chase")
})

test("undoing a reply takes back every version saved since the question", () => {
  let now = Date.parse("2026-01-01T00:00:00Z")
  const world = new World({ path: ":memory:", venues: [new DummyVenue()], now: () => new Date(now) })
  changeModel(world, company, { changes: whole("2025-11"), reason: "first draft" })
  const asked = (now += 60_000)
  now += 1_000
  changeModel(world, company, { changes: [change("revenue_growth_pct", 30)], reason: "trader asked", trader: true })
  now += 1_000
  changeModel(world, company, { changes: [change("tax_rate_pct", 10)], reason: "follow-up" })
  expect(undoModel(world, company, asked).restored).toBe(1)
  expect(row(world, "revenue").v).toBeCloseTo(120e9)
  expect(() => undoModel(world, company, now + 60_000)).toThrow("no change to undo")
})
