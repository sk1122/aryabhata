/**
 * A company's quarters and fiscal years from the SEC's reported facts. Filings give some figures only from
 * the start of the year, so a quarter is then worked out by subtraction and marked as such. Share counts do
 * not add up, so they are never derived.
 */

export interface Fact {
  start?: string
  end: string
  val: number
  filed: string
  form: string
}

/** `us-gaap` facts as the SEC's companyfacts service sends them. */
export type Reported = Record<string, { units: Record<string, Fact[]> }>

export interface Figure {
  v: number
  basis: "filed" | "worked"
  /** The XBRL tag it was read under, and when and on which form the filing that gave it was made. */
  tag: string
  filed: string
  form: string
}

/** flow: adds up over time. balance: as of a date. shares: an average count. perShare: dollars a share. */
export type Kind = "flow" | "balance" | "shares" | "perShare"

export const LINES = {
  revenue: ["Revenue", "flow", ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet", "RevenuesNetOfInterestExpense", "RegulatedAndUnregulatedOperatingRevenue"]],
  cost_of_revenue: ["Cost of revenue", "flow", ["CostOfRevenue", "CostOfGoodsAndServicesSold", "CostOfGoodsSold"]],
  gross_profit: ["Gross profit", "flow", ["GrossProfit"]],
  r_and_d: ["Research and development", "flow", ["ResearchAndDevelopmentExpense", "ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost", "ResearchAndDevelopmentExpenseSoftwareExcludingAcquiredInProcessCost"]],
  admin: ["Selling, general, admin", "flow", ["SellingGeneralAndAdministrativeExpense"]],
  operating_income: ["Operating income", "flow", ["OperatingIncomeLoss"]],
  interest: ["Interest expense", "flow", ["InterestExpense", "InterestExpenseNonoperating", "InterestExpenseDebt"]],
  pretax_income: [
    "Pretax income",
    "flow",
    [
      "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
      "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments",
    ],
  ],
  tax: ["Income tax", "flow", ["IncomeTaxExpenseBenefit"]],
  net_income: ["Net income", "flow", ["NetIncomeLoss", "ProfitLoss"]],
  eps: ["EPS, GAAP", "perShare", ["EarningsPerShareDiluted"]],
  shares: ["Diluted shares", "shares", ["WeightedAverageNumberOfDilutedSharesOutstanding"]],
  operating_cash_flow: ["Operating cash flow", "flow", ["NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"]],
  capex: ["Capital spending", "flow", ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets", "PaymentsToAcquireOilAndGasPropertyAndEquipment"]],
  depreciation: ["Depreciation", "flow", ["DepreciationDepletionAndAmortization", "DepreciationAndAmortization", "Depreciation", "DepreciationAmortizationAndAccretionNet"]],
  stock_pay: ["Stock pay", "flow", ["ShareBasedCompensation"]],
  buybacks: ["Buybacks", "flow", ["PaymentsForRepurchaseOfCommonStock"]],
  dividends: ["Dividends paid", "flow", ["PaymentsOfDividendsCommonStock", "PaymentsOfDividends", "DividendsCommonStockCash", "PaymentsOfOrdinaryDividends"]],
  cash: ["Cash", "balance", ["CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"]],
  receivables: ["Receivables", "balance", ["AccountsReceivableNetCurrent", "ReceivablesNetCurrent"]],
  inventory: ["Inventory", "balance", ["InventoryNet", "InventoryFinishedGoodsNetOfReserves"]],
  property: ["Property and equipment", "balance", ["PropertyPlantAndEquipmentNet"]],
  assets: ["Total assets", "balance", ["Assets"]],
  debt_current: ["Debt due in a year", "balance", ["LongTermDebtCurrent", "DebtCurrent", "NotesPayableCurrent"]],
  debt: ["Long-term debt", "balance", ["LongTermDebtNoncurrent", "LongTermNotesAndLoans", "LongTermDebtAndCapitalLeaseObligations"]],
  equity: ["Shareholders' equity", "balance", ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"]],
  backlog: ["Backlog (remaining obligations)", "balance", ["RevenueRemainingPerformanceObligation"]],
} as const satisfies Record<string, readonly [string, Kind, readonly string[]]>

export type Line = keyof typeof LINES
export const LINE_KEYS = Object.keys(LINES) as Line[]

export interface Period {
  /** The last day of the period, ISO. */
  end: string
  /** By line: the shared lines, and any a pack reads. */
  figures: Record<string, Figure>
}

export interface Statements {
  /** Oldest first. */
  quarters: Period[]
  years: Period[]
}

const DAY = 86_400_000
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY
// Up to 125 days: some retailers have a sixteen-week fourth quarter.
const QUARTER = (n: number) => n >= 75 && n <= 125
const YEAR = (n: number) => n >= 340 && n <= 390

/** A line a pack reads on top of the shared ones: its label, kind and the XBRL tags it may be reported under. */
export type ExtraLines = Record<string, readonly [label: string, kind: Kind, tags: readonly string[]]>

export function statements(reported: Reported, keep = { quarters: 12, years: 6 }, extra: ExtraLines = {}): Statements {
  const lines: ExtraLines = { ...LINES, ...extra }
  // One value for each span a tag reports, the latest filing winning, so restatements are in.
  const spans = new Map<string, Fact[]>()
  const factsOf = (tag: string) => {
    const known = spans.get(tag)
    if (known) return known
    // Some filers also report a tag in a unit of their own ("pure"), listed first and long out of date.
    const units = reported[tag]?.units ?? {}
    const latest = new Map<string, Fact>()
    for (const fact of (units.USD ?? units["USD/shares"] ?? units.shares ?? Object.values(units)[0] ?? []).toSorted((a, b) => a.filed.localeCompare(b.filed)))
      latest.set(`${fact.start ?? ""}/${fact.end}`, fact)
    const facts = [...latest.values()]
    spans.set(tag, facts)
    return facts
  }

  // The period ends are those that revenue or net income cover.
  const covering = [...LINES.revenue[2], ...LINES.net_income[2]].flatMap(factsOf).filter((f) => f.start)
  const ends = (length: (n: number) => boolean) => distinct(covering.filter((f) => length(days(f.start!, f.end))).map((f) => f.end))
  const yearEnds = ends(YEAR)
  // A fourth quarter is often only inside the full year, so year ends are quarter ends too.
  const quarterEnds = distinct([...ends(QUARTER), ...yearEnds])

  const quarter = (tag: string, kind: Kind, end: string): Omit<Figure, "tag"> | undefined => {
    const at = factsOf(tag).filter((f) => f.end === end)
    const direct = at.find((f) => f.start && QUARTER(days(f.start, f.end)))
    if (direct) return { v: direct.val, basis: "filed", filed: direct.filed, form: direct.form }
    if (kind === "shares") return undefined
    for (const whole of at.filter((f) => f.start && days(f.start, f.end) > 105)) {
      const before = factsOf(tag).find((f) => f.start === whole.start && QUARTER(days(f.end, whole.end)))
      if (before) return { v: round(whole.val - before.val), basis: "worked", filed: whole.filed, form: whole.form }
    }
    return undefined
  }
  const read = (end: string, length: "quarter" | "year"): Period => ({
    end,
    figures: Object.fromEntries(
      Object.keys(lines).flatMap((line) => {
        const [, kind, tags] = lines[line]!
        for (const tag of tags) {
          const found =
            kind === "balance"
              ? factsOf(tag)
                  .filter((f) => !f.start && f.end === end)
                  .map((f) => ({ v: f.val, basis: "filed" as const, filed: f.filed, form: f.form }))[0]
              : length === "quarter"
                ? quarter(tag, kind, end)
                : factsOf(tag)
                    .filter((f) => f.end === end && f.start && YEAR(days(f.start, f.end)))
                    .map((f) => ({ v: f.val, basis: "filed" as const, filed: f.filed, form: f.form }))[0]
          if (found) return [[line, { ...found, tag }]]
        }
        return []
      }),
    ),
  })
  return {
    quarters: quarterEnds.slice(-keep.quarters).map((end) => read(end, "quarter")),
    years: yearEnds.slice(-keep.years).map((end) => read(end, "year")),
  }
}

/** Ends in order, without the near-duplicates a restated fiscal calendar leaves. */
function distinct(ends: string[]) {
  return [...new Set(ends)].toSorted().filter((end, i, all) => i === all.length - 1 || days(end, all[i + 1]!) > 20)
}

const round = (n: number) => Math.round(n * 1e6) / 1e6
