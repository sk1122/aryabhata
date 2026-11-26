import type { PackDefinition, Values } from "./types"
import { amount, cashFlow, cashHistory, earnings, evEbitda, has, historyOfEarnings, money, otherIncomeOf, peMethod, pct, scale, SHARED_DRIVERS, sharedFormula, SUMMARY, YEAR_CLOSE, YEAR_SUM, yearRatios } from "./shared"

/**
 * The capacity and backlog pack: companies that spend ahead of revenue. Depreciation, interest, property, cash,
 * debt and backlog each roll forward quarter by quarter from the quarter before.
 */
export const capacity: PackDefinition = {
  id: "capacity",
  label: "Capacity and backlog model",
  about: "Companies that spend ahead of revenue: depreciation, interest, property, cash, debt and backlog roll forward each quarter.",
  sic: [
    [3510, 3569],
    [3720, 3769],
    [3812, 3812],
  ],
  tickers: ["ORCL", "CRWV"],
  segments: true,
  lines: {},
  drivers: {
    revenue_growth_pct: { label: "Revenue growth", unit: "pct", need: "required", range: [-90, 500] },
    margin_before_depreciation_pct: { label: "Margin before depreciation", unit: "pct", need: "required", range: [-200, 95] },
    depreciation_rate_pct: { label: "Depreciation, % of property a quarter", unit: "pct", need: "required", range: [0, 30] },
    interest_rate_pct: { label: "Interest rate on debt, a year", unit: "pct", need: "required", range: [0, 25] },
    other_income_bn: {
      label: "Other income (general: interest and other, net)",
      unit: "bn",
      need: 0,
      range: (latest) => (latest.revenue === undefined ? [-1000, 1000] : [-(latest.revenue / 1e9), latest.revenue / 1e9]),
    },
    ...SHARED_DRIVERS,
    cash_flow_margin_pct: { label: "Operating cash flow / revenue", unit: "pct", need: "required", range: [-200, 300] },
    capex_bn: { label: "Capital spending", unit: "bn", need: "required", range: (latest) => (latest.revenue === undefined ? [0, 1000] : [0, (latest.revenue / 1e9) * 5]) },
    bookings_bn: { label: "New backlog signed", unit: "bn", need: "optional", range: (latest) => (latest.revenue === undefined ? [0, 100_000] : [0, (latest.revenue / 1e9) * 100]) },
    from_backlog_pct: { label: "Share of revenue from backlog", unit: "pct", need: 100, range: [0, 100] },
    dividends_bn: { label: "Dividends paid", unit: "bn", need: 0, range: (latest) => (latest.revenue === undefined ? [0, 1000] : [0, latest.revenue / 1e9]) },
    debt_raised_bn: { label: "Debt raised (negative repays)", unit: "bn", need: 0, range: (latest) => (latest.revenue === undefined ? [-1000, 1000] : [-(latest.revenue / 1e9) * 10, (latest.revenue / 1e9) * 10]) },
    equity_raised_bn: { label: "Shares sold", unit: "bn", need: 0, range: (latest) => (latest.revenue === undefined ? [-1000, 1000] : [-(latest.revenue / 1e9) * 10, (latest.revenue / 1e9) * 10]) },
  },
  reported(v, { prior, perYear }) {
    v.revenue_growth_pct = scale(v.growth, 100)
    if (has(v, "operating_income", "depreciation", "revenue") && v.revenue) v.margin_before_depreciation_pct = ((v.operating_income! + v.depreciation!) / v.revenue) * 100
    // Depreciation is a share of property a quarter; interest is a rate a year.
    if (has(v, "depreciation") && prior?.property) v.depreciation_rate_pct = ((v.depreciation! * (perYear / 4)) / prior.property) * 100
    if (has(v, "interest") && prior?.total_debt) v.interest_rate_pct = ((v.interest! * perYear) / prior.total_debt) * 100
    // Interest is forecast on its own here, so it is not part of "other".
    otherIncomeOf(v)
    if (v.other_income_bn !== undefined && v.interest !== undefined) v.other_income_bn += v.interest / 1e9
    historyOfEarnings(v)
    cashHistory(v)
    v.dividends_bn = scale(v.dividends, 1e-9)
    if (v.total_debt !== undefined && prior?.total_debt !== undefined) v.s_debt_raised = v.total_debt - prior.total_debt
    v.debt_raised_bn = scale(v.s_debt_raised, 1e-9)
    // Openings are the quarter before's closing; closings are what the filing says.
    v.s_backlog_open = prior?.backlog
    v.s_property_open = prior?.property
    v.s_cash_open = prior?.cash
    v.s_debt_open = prior?.total_debt
    v.s_debt_close = v.total_debt
    v.s_dividends = v.dividends
  },
  forecast(v, { at, prior }) {
    const rate = at("depreciation_rate_pct")
    if (rate !== undefined && prior?.property !== undefined) v.depreciation = (prior.property * rate) / 100
    const interestRate = at("interest_rate_pct")
    if (interestRate !== undefined && prior?.total_debt !== undefined) v.interest = (prior.total_debt * interestRate) / 100 / 4
    const beforeDepreciation = at("margin_before_depreciation_pct")
    if (v.revenue !== undefined && beforeDepreciation !== undefined && v.depreciation !== undefined) v.operating_income = (v.revenue * beforeDepreciation) / 100 - v.depreciation
    const other = at("other_income_bn")
    if (v.operating_income !== undefined && v.interest !== undefined && other !== undefined) v.pretax_income = v.operating_income - v.interest + other * 1e9
    earnings(v, at)
    cashFlow(v, at)
    rollForward(v, prior, at)
  },
  summary: SUMMARY,
  schedules: [
    { section: "BACKLOG", key: "s_backlog_open", label: "Opening", unit: "bn" },
    { section: "BACKLOG", key: "s_bookings", label: "New signed", unit: "bn" },
    { section: "BACKLOG", key: "s_delivered", label: "Delivered", unit: "bn" },
    { section: "BACKLOG", key: "backlog", label: "Closing", unit: "bn" },
    { section: "PROPERTY", key: "s_property_open", label: "Opening", unit: "bn" },
    { section: "PROPERTY", key: "capex", label: "Capital spending", unit: "bn" },
    { section: "PROPERTY", key: "depreciation", label: "Depreciation", unit: "bn" },
    { section: "PROPERTY", key: "property", label: "Closing", unit: "bn" },
    { section: "CASH", key: "s_cash_open", label: "Opening", unit: "bn" },
    { section: "CASH", key: "operating_cash_flow", label: "Operating cash flow", unit: "bn" },
    { section: "CASH", key: "capex", label: "Capital spending", unit: "bn" },
    { section: "CASH", key: "s_dividends", label: "Dividends", unit: "bn" },
    { section: "CASH", key: "s_debt_raised", label: "Debt raised", unit: "bn" },
    { section: "CASH", key: "s_equity_raised", label: "Shares sold", unit: "bn" },
    { section: "CASH", key: "cash", label: "Closing", unit: "bn" },
    { section: "DEBT", key: "s_debt_open", label: "Opening", unit: "bn" },
    { section: "DEBT", key: "s_debt_raised", label: "Raised or repaid", unit: "bn" },
    { section: "DEBT", key: "s_debt_close", label: "Closing", unit: "bn" },
    { section: "DEBT", key: "interest", label: "Interest", unit: "bn" },
  ],
  rests: {
    revenue: ["revenue_growth_pct"],
    growth: ["revenue_growth_pct"],
    operating_income: ["margin_before_depreciation_pct", "depreciation_rate_pct"],
    margin: ["margin_before_depreciation_pct", "depreciation_rate_pct"],
    pretax_income: ["other_income_bn"],
    tax: ["tax_rate_pct"],
    net_income: ["tax_rate_pct"],
    eps: ["diluted_shares_bn", "tax_rate_pct"],
    eps_adjusted: ["eps_adjustment"],
    operating_cash_flow: ["cash_flow_margin_pct"],
    capex: ["capex_bn"],
    free_cash_flow: ["capex_bn", "cash_flow_margin_pct"],
    depreciation: ["depreciation_rate_pct"],
    interest: ["interest_rate_pct"],
    property: ["capex_bn", "depreciation_rate_pct"],
    cash: ["cash_flow_margin_pct", "capex_bn", "dividends_bn", "debt_raised_bn", "equity_raised_bn"],
    debt: ["debt_raised_bn"],
    s_debt_close: ["debt_raised_bn"],
    s_debt_raised: ["debt_raised_bn"],
    backlog: ["bookings_bn", "from_backlog_pct"],
    s_bookings: ["bookings_bn"],
    s_delivered: ["from_backlog_pct"],
    s_dividends: ["dividends_bn"],
    s_equity_raised: ["equity_raised_bn"],
    shares: ["diluted_shares_bn"],
  },
  formula(row, { v, prior }) {
    const shared = sharedFormula(row, v)
    if (shared !== undefined) return shared
    switch (row) {
      case "operating_income":
        return v.revenue !== undefined && v.margin_before_depreciation_pct !== undefined && v.depreciation !== undefined
          ? `revenue ${money(v.revenue)} × margin before depreciation ${pct(v.margin_before_depreciation_pct)} − depreciation ${money(v.depreciation)}`
          : undefined
      case "depreciation":
        return prior?.property !== undefined && v.depreciation_rate_pct !== undefined ? `property ${money(prior.property)} × depreciation rate ${pct(v.depreciation_rate_pct)}` : undefined
      case "interest":
        return prior?.total_debt !== undefined && v.interest_rate_pct !== undefined ? `debt ${money(prior.total_debt)} × interest rate ${pct(v.interest_rate_pct)} ÷ 4` : undefined
      case "pretax_income":
        if (v.operating_income === undefined || v.other_income_bn === undefined) return undefined
        return v.interest === undefined ? undefined : `operating income ${money(v.operating_income)} − interest ${money(v.interest)} + other income ${amount("bn", v.other_income_bn)}`
      case "property":
        return prior?.property !== undefined && v.capex !== undefined && v.depreciation !== undefined
          ? `opening ${money(prior.property)} + capital spending ${money(v.capex)} − depreciation ${money(v.depreciation)}`
          : undefined
      case "cash":
        return prior?.cash !== undefined && v.operating_cash_flow !== undefined && v.capex !== undefined && v.s_dividends !== undefined && v.s_debt_raised !== undefined && v.s_equity_raised !== undefined
          ? `opening ${money(prior.cash)} + operating cash flow ${money(v.operating_cash_flow)} − capital spending ${money(v.capex)} − dividends ${money(v.s_dividends)} + debt raised ${money(v.s_debt_raised)} + shares sold ${money(v.s_equity_raised)}`
          : undefined
      case "net_debt":
        return v.debt !== undefined && v.cash !== undefined ? `debt ${money(v.debt)} − cash ${money(v.cash)}` : undefined
      case "debt":
      case "s_debt_close":
        return prior?.total_debt !== undefined && v.s_debt_raised !== undefined ? `opening ${money(prior.total_debt)} + debt raised ${money(v.s_debt_raised)}` : undefined
      case "backlog":
        return prior?.backlog !== undefined && v.s_bookings !== undefined && v.s_delivered !== undefined
          ? `opening ${money(prior.backlog)} + new signed ${money(v.s_bookings)} − delivered ${money(v.s_delivered)}`
          : undefined
      case "s_delivered":
        return v.revenue !== undefined && v.from_backlog_pct !== undefined ? `revenue ${money(v.revenue)} × delivered from backlog ${pct(v.from_backlog_pct)}` : undefined
      case "s_backlog_open":
      case "s_property_open":
      case "s_cash_open":
      case "s_debt_open":
        return "the closing of the quarter before"
      default:
        return undefined
    }
  },
  year: {
    sum: [...YEAR_SUM, "s_bookings", "s_delivered", "s_dividends", "s_debt_raised", "s_equity_raised"],
    opening: ["s_backlog_open", "s_property_open", "s_cash_open", "s_debt_open"],
    closing: YEAR_CLOSE,
    ratios: yearRatios,
  },
  checks: [
    ["revenue_growth_pct", "revenue growth", 30],
    ["margin_before_depreciation_pct", "margin before depreciation", 15],
  ],
  warnings({ quarters, reported }) {
    const short = quarters.flatMap(({ label, v }) => [
      ...(v.cash !== undefined && v.cash < 0 ? [`${label} cash would be −${money(-v.cash)} billion: add funding.`] : []),
      ...(v.backlog !== undefined && v.backlog < 0 ? [`${label} backlog would be −${money(-v.backlog)} billion: check the new bookings and the share delivered.`] : []),
    ])
    // An assumption left out counts as zero: say so where the company has been paying.
    const paid = reported.findLast((v: Values) => v.dividends !== undefined)?.dividends
    const unset = paid ? quarters.filter((q) => q.assumed && !q.assumed.dividends_bn) : []
    return [...short, ...(unset.length ? [`No dividends are assumed for ${unset.map((q) => q.label).join(", ")}, though ${money(paid)} billion was last paid in a quarter.`] : [])]
  },
  valuation: [peMethod, evEbitda],
  lastQuarter: ["revenue", "margin", "eps", "free_cash_flow", "backlog"],
  focus: "free_cash_flow",
}

