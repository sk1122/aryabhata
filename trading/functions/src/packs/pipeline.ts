import type { PackDefinition } from "./types"
import { amount, earnings, has, historyOfEarnings, money, otherIncomeOf, pct, peMethod, scale, SHARED_DRIVERS, sharedFormula, YEAR_CLOSE, YEAR_SUM, yearRatios } from "./shared"

/**
 * The pipeline pack: drug makers and biotechs whose value is mostly in products not yet sold. Revenue and spending
 * are assumptions, and the cash the company burns sets how long it can keep going.
 */
export const pipeline: PackDefinition = {
  id: "pipeline",
  label: "Pipeline model",
  about: "Drug makers and biotechs: revenue, research spending, cash burn and runway, with the risk-adjusted pipeline valued on top of net cash.",
  sic: [
    [2834, 2836],
    [8731, 8731],
  ],
  tickers: [],
  lines: {
    // Companies differ in which tag they use: a current or noncurrent balance with no such line holds none of it.
    pipeline_marketable_current: ["Marketable securities, current", "balance", ["MarketableSecuritiesCurrent", "AvailableForSaleSecuritiesDebtSecuritiesCurrent", "ShortTermInvestments"]],
    pipeline_marketable_noncurrent: ["Marketable securities, noncurrent", "balance", ["MarketableSecuritiesNoncurrent", "AvailableForSaleSecuritiesDebtSecuritiesNoncurrent", "LongTermInvestments"]],
    pipeline_general_admin: ["General and administrative", "flow", ["GeneralAndAdministrativeExpense"]],
  },
  drivers: {
    revenue_bn: { label: "Revenue", unit: "bn", need: "required", range: [0, 200] },
    gross_margin_pct: { label: "Gross margin", unit: "pct", need: "required", range: [-200, 100] },
    r_and_d_bn: { label: "Research and development", unit: "bn", need: "required", range: [0, 50] },
    admin_bn: { label: "Selling and admin", unit: "bn", need: "required", range: [0, 30] },
    other_opex_bn: { label: "Other operating costs (acquired research and the like)", unit: "bn", need: 0, range: [-50, 50] },
    other_income_bn: { label: "Other income (interest and other, net)", unit: "bn", need: 0, range: [-50, 50] },
    ...SHARED_DRIVERS,
    stock_pay_bn: { label: "Stock pay", unit: "bn", need: 0, range: [0, 10] },
    capex_bn: { label: "Capital spending", unit: "bn", need: 0, range: [0, 10] },
    equity_raised_bn: { label: "Shares sold", unit: "bn", need: 0, range: [0, 100] },
    debt_raised_bn: { label: "Debt raised (negative repays)", unit: "bn", need: 0, range: [-100, 100] },
    dividends_bn: { label: "Dividends paid", unit: "bn", need: 0, range: [0, 50] },
    buybacks_bn: { label: "Buybacks", unit: "bn", need: 0, range: [0, 100] },
  },
  reported(v, { prior }) {
    v.revenue_bn = scale(v.revenue, 1e-9)
    // Companies that report general and administrative rather than selling, general and admin.
    v.admin = v.admin ?? v.pipeline_general_admin
    if (v.gross_profit === undefined && has(v, "revenue", "cost_of_revenue")) v.gross_profit = v.revenue! - v.cost_of_revenue!
    if (has(v, "gross_profit") && v.revenue) v.gross_margin_pct = (v.gross_profit! / v.revenue) * 100
    v.r_and_d_bn = scale(v.r_and_d, 1e-9)
    v.admin_bn = scale(v.admin, 1e-9)
    otherIncomeOf(v)
    historyOfEarnings(v)
    v.stock_pay_bn = scale(v.stock_pay, 1e-9)
    v.capex_bn = scale(v.capex, 1e-9)
    v.dividends_bn = scale(v.dividends, 1e-9)
    v.buybacks_bn = scale(v.buybacks, 1e-9)
    if (v.cash !== undefined) v.cash_and_investments = v.cash + (v.pipeline_marketable_current ?? 0) + (v.pipeline_marketable_noncurrent ?? 0)
    v.s_cash_open = prior?.cash_and_investments
    // A company with no debt line holds no debt.
    v.s_debt_open = prior?.total_debt
    if (v.total_debt !== undefined && prior?.total_debt !== undefined) v.s_debt_raised = v.total_debt - prior.total_debt
    v.debt_raised_bn = scale(v.s_debt_raised, 1e-9)
    v.s_debt_close = v.total_debt
    if (v.free_cash_flow !== undefined) v.burn = Math.max(0, -v.free_cash_flow)
    if (v.burn && v.cash_and_investments !== undefined) v.runway = Math.max(0, v.cash_and_investments) / v.burn
  },
  forecast(v, { at, yearAgo, prior }) {
    v.revenue = scale(at("revenue_bn"), 1e9)
    if (v.revenue !== undefined && yearAgo?.revenue) v.growth = v.revenue / yearAgo.revenue - 1
    const margin = at("gross_margin_pct")
    if (v.revenue !== undefined && margin !== undefined) v.gross_profit = (v.revenue * margin) / 100
    if (v.revenue !== undefined && v.gross_profit !== undefined) v.cost_of_revenue = v.revenue - v.gross_profit
    v.r_and_d = scale(at("r_and_d_bn"), 1e9)
    v.admin = scale(at("admin_bn"), 1e9)
    const charges = scale(at("other_opex_bn"), 1e9)
    v.other_opex = charges
    if (v.gross_profit !== undefined && v.r_and_d !== undefined && v.admin !== undefined && charges !== undefined) v.operating_income = v.gross_profit - v.r_and_d - v.admin - charges
    const other = at("other_income_bn")
    if (v.operating_income !== undefined && other !== undefined) v.pretax_income = v.operating_income + other * 1e9
    earnings(v, at)
    v.stock_pay = scale(at("stock_pay_bn"), 1e9)
    v.capex = scale(at("capex_bn"), 1e9)
    // Cash flow is earnings with the non-cash pay added back, less capital spending; working capital is not forecast.
    if (v.net_income !== undefined && v.stock_pay !== undefined) v.operating_cash_flow = v.net_income + v.stock_pay
    if (v.operating_cash_flow !== undefined && v.capex !== undefined) v.free_cash_flow = v.operating_cash_flow - v.capex
    v.s_cash_open = prior?.cash_and_investments
    v.s_equity_raised = scale(at("equity_raised_bn"), 1e9)
    v.s_debt_raised = scale(at("debt_raised_bn"), 1e9)
    v.s_debt_open = prior?.total_debt
    v.total_debt = (prior?.total_debt ?? 0) + (v.s_debt_raised ?? 0)
    v.s_debt_close = v.total_debt
    v.dividends = scale(at("dividends_bn"), 1e9)
    v.buybacks = scale(at("buybacks_bn"), 1e9)
    if (prior?.cash_and_investments !== undefined && v.free_cash_flow !== undefined && v.s_equity_raised !== undefined && v.s_debt_raised !== undefined)
      v.cash_and_investments = prior.cash_and_investments + v.free_cash_flow + v.s_equity_raised + v.s_debt_raised - (v.dividends ?? 0) - (v.buybacks ?? 0)
    if (v.free_cash_flow !== undefined) v.burn = Math.max(0, -v.free_cash_flow)
    // Runway is absent while the company is not burning cash, and zero once the cash is gone.
    if (v.burn && v.cash_and_investments !== undefined) v.runway = Math.max(0, v.cash_and_investments) / v.burn
  },
  summary: [
    { key: "revenue", label: "Revenue", unit: "bn" },
    { key: "r_and_d", label: "R&D expense", unit: "bn" },
    { key: "admin", label: "Selling and admin", unit: "bn" },
    { key: "operating_income", label: "Operating income", unit: "bn" },
    { key: "eps", label: "EPS, GAAP", unit: "eps" },
    { key: "eps_adjusted", label: "EPS, adjusted", unit: "eps" },
    { key: "cash_and_investments", label: "Cash and investments", unit: "bn" },
    { key: "burn", label: "Quarterly cash burn", unit: "bn" },
    { key: "runway", label: "Runway (quarters)", unit: "num" },
  ],
  schedules: [
    { section: "CASH", key: "s_cash_open", label: "Opening", unit: "bn" },
    { section: "CASH", key: "operating_cash_flow", label: "Operating cash flow", unit: "bn" },
    { section: "CASH", key: "capex", label: "Capital spending", unit: "bn" },
    { section: "CASH", key: "s_equity_raised", label: "Shares sold", unit: "bn" },
    { section: "CASH", key: "s_debt_raised", label: "Debt raised", unit: "bn" },
    { section: "CASH", key: "dividends", label: "Dividends", unit: "bn" },
    { section: "CASH", key: "buybacks", label: "Buybacks", unit: "bn" },
    { section: "CASH", key: "cash_and_investments", label: "Closing", unit: "bn" },
    { section: "DEBT", key: "s_debt_open", label: "Opening", unit: "bn" },
    { section: "DEBT", key: "s_debt_raised", label: "Raised or repaid", unit: "bn" },
    { section: "DEBT", key: "s_debt_close", label: "Closing", unit: "bn" },
  ],
  rests: {
    revenue: ["revenue_bn"],
    growth: ["revenue_bn"],
    gross_profit: ["revenue_bn", "gross_margin_pct"],
    cost_of_revenue: ["revenue_bn", "gross_margin_pct"],
    r_and_d: ["r_and_d_bn"],
    admin: ["admin_bn"],
    operating_income: ["r_and_d_bn", "admin_bn", "other_opex_bn", "revenue_bn", "gross_margin_pct"],
    margin: ["r_and_d_bn", "admin_bn", "other_opex_bn", "revenue_bn", "gross_margin_pct"],
    pretax_income: ["other_income_bn", "r_and_d_bn", "admin_bn", "other_opex_bn", "revenue_bn", "gross_margin_pct"],
    tax: ["tax_rate_pct"],
    net_income: ["tax_rate_pct", "other_income_bn", "r_and_d_bn", "admin_bn", "other_opex_bn", "revenue_bn", "gross_margin_pct"],
    eps: ["diluted_shares_bn", "tax_rate_pct", "other_income_bn", "r_and_d_bn", "admin_bn", "other_opex_bn", "revenue_bn", "gross_margin_pct"],
    eps_adjusted: ["eps_adjustment"],
    operating_cash_flow: ["stock_pay_bn", "r_and_d_bn", "admin_bn", "revenue_bn", "gross_margin_pct"],
    capex: ["capex_bn"],
    stock_pay: ["stock_pay_bn"],
    free_cash_flow: ["capex_bn", "stock_pay_bn", "r_and_d_bn", "admin_bn", "revenue_bn", "gross_margin_pct"],
    burn: ["capex_bn", "stock_pay_bn", "r_and_d_bn", "admin_bn", "revenue_bn", "gross_margin_pct"],
    runway: ["r_and_d_bn", "admin_bn", "revenue_bn", "gross_margin_pct", "capex_bn", "equity_raised_bn", "debt_raised_bn"],
    cash_and_investments: ["equity_raised_bn", "debt_raised_bn", "dividends_bn", "buybacks_bn", "r_and_d_bn", "admin_bn", "revenue_bn", "gross_margin_pct", "capex_bn", "stock_pay_bn"],
    dividends: ["dividends_bn"],
    buybacks: ["buybacks_bn"],
    s_equity_raised: ["equity_raised_bn"],
    s_debt_raised: ["debt_raised_bn"],
    total_debt: ["debt_raised_bn"],
    s_debt_close: ["debt_raised_bn"],
    shares: ["diluted_shares_bn"],
  },
  formula(row, { v, prior, yearAgo }) {
    const shared = sharedFormula(row, v)
    if (shared !== undefined) return shared
    switch (row) {
      case "growth":
        return v.revenue !== undefined && yearAgo?.revenue ? `revenue ${money(v.revenue)} ÷ revenue a year earlier ${money(yearAgo.revenue)} − 1` : undefined
      case "gross_profit":
        return v.revenue !== undefined && v.gross_margin_pct !== undefined ? `revenue ${money(v.revenue)} × gross margin ${pct(v.gross_margin_pct)}` : undefined
      case "cost_of_revenue":
        return v.revenue !== undefined && v.gross_profit !== undefined ? `revenue ${money(v.revenue)} − gross profit ${money(v.gross_profit)}` : undefined
      case "operating_income":
        return v.gross_profit !== undefined && v.r_and_d !== undefined && v.admin !== undefined
          ? `gross profit ${money(v.gross_profit)} − research and development ${money(v.r_and_d)} − selling and admin ${money(v.admin)}${v.other_opex ? ` − other operating costs ${money(v.other_opex)}` : ""}`
          : undefined
      case "pretax_income":
        if (v.operating_income === undefined || v.other_income_bn === undefined) return undefined
        return `operating income ${money(v.operating_income)} + other income ${amount("bn", v.other_income_bn)}`
      case "operating_cash_flow":
        return v.net_income !== undefined && v.stock_pay !== undefined ? `net income ${money(v.net_income)} + stock pay ${money(v.stock_pay)}` : undefined
      case "burn":
        return v.free_cash_flow !== undefined ? `free cash flow ${money(v.free_cash_flow)}, counted as a burn only when negative` : undefined
      case "runway":
        return v.cash_and_investments !== undefined && v.burn ? `cash and investments ${money(v.cash_and_investments)} ÷ quarterly burn ${money(v.burn)}` : undefined
      case "cash_and_investments":
        return prior?.cash_and_investments !== undefined && v.free_cash_flow !== undefined && v.s_equity_raised !== undefined && v.s_debt_raised !== undefined
          ? `opening ${money(prior.cash_and_investments)} + free cash flow ${money(v.free_cash_flow)} + shares sold ${money(v.s_equity_raised)} + debt raised ${money(v.s_debt_raised)} − dividends ${money(v.dividends ?? 0)} − buybacks ${money(v.buybacks ?? 0)}`
          : undefined
      case "total_debt":
      case "s_debt_close":
        return prior?.total_debt !== undefined && v.s_debt_raised !== undefined ? `opening ${money(prior.total_debt)} + debt raised ${money(v.s_debt_raised)}` : undefined
      case "s_cash_open":
      case "s_debt_open":
        return "the closing of the quarter before"
      default:
        return undefined
    }
  },
  year: {
    sum: [...YEAR_SUM, "gross_profit", "s_equity_raised", "s_debt_raised"],
    opening: ["s_cash_open", "s_debt_open"],
    closing: [...YEAR_CLOSE, "cash_and_investments"],
    ratios: yearRatios,
  },
  checks: [["gross_margin_pct", "gross margin", 15]],
  warnings({ quarters, reported }) {
    // A payout left out counts as none: say so where the company has been paying.
    const paid = reported.findLast((q) => q.dividends)?.dividends
    const unset = paid ? quarters.filter((q) => q.assumed && !("dividends_bn" in q.assumed)) : []
    const left = unset.length ? [`No dividends are assumed for ${unset.map((q) => q.label).join(", ")}, though ${money(paid)} billion was last paid in a quarter.`] : []
    return [...left, ...quarters.flatMap(({ label, v }) => [
      ...(v.cash_and_investments !== undefined && v.cash_and_investments < 0 ? [`${label} cash and investments would be −${money(-v.cash_and_investments)} billion: add funding.`] : []),
      ...(v.runway !== undefined && v.runway < 6 ? [`${label} runway would be ${v.runway.toFixed(1)} quarters: the company would need funding within six quarters.`] : []),
    ])]
  },
  valuation: [
    {
      key: "pipeline",
      label: "Pipeline plus net cash",
      multiple: { driver: "pipeline_value_bn", label: "Risk-adjusted pipeline value, billions", range: [0, 2000], unit: "bn" },
      apply({ ahead, latest }) {
        const shares = ahead[0]?.shares
        if (latest.cash_and_investments === undefined || !shares) return undefined
        const netCash = latest.cash_and_investments - (latest.total_debt ?? 0)
        return {
          basis: `risk-adjusted pipeline value, with ${money(netCash)} billion net cash`,
          amountLabel: "pipeline value",
          // The multiple is the value itself, in billions, so the amount is one.
          amount: 1,
          rowLabel: "how much of that pipeline value holds",
          amountText: (e) => `${Math.round(e * 100)}% of it`,
          perShare: (multiple, e) => (multiple * 1e9 * e + netCash) / shares,
        }
      },
    },
    peMethod,
  ],
  lastQuarter: ["revenue", "operating_income", "eps", "cash_and_investments", "runway"],
  focus: "cash_and_investments",
}
