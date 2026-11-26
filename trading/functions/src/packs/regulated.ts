import type { PackDefinition } from "./types"
import { earnings, eps, has, money, peMethod, pct, scale, SHARED_DRIVERS, sharedFormula, YEAR_CLOSE, YEAR_SUM, yearRatios } from "./shared"

/**
 * The regulated utility pack: a rate base that grows with capital spending and shrinks with depreciation, and
 * earnings that are the allowed return on the equity share of it. Taxes sit inside the allowed return, so net income
 * is set directly and the tax rate is not used.
 */
export const regulated: PackDefinition = {
  id: "regulated",
  label: "Regulated utility model",
  about: "Rate base grows with capital spending and shrinks with depreciation; the allowed return on equity sets earnings each quarter.",
  sic: [
    [4911, 4911],
    [4922, 4924],
    [4931, 4932],
    [4941, 4941],
  ],
  tickers: [],
  lines: {
    // Utilities report their own plant line; a company that does not falls back to the general one (NextEra does).
    regulated_net_property: ["Net utility property", "balance", ["PublicUtilitiesPropertyPlantAndEquipmentNet", "PropertyPlantAndEquipmentNet"]],
    // Declared is the usual tag; some companies only report what they paid.
    regulated_dividend_per_share: ["Dividend a share", "perShare", ["CommonStockDividendsPerShareDeclared", "CommonStockDividendsPerShareCashPaid"]],
  },
  drivers: {
    capex_bn: { label: "Capital spending", unit: "bn", need: "required", range: (latest) => (latest.revenue === undefined ? [0, 1000] : [0, (latest.revenue / 1e9) * 5]) },
    da_bn: { label: "Depreciation and amortization", unit: "bn", need: "required", range: (latest) => (latest.revenue === undefined ? [0, 1000] : [0, latest.revenue / 1e9]) },
    allowed_roe_pct: { label: "Allowed return on equity", unit: "pct", need: "required", range: [0, 20] },
    equity_share_pct: { label: "Equity share of the rate base", unit: "pct", need: "required", range: [0, 100] },
    season_pct: { label: "Share of the year's earnings in this quarter", unit: "pct", need: 25, range: [0, 60] },
    parent_cost_bn: {
      label: "Parent and other costs, net",
      unit: "bn",
      need: 0,
      range: (latest) => (latest.revenue === undefined ? [-1000, 1000] : [-(latest.revenue / 1e9), latest.revenue / 1e9]),
    },
    revenue_growth_pct: { label: "Revenue growth", unit: "pct", need: "optional", range: [-90, 500] },
    debt_raised_bn: { label: "Debt raised (negative repays)", unit: "bn", need: 0, range: (latest) => (latest.revenue === undefined ? [-1000, 1000] : [-(latest.revenue / 1e9) * 10, (latest.revenue / 1e9) * 10]) },
    equity_raised_bn: { label: "Shares sold", unit: "bn", need: 0, range: (latest) => (latest.revenue === undefined ? [-1000, 1000] : [-(latest.revenue / 1e9) * 10, (latest.revenue / 1e9) * 10]) },
    dividend_per_share: { label: "Dividend a share", unit: "eps", need: "optional", range: [0, 20] },
    ...SHARED_DRIVERS,
    // Taxes sit inside the allowed return: the rate is kept at zero and not read.
    tax_rate_pct: { label: "Tax rate", unit: "pct", need: 0, range: [0, 60] },
  },
  reported(v, { yearAgo, prior, perYear }) {
    v.revenue_growth_pct = scale(v.growth, 100)
    v.capex_bn = scale(v.capex, 1e-9)
    v.da_bn = scale(v.depreciation, 1e-9)
    v.dividend_per_share = v.regulated_dividend_per_share
    v.diluted_shares_bn = scale(v.shares, 1e-9)
    if (has(v, "regulated_net_property") && yearAgo?.regulated_net_property) v.rate_base_growth = v.regulated_net_property! / yearAgo.regulated_net_property - 1
    if (has(v, "total_debt", "equity")) v.equity_share_pct = (v.equity! / (v.equity! + v.total_debt!)) * 100
    // Implied return on equity: net income over the equity share of the rate base, a year's worth in both views.
    if (has(v, "net_income", "regulated_net_property", "equity_share_pct")) v.return_on_equity = (v.net_income! * perYear) / (v.regulated_net_property! * (v.equity_share_pct! / 100))
    if (v.total_debt !== undefined && prior?.total_debt !== undefined) v.s_debt_raised = v.total_debt - prior.total_debt
    v.debt_raised_bn = scale(v.s_debt_raised, 1e-9)
    v.s_debt_open = prior?.total_debt
    v.s_debt_close = v.total_debt
    v.s_rate_base_open = prior?.regulated_net_property
    v.s_equity_open = prior?.equity
  },
  forecast(v, { at, yearAgo, prior }) {
    const capex = at("capex_bn")
    if (capex !== undefined) v.capex = capex * 1e9
    const depreciation = at("da_bn")
    if (depreciation !== undefined) v.depreciation = depreciation * 1e9
    if (prior?.regulated_net_property !== undefined && v.capex !== undefined && v.depreciation !== undefined) v.regulated_net_property = prior.regulated_net_property + v.capex - v.depreciation
    if (yearAgo?.regulated_net_property !== undefined && v.regulated_net_property !== undefined) v.rate_base_growth = v.regulated_net_property / yearAgo.regulated_net_property - 1
    v.s_rate_base_open = prior?.regulated_net_property

    // Earnings are the allowed return on the equity share of the average rate base, for this quarter's share of the year.
    const equityShare = at("equity_share_pct")
    const roe = at("allowed_roe_pct")
    const season = at("season_pct")
    v.season_pct = season
    const parent = at("parent_cost_bn")
    v.parent_cost_bn = parent
    v.s_parent_cost = parent === undefined ? undefined : parent * 1e9
    if (prior?.regulated_net_property !== undefined && v.regulated_net_property !== undefined && equityShare !== undefined && roe !== undefined && season !== undefined)
      v.regulated_earnings = ((prior.regulated_net_property + v.regulated_net_property) / 2) * (equityShare / 100) * (roe / 100) * (season / 100)
    if (v.regulated_earnings !== undefined && v.s_parent_cost !== undefined) v.net_income = v.regulated_earnings - v.s_parent_cost
    earnings(v, at)
    if (v.net_income !== undefined && v.regulated_net_property !== undefined && equityShare !== undefined) v.return_on_equity = (v.net_income * 4) / (v.regulated_net_property * (equityShare / 100))

    const dividend = at("dividend_per_share")
    v.regulated_dividend_per_share = dividend
    v.s_dividends = dividend !== undefined && v.shares !== undefined ? dividend * v.shares : undefined

    const raised = at("debt_raised_bn")
    v.debt_raised_bn = raised
    v.s_debt_open = prior?.total_debt
    v.s_debt_raised = (raised ?? 0) * 1e9
    if (prior?.total_debt !== undefined) {
      v.total_debt = prior.total_debt + v.s_debt_raised
      v.debt = v.total_debt
    }
    v.s_debt_close = v.total_debt

    const issued = at("equity_raised_bn")
    v.equity_raised_bn = issued
    v.s_equity_raised = (issued ?? 0) * 1e9
    v.s_equity_open = prior?.equity
    if (prior?.equity !== undefined && v.net_income !== undefined && v.s_dividends !== undefined) v.equity = prior.equity + v.net_income + v.s_equity_raised - v.s_dividends
  },
  summary: [
    { key: "regulated_net_property", label: "Rate base (net plant)", unit: "bn" },
    { key: "rate_base_growth", label: "Rate base growth", unit: "pct", indent: true },
    { key: "revenue", label: "Revenue", unit: "bn" },
    { key: "equity_share_pct", label: "Equity share", unit: "pct" },
    { key: "return_on_equity", label: "Return on equity", unit: "pct" },
    { key: "net_income", label: "Net income", unit: "bn" },
    { key: "eps", label: "EPS, GAAP", unit: "eps" },
    { key: "eps_adjusted", label: "EPS, adjusted", unit: "eps" },
    { key: "capex", label: "Capital spending", unit: "bn" },
    { key: "regulated_dividend_per_share", label: "Dividend a share", unit: "eps" },
    { key: "total_debt", label: "Debt", unit: "bn" },
  ],
  schedules: [
    { section: "RATE BASE", key: "s_rate_base_open", label: "Opening", unit: "bn" },
    { section: "RATE BASE", key: "capex", label: "Capital spending", unit: "bn" },
    { section: "RATE BASE", key: "depreciation", label: "Depreciation and amortization", unit: "bn" },
    { section: "RATE BASE", key: "regulated_net_property", label: "Closing", unit: "bn" },
    { section: "EARNINGS", key: "regulated_earnings", label: "Allowed earnings on equity", unit: "bn" },
    { section: "EARNINGS", key: "s_parent_cost", label: "Parent and other costs", unit: "bn" },
    { section: "EARNINGS", key: "net_income", label: "Net income", unit: "bn" },
    { section: "DEBT", key: "s_debt_open", label: "Opening", unit: "bn" },
    { section: "DEBT", key: "s_debt_raised", label: "Raised or repaid", unit: "bn" },
    { section: "DEBT", key: "s_debt_close", label: "Closing", unit: "bn" },
    { section: "EQUITY", key: "s_equity_open", label: "Opening", unit: "bn" },
    { section: "EQUITY", key: "net_income", label: "Net income", unit: "bn" },
    { section: "EQUITY", key: "s_equity_raised", label: "Shares sold", unit: "bn" },
    { section: "EQUITY", key: "s_dividends", label: "Dividends", unit: "bn" },
    { section: "EQUITY", key: "equity", label: "Closing", unit: "bn" },
  ],
  rests: {
    regulated_net_property: ["capex_bn", "da_bn"],
    rate_base_growth: ["capex_bn", "da_bn"],
    revenue: ["revenue_growth_pct"],
    growth: ["revenue_growth_pct"],
    capex: ["capex_bn"],
    depreciation: ["da_bn"],
    regulated_earnings: ["allowed_roe_pct", "equity_share_pct", "season_pct", "capex_bn", "da_bn"],
    s_parent_cost: ["parent_cost_bn"],
    net_income: ["allowed_roe_pct", "equity_share_pct", "season_pct", "parent_cost_bn", "capex_bn", "da_bn"],
    eps: ["diluted_shares_bn", "allowed_roe_pct", "equity_share_pct", "season_pct", "parent_cost_bn", "capex_bn", "da_bn"],
    eps_adjusted: ["eps_adjustment"],
    return_on_equity: ["equity_share_pct", "allowed_roe_pct", "season_pct", "parent_cost_bn", "capex_bn", "da_bn"],
    regulated_dividend_per_share: ["dividend_per_share"],
    s_dividends: ["dividend_per_share", "diluted_shares_bn"],
    total_debt: ["debt_raised_bn"],
    debt: ["debt_raised_bn"],
    s_debt_raised: ["debt_raised_bn"],
    s_debt_close: ["debt_raised_bn"],
    s_equity_raised: ["equity_raised_bn"],
    equity: ["dividend_per_share", "equity_raised_bn", "diluted_shares_bn", "allowed_roe_pct", "equity_share_pct", "season_pct", "parent_cost_bn"],
    shares: ["diluted_shares_bn"],
  },
  formula(row, { v, prior, yearAgo }) {
    const shared = sharedFormula(row, v)
    if (shared !== undefined) return shared
    switch (row) {
      case "regulated_net_property":
        return prior?.regulated_net_property !== undefined && v.capex !== undefined && v.depreciation !== undefined
          ? `opening ${money(prior.regulated_net_property)} + capital spending ${money(v.capex)} − depreciation ${money(v.depreciation)}`
          : undefined
      case "rate_base_growth":
        return yearAgo?.regulated_net_property !== undefined && v.regulated_net_property !== undefined
          ? `rate base ${money(v.regulated_net_property)} ÷ a year earlier ${money(yearAgo.regulated_net_property)} − 1`
          : undefined
      case "regulated_earnings":
        return prior?.regulated_net_property !== undefined && v.regulated_net_property !== undefined && v.equity_share_pct !== undefined && v.allowed_roe_pct !== undefined && v.season_pct !== undefined
          ? `average rate base ${money((prior.regulated_net_property + v.regulated_net_property) / 2)} × equity share ${pct(v.equity_share_pct)} × allowed return ${pct(v.allowed_roe_pct)} × season ${pct(v.season_pct)}`
          : undefined
      case "net_income":
        return v.regulated_earnings !== undefined && v.s_parent_cost !== undefined
          ? `regulated earnings ${money(v.regulated_earnings)} − parent and other costs ${money(v.s_parent_cost)}`
          : undefined
      case "return_on_equity":
        return v.net_income !== undefined && v.regulated_net_property !== undefined && v.equity_share_pct !== undefined
          ? `net income ${money(v.net_income)} × 4 ÷ (rate base ${money(v.regulated_net_property)} × equity share ${pct(v.equity_share_pct)})`
          : undefined
      case "total_debt":
      case "debt":
      case "s_debt_close":
        return prior?.total_debt !== undefined && v.s_debt_raised !== undefined ? `opening ${money(prior.total_debt)} + debt raised ${money(v.s_debt_raised)}` : undefined
      case "s_dividends":
        return v.regulated_dividend_per_share !== undefined && v.shares !== undefined
          ? `dividend a share ${eps(v.regulated_dividend_per_share)} × diluted shares ${money(v.shares)}`
          : undefined
      case "equity":
        return prior?.equity !== undefined && v.net_income !== undefined && v.s_equity_raised !== undefined && v.s_dividends !== undefined
          ? `opening ${money(prior.equity)} + net income ${money(v.net_income)} + shares sold ${money(v.s_equity_raised)} − dividends ${money(v.s_dividends)}`
          : undefined
      case "s_rate_base_open":
      case "s_debt_open":
      case "s_equity_open":
        return "the closing of the quarter before"
      default:
        return undefined
    }
  },
  year: {
    sum: [...YEAR_SUM, "regulated_earnings", "s_parent_cost", "s_debt_raised", "s_equity_raised", "s_dividends", "regulated_dividend_per_share"],
    opening: ["s_rate_base_open", "s_debt_open", "s_equity_open"],
    closing: [...YEAR_CLOSE, "regulated_net_property", "equity_share_pct"],
    ratios(v, yearAgo) {
      yearRatios(v, yearAgo)
      if (v.regulated_net_property !== undefined && yearAgo?.regulated_net_property) v.rate_base_growth = v.regulated_net_property / yearAgo.regulated_net_property - 1
      if (v.net_income !== undefined && v.regulated_net_property !== undefined && v.equity_share_pct !== undefined) v.return_on_equity = v.net_income / (v.regulated_net_property * (v.equity_share_pct / 100))
    },
  },
  checks: [
    ["revenue_growth_pct", "revenue growth", 30],
    ["equity_share_pct", "equity share", 10],
  ],
  valuation: [
    peMethod,
    {
      key: "prb",
      label: "EV / rate base",
      multiple: { driver: "prb_multiple", label: "EV/rate base multiple", range: [0.3, 5] },
      // The rate base and net debt at the last reported quarter, over the first forecast quarter's shares.
      apply({ ahead, latest }) {
        const base = latest.regulated_net_property
        const netDebt = latest.net_debt
        const shares = ahead[0]?.shares
        if (base === undefined || netDebt === undefined || !shares) return undefined
        return {
          basis: `rate base ${money(base)} billion at the last reported quarter, net debt ${money(netDebt)} billion`,
          amountLabel: "rate base",
          amount: base,
          amountText: (e) => `${money(e)} billion`,
          perShare: (multiple, e) => (e * multiple - netDebt) / shares,
        }
      },
    },
  ],
  lastQuarter: ["regulated_net_property", "return_on_equity", "net_income", "eps", "capex"],
  focus: "regulated_net_property",
}
