import type { DriverDefinition, Spec, Unit, Values, ValuationMethod } from "./types"

/** Segment growth keys are `segment:<name>`, the name of each recorded segment and of `Other`. */
export const SEGMENT = "segment:"

/** Assumptions every pack that earns a profit shares: tax, diluted shares and the adjusted-to-GAAP gap. */
export const SHARED_DRIVERS = {
  tax_rate_pct: { label: "Tax rate", unit: "pct", need: "required", range: [0, 60] },
  diluted_shares_bn: {
    label: "Diluted shares",
    unit: "shares",
    need: "required",
    range: (latest) => (latest.shares === undefined ? [0.0001, 1000] : [latest.shares / 2e9, (latest.shares * 2) / 1e9]),
  },
  eps_adjustment: { label: "Adjusted less GAAP EPS", unit: "eps", need: "optional", range: [-50, 50] },
} as const satisfies Record<string, DriverDefinition>

export const has = (v: Values, ...keys: string[]) => keys.every((key) => v[key] !== undefined)
export const scale = (n: number | undefined, by: number) => (n === undefined ? undefined : n * by)

/** A figure as the page and the desk write it. Keys ending in pct or segment: are already percent; keys ending in bn are already billions. */
export function show(v: number | undefined, unit: Unit, row?: string) {
  if (v === undefined) return ""
  if (unit === "pct") return `${(row?.endsWith("_pct") || row?.startsWith(SEGMENT) ? v : v * 100).toFixed(1)}%`
  if (unit === "eps") return v.toFixed(2)
  if (unit === "num") return v.toFixed(1)
  const billions = row?.endsWith("_bn") ? v : v / 1e9
  return billions.toFixed(Math.abs(billions) >= 100 ? 1 : 2)
}

/** A number as the desk reads it, for formulas: percentages with a percent sign, money in billions, EPS in dollars. */
export function amount(unit: Unit | "x", n: number | undefined) {
  if (n === undefined) return ""
  if (unit === "pct") return `${n.toFixed(1)}%`
  if (unit === "x") return `${n.toFixed(1)}x`
  if (unit === "eps") return n.toFixed(2)
  if (unit === "num") return n.toFixed(1)
  return n.toFixed(Math.abs(n) >= 100 ? 1 : 2)
}

/** Dollars as billions text, percent as text, EPS, and a valuation multiple in its own unit. */
export const money = (dollars: number | undefined) => show(dollars, "bn")
export const pct = (percent: number | undefined) => amount("pct", percent)
export const eps = (dollars: number | undefined) => amount("eps", dollars)
export const multipleText = (n: number, unit: "x" | "bn" = "x") => (unit === "bn" ? `$${n.toFixed(2)}bn` : amount("x", n))

/** The shared earnings lines: tax, net income, shares, EPS and adjusted EPS, from pretax income. */
export function earnings(v: Values, at: (key: string) => number | undefined, preferred = 0) {
  const tax = at("tax_rate_pct")
  if (v.pretax_income !== undefined && tax !== undefined) {
    // A loss is shown without a tax credit.
    v.tax = Math.max(0, v.pretax_income) * (tax / 100)
    v.net_income = v.pretax_income - v.tax
  }
  const shares = at("diluted_shares_bn")
  if (shares !== undefined) v.shares = shares * 1e9
  if (v.net_income !== undefined && v.shares) v.eps = (v.net_income - preferred) / v.shares
  const adjustment = at("eps_adjustment")
  if (v.eps !== undefined && adjustment !== undefined) v.eps_adjusted = v.eps + adjustment
}

/** Tax rate and diluted shares as reported. */
export function historyOfEarnings(v: Values) {
  if (has(v, "tax", "pretax_income") && v.pretax_income! > 0) v.tax_rate_pct = (v.tax! / v.pretax_income!) * 100
  v.diluted_shares_bn = scale(v.shares, 1e-9)
}

/** Other income (pretax less operating income) as reported, in billions. */
export function otherIncomeOf(v: Values) {
  if (has(v, "pretax_income", "operating_income")) v.other_income_bn = (v.pretax_income! - v.operating_income!) / 1e9
}

/** Operating cash flow margin, capital spending and backlog as reported. */
export function cashHistory(v: Values) {
  if (has(v, "operating_cash_flow", "revenue") && v.revenue) v.cash_flow_margin_pct = (v.operating_cash_flow! / v.revenue) * 100
  v.capex_bn = scale(v.capex, 1e-9)
  v.backlog_bn = scale(v.backlog, 1e-9)
}

/** Operating cash flow, capital spending and free cash flow, from revenue and the cash flow margin. */
export function cashFlow(v: Values, at: (key: string) => number | undefined) {
  const cashMargin = at("cash_flow_margin_pct")
  if (v.revenue !== undefined && cashMargin !== undefined) v.operating_cash_flow = v.revenue * (cashMargin / 100)
  const capex = at("capex_bn")
  if (capex !== undefined) v.capex = capex * 1e9
  if (v.operating_cash_flow !== undefined && v.capex !== undefined) v.free_cash_flow = v.operating_cash_flow - v.capex
}

/** Sum over the four forecast quarters when every one has it, else undefined. */
export function total(ahead: Values[], key: string) {
  return ahead.every((q) => q[key] !== undefined) ? ahead.reduce((sum, q) => sum + q[key]!, 0) : undefined
}