/** The balance sheet and backlog, each rolled forward from the quarter before. */
function rollForward(v: Values, prior: Values | undefined, at: (key: string) => number | undefined) {
  const dividends = (at("dividends_bn") ?? 0) * 1e9
  const raised = (at("debt_raised_bn") ?? 0) * 1e9
  const equity = (at("equity_raised_bn") ?? 0) * 1e9
  const bookings = at("bookings_bn")
  const fromBacklog = at("from_backlog_pct") ?? 100
  if (prior?.property !== undefined && v.capex !== undefined && v.depreciation !== undefined) v.property = prior.property + v.capex - v.depreciation
  v.s_property_open = prior?.property
  v.s_debt_open = prior?.total_debt
  v.s_debt_raised = raised
  if (prior?.total_debt !== undefined) {
    v.total_debt = prior.total_debt + raised
    v.debt = v.total_debt
  }
  v.s_debt_close = v.total_debt
  v.s_dividends = dividends
  v.s_equity_raised = equity
  v.s_cash_open = prior?.cash
  if (prior?.cash !== undefined && v.operating_cash_flow !== undefined && v.capex !== undefined) {
    v.cash = prior.cash + v.operating_cash_flow - v.capex - dividends + raised + equity
    if (v.debt !== undefined) v.net_debt = v.debt - v.cash
  }
  v.s_backlog_open = prior?.backlog
  if (v.revenue !== undefined) v.s_delivered = (v.revenue * fromBacklog) / 100
  if (bookings !== undefined) v.s_bookings = bookings * 1e9
  if (bookings !== undefined && prior?.backlog !== undefined && v.s_delivered !== undefined) v.backlog = prior.backlog + bookings * 1e9 - v.s_delivered
}
