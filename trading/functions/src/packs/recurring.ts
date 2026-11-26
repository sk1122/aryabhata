import type { PackDefinition, ValuationMethod } from "./types"
import { amount, earnings, eps, evMethod, has, historyOfEarnings, money, otherIncomeOf, peMethod, pct, scale, SHARED_DRIVERS, sharedFormula, total, YEAR_CLOSE, YEAR_SUM, yearRatios } from "./shared"

/** Price / free cash flow on the next four quarters' free cash flow a share, from the first forecast quarter's share count. */
const pfcf: ValuationMethod = {
  key: "pfcf",
  label: "Price / free cash flow",
  multiple: { driver: "pfcf_multiple", label: "P/FCF multiple", range: [1, 200] },
  apply({ ahead }) {
    const dollars = total(ahead, "free_cash_flow")
    const shares = ahead[0]?.shares
    if (dollars === undefined || dollars <= 0 || !shares) return undefined
    const perShare = dollars / shares
    return {
      basis: `free cash flow a share, next four quarters: ${eps(perShare)}`,
      amountLabel: "free cash flow a share",
      amount: perShare,
      amountText: (e) => eps(e),
      perShare: (multiple, e) => e * multiple,
    }
  },
}

/**
 * The recurring revenue pack: software and subscription companies. Each cost is a share of revenue, and deferred
 * revenue rolls forward into billings, so the trader sees how much of the year is already paid for.
 */