/** Price / earnings on the next four quarters' adjusted EPS if all four have it, else GAAP EPS. */
export const peMethod: ValuationMethod = {
  key: "pe",
  label: "Price / earnings",
  multiple: { driver: "pe_multiple", label: "P/E multiple", range: [1, 200] },
  apply({ ahead }) {
    const adjusted = ahead.every((q) => q.eps_adjusted !== undefined)
    const amountLabel = adjusted ? "adjusted EPS" : "GAAP EPS"
    const value = adjusted ? total(ahead, "eps_adjusted") : total(ahead, "eps")
    if (value === undefined || value <= 0) return undefined
    return {
      basis: `${amountLabel}, next four quarters: ${eps(value)}`,
      amountLabel,
      amount: value,
      amountText: (e) => eps(e),
      perShare: (multiple, e) => e * multiple,
    }
  },
}

/**
 * Enterprise value over a measure of the next four quarters, less the latest net debt, over the first forecast
 * quarter's shares. The multiple's label is the method's label with the spaces taken out of the slash: "EV/EBITDA".
 */
export function evMethod(
  key: string,
  label: string,
  driver: string,
  range: [number, number],
  measure: (v: Values) => number | undefined,
  amountName: string,
): ValuationMethod {
  return {
    key,
    label,
    multiple: { driver, label: `${label.replace(" / ", "/")} multiple`, range },
    apply({ ahead, latest }) {
      const values = ahead.map(measure).filter((x): x is number => x !== undefined)
      const netDebt = latest.net_debt
      const shares = ahead[0]?.shares
      if (values.length < ahead.length || netDebt === undefined || !shares) return undefined
      const sum = values.reduce((s, x) => s + x, 0)
      return {
        basis: `${amountName}, next four quarters: ${money(sum)} billion, net debt ${money(netDebt)} billion`,
        amountLabel: amountName,
        amount: sum,
        amountText: (e) => `${money(e)} billion`,
        perShare: (multiple, e) => (e * multiple - netDebt) / shares,
      }
    },
  }
}

/** Enterprise value over the next four quarters' operating income plus depreciation. */
export const evEbitda = evMethod(
  "ev_ebitda",
  "EV / EBITDA",
  "ev_ebitda_multiple",
  [1, 100],
  (q) => (q.operating_income !== undefined && q.depreciation !== undefined ? q.operating_income + q.depreciation : undefined),
  "EBITDA",
)

/** Summary rows every pack shows. */
export const SUMMARY: Spec[] = [
  { key: "backlog", label: "Backlog", unit: "bn" },
  { key: "revenue", label: "Revenue", unit: "bn" },
  { key: "growth", label: "growth", unit: "pct", indent: true },
  { key: "margin", label: "Operating margin", unit: "pct" },
  { key: "eps", label: "EPS, GAAP", unit: "eps" },
  { key: "eps_adjusted", label: "EPS, adjusted", unit: "eps" },
  { key: "capex", label: "Capital spending", unit: "bn" },
  { key: "free_cash_flow", label: "Free cash flow", unit: "bn" },
]

/** Lines a fiscal year adds up over its quarters, and the balances it closes on, shared by every pack. */
export const YEAR_SUM = ["revenue", "cost_of_revenue", "gross_profit", "r_and_d", "admin", "operating_income", "interest", "pretax_income", "tax", "net_income", "eps", "eps_adjusted", "operating_cash_flow", "capex", "depreciation", "stock_pay", "buybacks", "dividends", "free_cash_flow"]
export const YEAR_CLOSE = ["cash", "receivables", "inventory", "property", "assets", "debt_current", "debt", "total_debt", "equity", "backlog", "net_debt", "s_debt_close"]

/** A fiscal year's growth and margin. */
export function yearRatios(v: Values, yearAgo?: Values) {
  if (v.revenue !== undefined && yearAgo?.revenue) v.growth = v.revenue / yearAgo.revenue - 1
  if (v.revenue && v.operating_income !== undefined) v.margin = v.operating_income / v.revenue
}

/** The arithmetic of the rows every pack calculates the same way. */
export function sharedFormula(row: string, v: Values): string | undefined {
  switch (row) {
    case "margin":
      return v.operating_income !== undefined && v.revenue ? `operating income ${money(v.operating_income)} ÷ revenue ${money(v.revenue)}` : undefined
    case "tax":
      return v.pretax_income !== undefined && v.tax_rate_pct !== undefined ? `pretax income ${money(v.pretax_income)} × tax rate ${pct(v.tax_rate_pct)} (none on a loss)` : undefined
    case "net_income":
      return v.pretax_income !== undefined && v.tax !== undefined ? `pretax income ${money(v.pretax_income)} − tax ${money(v.tax)}` : undefined
    case "eps":
      return v.net_income !== undefined && v.shares ? `net income ${money(v.net_income)} ÷ diluted shares ${money(v.shares)}` : undefined
    case "eps_adjusted":
      return v.eps !== undefined && v.eps_adjustment !== undefined ? `GAAP EPS ${eps(v.eps)} + adjusted less GAAP EPS ${eps(v.eps_adjustment)}` : undefined
    case "operating_cash_flow":
      return v.revenue !== undefined && v.cash_flow_margin_pct !== undefined ? `revenue ${money(v.revenue)} × operating cash flow margin ${pct(v.cash_flow_margin_pct)}` : undefined
    case "free_cash_flow":
      return v.operating_cash_flow !== undefined && v.capex !== undefined ? `operating cash flow ${money(v.operating_cash_flow)} − capital spending ${money(v.capex)}` : undefined
    default:
      return undefined
  }
}
