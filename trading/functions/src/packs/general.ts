import type { PackDefinition } from "./types"
import { amount, cashFlow, cashHistory, earnings, evEbitda, historyOfEarnings, money, otherIncomeOf, peMethod, pct, scale, SHARED_DRIVERS, sharedFormula, SUMMARY, YEAR_CLOSE, YEAR_SUM, yearRatios } from "./shared"

/** The general pack: a company whose operating margin is what it forecasts. Revenue comes from growth or recorded segments. */
export const general: PackDefinition = {
  id: "general",
  label: "General model",
  about: "Revenue growth and operating margin, with other income, tax and the share count.",
  sic: [],
  tickers: [],
  segments: true,
  lines: {},
  drivers: {
    revenue_growth_pct: { label: "Revenue growth", unit: "pct", need: "required", range: [-90, 500] },
    operating_margin_pct: { label: "Operating margin", unit: "pct", need: "required", range: [-200, 95] },
    other_income_bn: {
      label: "Other income (general: interest and other, net)",
      unit: "bn",
      need: "required",
      range: (latest) => (latest.revenue === undefined ? [-1000, 1000] : [-(latest.revenue / 1e9), latest.revenue / 1e9]),
    },
    ...SHARED_DRIVERS,
    cash_flow_margin_pct: { label: "Operating cash flow / revenue", unit: "pct", need: "optional", range: [-200, 300] },
    capex_bn: { label: "Capital spending", unit: "bn", need: "optional", range: (latest) => (latest.revenue === undefined ? [0, 1000] : [0, (latest.revenue / 1e9) * 5]) },
    backlog_bn: { label: "Backlog", unit: "bn", need: "optional", range: (latest) => (latest.revenue === undefined ? [0, 100_000] : [0, (latest.revenue / 1e9) * 200]) },
  },
  reported(v) {
    v.revenue_growth_pct = scale(v.growth, 100)
    v.operating_margin_pct = scale(v.margin, 100)
    otherIncomeOf(v)
    historyOfEarnings(v)
    cashHistory(v)
    v.s_debt_close = v.total_debt
  },
  forecast(v, { at }) {
    const margin = at("operating_margin_pct")
    if (margin !== undefined) {
      v.margin = margin / 100
      if (v.revenue !== undefined) v.operating_income = v.revenue * v.margin
    }
    const other = at("other_income_bn")
    if (v.operating_income !== undefined && other !== undefined) v.pretax_income = v.operating_income + other * 1e9
    earnings(v, at)
    cashFlow(v, at)
    const backlog = at("backlog_bn")
    if (backlog !== undefined) v.backlog = backlog * 1e9
  },
  summary: SUMMARY,
  schedules: [
    { section: "PROPERTY", key: "capex", label: "Capital spending", unit: "bn" },
    { section: "PROPERTY", key: "property", label: "Closing", unit: "bn" },
    { section: "CASH", key: "operating_cash_flow", label: "Operating cash flow", unit: "bn" },
    { section: "CASH", key: "capex", label: "Capital spending", unit: "bn" },
    { section: "CASH", key: "cash", label: "Closing", unit: "bn" },
    { section: "DEBT", key: "s_debt_close", label: "Closing", unit: "bn" },
  ],
  rests: {
    revenue: ["revenue_growth_pct"],
    growth: ["revenue_growth_pct"],
    operating_income: ["operating_margin_pct"],
    margin: ["operating_margin_pct"],
    pretax_income: ["other_income_bn"],
    tax: ["tax_rate_pct"],
    net_income: ["tax_rate_pct"],
    eps: ["diluted_shares_bn", "tax_rate_pct"],
    eps_adjusted: ["eps_adjustment"],
    operating_cash_flow: ["cash_flow_margin_pct"],
    capex: ["capex_bn"],
    free_cash_flow: ["capex_bn", "cash_flow_margin_pct"],
    backlog: ["backlog_bn"],
    shares: ["diluted_shares_bn"],
  },
  formula(row, { v }) {
    const shared = sharedFormula(row, v)
    if (shared !== undefined) return shared
    switch (row) {
      case "operating_income":
        return v.revenue !== undefined && v.operating_margin_pct !== undefined ? `revenue ${money(v.revenue)} × margin ${pct(v.operating_margin_pct)}` : undefined
      case "pretax_income":
        if (v.operating_income === undefined || v.other_income_bn === undefined) return undefined
        return `operating income ${money(v.operating_income)} + interest and other ${amount("bn", v.other_income_bn)}`
      default:
        return undefined
    }
  },
  year: { sum: YEAR_SUM, opening: [], closing: YEAR_CLOSE, ratios: yearRatios },
  checks: [
    ["revenue_growth_pct", "revenue growth", 30],
    ["operating_margin_pct", "operating margin", 15],
  ],
  warnings({ quarters }) {
    return quarters.flatMap(({ label, v }) => (v.backlog !== undefined && v.backlog < 0 ? [`${label} backlog would be −${money(-v.backlog)} billion: check the new bookings and the share delivered.`] : []))
  },
  valuation: [peMethod, evEbitda],
  lastQuarter: ["revenue", "margin", "eps", "free_cash_flow", "backlog"],
  focus: "free_cash_flow",
}