export const recurring: PackDefinition = {
  id: "recurring",
  label: "Recurring revenue model",
  about: "Subscription and software companies: revenue growth, each cost as a share of revenue, and deferred revenue rolling into billings.",
  sic: [
    [7370, 7379],
    [4812, 4813],
    [4833, 4841],
    [7841, 7841],
    [6282, 6282],
  ],
  tickers: [],
  segments: true,
  lines: {
    // Some software filers report R&D under this tag only; the shared line reads the others.
    recurring_sales_marketing: ["Sales and marketing", "flow", ["SellingAndMarketingExpense"]],
    recurring_general_admin: ["General and admin", "flow", ["GeneralAndAdministrativeExpense"]],
    recurring_deferred_current: ["Deferred revenue, current", "balance", ["ContractWithCustomerLiabilityCurrent", "DeferredRevenueCurrent"]],
    recurring_deferred_noncurrent: ["Deferred revenue, noncurrent", "balance", ["ContractWithCustomerLiabilityNoncurrent", "DeferredRevenueNoncurrent"]],
  },
  drivers: {
    revenue_growth_pct: { label: "Revenue growth", unit: "pct", need: "required", range: [-90, 500] },
    gross_margin_pct: { label: "Gross margin", unit: "pct", need: "required", range: [-100, 100] },
    r_and_d_pct: { label: "Research and development, % of revenue", unit: "pct", need: "required", range: [0, 200] },
    sales_marketing_pct: { label: "Sales and marketing, % of revenue", unit: "pct", need: "required", range: [0, 200] },
    admin_pct: { label: "General and admin, % of revenue", unit: "pct", need: "required", range: [0, 200] },
    other_opex_pct: { label: "Other operating expense, % of revenue", unit: "pct", need: 0, range: [-100, 200] },
    other_income_bn: {
      label: "Other income (interest and other, net)",
      unit: "bn",
      need: 0,
      range: (latest) => (latest.revenue === undefined ? [-1000, 1000] : [-(latest.revenue / 1e9), latest.revenue / 1e9]),
    },
    fcf_margin_pct: { label: "Free cash flow / revenue", unit: "pct", need: "optional", range: [-200, 200] },
    deferred_revenue_growth_pct: { label: "Deferred revenue growth, a year", unit: "pct", need: "optional", range: [-90, 500] },
    ...SHARED_DRIVERS,
  },
  reported(v, { yearAgo, prior }) {
    v.revenue_growth_pct = scale(v.growth, 100)
    if (v.gross_profit === undefined && has(v, "revenue", "cost_of_revenue")) v.gross_profit = v.revenue! - v.cost_of_revenue!
    if (has(v, "gross_profit", "revenue") && v.revenue) v.gross_margin = v.gross_profit! / v.revenue!
    if (has(v, "free_cash_flow", "revenue") && v.revenue) v.fcf_margin = v.free_cash_flow! / v.revenue!
    v.gross_margin_pct = scale(v.gross_margin, 100)
    v.fcf_margin_pct = scale(v.fcf_margin, 100)
    // Where filings give selling, general and admin only, general and admin is what is left after selling and marketing.
    const general = v.recurring_general_admin ?? (has(v, "admin", "recurring_sales_marketing") ? v.admin! - v.recurring_sales_marketing! : undefined)
    // Other operating expense is what remains of operating income once the named costs are taken off gross profit.
    if (general !== undefined && has(v, "gross_profit", "r_and_d", "recurring_sales_marketing", "operating_income"))
      v.other_opex = v.gross_profit! - v.r_and_d! - v.recurring_sales_marketing! - general - v.operating_income!
    const share = (n: number | undefined) => (n === undefined || !v.revenue ? undefined : (n / v.revenue) * 100)
    v.r_and_d_pct = share(v.r_and_d)
    v.sales_marketing_pct = share(v.recurring_sales_marketing)
    v.admin_pct = share(general)
    v.other_opex_pct = share(v.other_opex)
    if (has(v, "recurring_deferred_current", "recurring_deferred_noncurrent")) v.deferred = v.recurring_deferred_current! + v.recurring_deferred_noncurrent!
    v.deferred_revenue_growth_pct = v.deferred !== undefined && yearAgo?.deferred ? (v.deferred / yearAgo.deferred - 1) * 100 : undefined
    if (v.revenue !== undefined && v.deferred !== undefined && prior?.deferred !== undefined) v.billings = v.revenue + v.deferred - prior.deferred
    if (v.growth !== undefined && v.fcf_margin !== undefined) v.rule_of_40 = v.growth * 100 + v.fcf_margin * 100
    v.s_deferred_open = prior?.deferred
    v.s_recognised = v.revenue
    otherIncomeOf(v)
    historyOfEarnings(v)
  },
  forecast(v, { at, yearAgo, prior }) {
    const revenue = v.revenue
    const share = (driver: string) => {
      const percent = at(driver)
      return revenue === undefined || percent === undefined ? undefined : (revenue * percent) / 100
    }
    const grossMargin = at("gross_margin_pct")
    if (revenue !== undefined && grossMargin !== undefined) v.gross_profit = (revenue * grossMargin) / 100
    if (v.gross_profit !== undefined && revenue) v.gross_margin = v.gross_profit / revenue
    v.r_and_d = share("r_and_d_pct")
    v.recurring_sales_marketing = share("sales_marketing_pct")
    v.recurring_general_admin = share("admin_pct")
    v.other_opex = share("other_opex_pct")
    if (has(v, "gross_profit", "r_and_d", "recurring_sales_marketing", "recurring_general_admin", "other_opex"))
      v.operating_income = v.gross_profit! - v.r_and_d! - v.recurring_sales_marketing! - v.recurring_general_admin! - v.other_opex!
    const other = at("other_income_bn")
    if (v.operating_income !== undefined && other !== undefined) v.pretax_income = v.operating_income + other * 1e9
    earnings(v, at)
    const fcfMargin = at("fcf_margin_pct")
    if (revenue !== undefined && fcfMargin !== undefined) v.free_cash_flow = (revenue * fcfMargin) / 100
    if (v.free_cash_flow !== undefined && revenue) v.fcf_margin = v.free_cash_flow / revenue
    if (v.growth !== undefined && v.fcf_margin !== undefined) v.rule_of_40 = v.growth * 100 + v.fcf_margin * 100
    v.s_deferred_open = prior?.deferred
    v.s_recognised = revenue
    const deferredGrowth = at("deferred_revenue_growth_pct")
    if (yearAgo?.deferred !== undefined && deferredGrowth !== undefined) v.deferred = (yearAgo.deferred * (100 + deferredGrowth)) / 100
    if (has(v, "revenue", "deferred") && prior?.deferred !== undefined) v.billings = v.revenue! + v.deferred! - prior.deferred
  },
  summary: [
    { key: "revenue", label: "Revenue", unit: "bn" },
    { key: "growth", label: "growth", unit: "pct", indent: true },
    { key: "gross_margin", label: "Gross margin", unit: "pct" },
    { key: "margin", label: "Operating margin", unit: "pct" },
    { key: "eps", label: "EPS, GAAP", unit: "eps" },
    { key: "eps_adjusted", label: "EPS, adjusted", unit: "eps" },
    { key: "free_cash_flow", label: "Free cash flow", unit: "bn" },
    { key: "fcf_margin", label: "Free cash flow margin", unit: "pct" },
    { key: "rule_of_40", label: "Rule of 40", unit: "num" },
    { key: "deferred", label: "Deferred revenue", unit: "bn" },
    { key: "billings", label: "Billings", unit: "bn" },
  ],
  schedules: [
    { section: "DEFERRED REVENUE", key: "s_deferred_open", label: "Opening", unit: "bn" },
    { section: "DEFERRED REVENUE", key: "billings", label: "Billings", unit: "bn" },
    { section: "DEFERRED REVENUE", key: "s_recognised", label: "Revenue recognised", unit: "bn" },
    { section: "DEFERRED REVENUE", key: "deferred", label: "Closing", unit: "bn" },
  ],
  rests: {
    revenue: ["revenue_growth_pct"],
    growth: ["revenue_growth_pct"],
    gross_profit: ["gross_margin_pct"],
    gross_margin: ["gross_margin_pct"],
    r_and_d: ["r_and_d_pct"],
    recurring_sales_marketing: ["sales_marketing_pct"],
    recurring_general_admin: ["admin_pct"],
    operating_income: ["gross_margin_pct", "r_and_d_pct", "sales_marketing_pct", "admin_pct", "other_opex_pct"],
    margin: ["gross_margin_pct", "r_and_d_pct", "sales_marketing_pct", "admin_pct", "other_opex_pct"],
    pretax_income: ["other_income_bn"],
    tax: ["tax_rate_pct"],
    net_income: ["tax_rate_pct"],
    eps: ["diluted_shares_bn", "tax_rate_pct"],
    eps_adjusted: ["eps_adjustment"],
    free_cash_flow: ["fcf_margin_pct"],
    fcf_margin: ["fcf_margin_pct"],
    rule_of_40: ["revenue_growth_pct", "fcf_margin_pct"],
    deferred: ["deferred_revenue_growth_pct"],
    billings: ["deferred_revenue_growth_pct", "revenue_growth_pct"],
    s_recognised: ["revenue_growth_pct"],
    shares: ["diluted_shares_bn"],
  },
  formula(row, { v, yearAgo, prior }) {
    const shared = sharedFormula(row, v)
    if (shared !== undefined) return shared
    switch (row) {
      case "gross_profit":
        return v.revenue !== undefined && v.gross_margin_pct !== undefined ? `revenue ${money(v.revenue)} × gross margin ${pct(v.gross_margin_pct)}` : undefined
      case "gross_margin":
        return v.gross_profit !== undefined && v.revenue ? `gross profit ${money(v.gross_profit)} ÷ revenue ${money(v.revenue)}` : undefined
      case "r_and_d":
        return v.revenue !== undefined && v.r_and_d_pct !== undefined ? `revenue ${money(v.revenue)} × research and development ${pct(v.r_and_d_pct)}` : undefined
      case "recurring_sales_marketing":
        return v.revenue !== undefined && v.sales_marketing_pct !== undefined ? `revenue ${money(v.revenue)} × sales and marketing ${pct(v.sales_marketing_pct)}` : undefined
      case "recurring_general_admin":
        return v.revenue !== undefined && v.admin_pct !== undefined ? `revenue ${money(v.revenue)} × general and admin ${pct(v.admin_pct)}` : undefined
      case "operating_income":
        return v.gross_profit !== undefined && v.r_and_d !== undefined && v.recurring_sales_marketing !== undefined && v.recurring_general_admin !== undefined && v.other_opex !== undefined
          ? `gross profit ${money(v.gross_profit)} − research and development ${money(v.r_and_d)} − sales and marketing ${money(v.recurring_sales_marketing)} − general and admin ${money(v.recurring_general_admin)} − other ${money(v.other_opex)}`
          : undefined
      case "pretax_income":
        if (v.operating_income === undefined || v.other_income_bn === undefined) return undefined
        return `operating income ${money(v.operating_income)} + other income ${amount("bn", v.other_income_bn)}`
      case "free_cash_flow":
        return v.revenue !== undefined && v.fcf_margin_pct !== undefined ? `revenue ${money(v.revenue)} × free cash flow margin ${pct(v.fcf_margin_pct)}` : undefined
      case "fcf_margin":
        return v.free_cash_flow !== undefined && v.revenue ? `free cash flow ${money(v.free_cash_flow)} ÷ revenue ${money(v.revenue)}` : undefined
      case "rule_of_40":
        return v.growth !== undefined && v.fcf_margin !== undefined ? `growth ${pct(v.growth * 100)} + free cash flow margin ${pct(v.fcf_margin * 100)}` : undefined
      case "deferred":
        return yearAgo?.deferred !== undefined && v.deferred_revenue_growth_pct !== undefined
          ? `deferred revenue a year earlier ${money(yearAgo.deferred)} × (1 + growth ${pct(v.deferred_revenue_growth_pct)})`
          : undefined
      case "billings":
        return v.revenue !== undefined && v.deferred !== undefined && prior?.deferred !== undefined
          ? `revenue ${money(v.revenue)} + deferred revenue ${money(v.deferred)} − deferred revenue before ${money(prior.deferred)}`
          : undefined
      case "s_recognised":
        return v.revenue !== undefined ? `revenue ${money(v.revenue)}` : undefined
      case "s_deferred_open":
        return "the closing of the quarter before"
      default:
        return undefined
    }
  },
  year: {
    sum: [...YEAR_SUM, "recurring_sales_marketing", "recurring_general_admin", "other_opex", "billings", "s_recognised"],
    opening: ["s_deferred_open"],
    closing: [...YEAR_CLOSE, "deferred"],
    ratios(v, yearAgo) {
      yearRatios(v, yearAgo)
      if (v.gross_profit !== undefined && v.revenue) v.gross_margin = v.gross_profit / v.revenue
      if (v.free_cash_flow !== undefined && v.revenue) v.fcf_margin = v.free_cash_flow / v.revenue
      if (v.growth !== undefined && v.fcf_margin !== undefined) v.rule_of_40 = v.growth * 100 + v.fcf_margin * 100
    },
  },
  checks: [
    ["revenue_growth_pct", "revenue growth", 30],
    ["gross_margin_pct", "gross margin", 15],
  ],
  valuation: [peMethod, evMethod("evsales", "EV / sales", "evsales_multiple", [0.1, 100], (q) => q.revenue, "Revenue"), pfcf],
  lastQuarter: ["revenue", "margin", "eps", "free_cash_flow", "rule_of_40"],
  focus: "rule_of_40",
}
