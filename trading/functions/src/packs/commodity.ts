import type { Latest, PackDefinition, Values, ValuationMethod } from "./types"
import { amount, earnings, eps, evMethod, has, historyOfEarnings, money, peMethod, pct, scale, SHARED_DRIVERS, sharedFormula, total, YEAR_CLOSE, YEAR_SUM, yearRatios } from "./shared"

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

/** What sets EBITDA, most important first. */
const EBITDA = ["price_change_pct", "unit_cost_change_pct", "volume_growth_pct"]
/** What sets earnings, most important first: EBITDA, then the lines below it. */
const EARNINGS = [...EBITDA, "da_bn", "interest_expense_bn", "other_income_bn", "tax_rate_pct"]

/** Billions a quarter, from nothing up to `times` the latest revenue. Wide when the latest revenue is not known. */
const billionsUpTo = (times: number) => (latest: Latest): [number, number] => (latest.revenue === undefined ? [0, 1000] : [0, (latest.revenue / 1e9) * times])
/** Billions a quarter, either way, up to the latest revenue. */
const billionsEitherWay = (latest: Latest): [number, number] => (latest.revenue === undefined ? [-1000, 1000] : [-(latest.revenue / 1e9), latest.revenue / 1e9])

/**
 * The commodity pack: producers whose price and volume set revenue and whose unit costs set cash costs. Many report
 * no operating income, so history EBITDA is operating income plus depreciation, else pretax income plus interest plus
 * depreciation. Cash costs are what is left of revenue after EBITDA.
 */
export const commodity: PackDefinition = {
  id: "commodity",
  label: "Commodity model",
  about: "Producers whose price and volume set revenue and whose unit costs set cash costs; cash flow funds dividends, buybacks and debt.",
  sic: [
    [1000, 1499],
    [2800, 2833],
    [2860, 2899],
    [2911, 2911],
    [3312, 3350],
  ],
  tickers: [],
  lines: {},
  drivers: {
    volume_growth_pct: { label: "Volume growth", unit: "pct", need: "required", range: [-90, 500] },
    price_change_pct: { label: "Price change", unit: "pct", need: "required", range: [-90, 500] },
    unit_cost_change_pct: { label: "Unit cash cost change", unit: "pct", need: "required", range: [-90, 500] },
    da_bn: { label: "Depreciation and amortisation", unit: "bn", need: "required", range: billionsUpTo(5) },
    interest_expense_bn: { label: "Interest expense", unit: "bn", need: 0, range: billionsUpTo(1) },
    other_income_bn: { label: "Other income (net)", unit: "bn", need: 0, range: billionsEitherWay },
    cash_conversion_pct: { label: "Operating cash flow / EBITDA", unit: "pct", need: "required", range: [-100, 300] },
    capex_bn: { label: "Capital spending", unit: "bn", need: "required", range: billionsUpTo(5) },
    dividends_bn: { label: "Dividends paid", unit: "bn", need: 0, range: billionsUpTo(1) },
    buybacks_bn: { label: "Share buybacks", unit: "bn", need: 0, range: billionsUpTo(1) },
    debt_raised_bn: { label: "Debt raised (negative repays)", unit: "bn", need: 0, range: billionsEitherWay },
    ...SHARED_DRIVERS,
  },
  reported(v, { prior }) {
    v.ebitda = ebitdaOf(v)
    if (v.ebitda !== undefined && v.revenue !== undefined) v.cash_costs = v.revenue - v.ebitda
    if (v.ebitda !== undefined && v.revenue) v.ebitda_margin = v.ebitda / v.revenue
    if (has(v, "operating_cash_flow") && v.ebitda) v.cash_conversion_pct = (v.operating_cash_flow! / v.ebitda) * 100
    if (has(v, "pretax_income", "operating_income", "interest")) v.other_income_bn = (v.pretax_income! - v.operating_income! + v.interest!) / 1e9
    historyOfEarnings(v)
    v.da_bn = scale(v.depreciation, 1e-9)
    v.capex_bn = scale(v.capex, 1e-9)
    v.dividends_bn = scale(v.dividends, 1e-9)
    v.buybacks_bn = scale(v.buybacks, 1e-9)
    v.interest_expense_bn = scale(v.interest, 1e-9)
    // Openings are the quarter before's closings; closings are what the filing says.
    v.s_cash_open = prior?.cash
    v.s_debt_open = prior?.total_debt
    v.s_debt_close = v.total_debt
    if (v.total_debt !== undefined && prior?.total_debt !== undefined) v.s_debt_raised = v.total_debt - prior.total_debt
    v.debt_raised_bn = scale(v.s_debt_raised, 1e-9)
    v.s_dividends = v.dividends
    v.s_buybacks = v.buybacks
  },
  forecast(v, { at, yearAgo, prior }) {
    const volume = at("volume_growth_pct")
    const price = at("price_change_pct")
    const unitCost = at("unit_cost_change_pct")
    if (yearAgo?.revenue !== undefined && volume !== undefined && price !== undefined) {
      v.revenue = yearAgo.revenue * (1 + volume / 100) * (1 + price / 100)
      // The engine words the revenue formula from a growth rate, so give it the combined growth of volume and price.
      v.revenue_growth_pct = (v.revenue / yearAgo.revenue - 1) * 100
    }
    if (yearAgo?.cash_costs !== undefined && volume !== undefined && unitCost !== undefined) v.cash_costs = yearAgo.cash_costs * (1 + volume / 100) * (1 + unitCost / 100)
    if (v.revenue !== undefined && v.cash_costs !== undefined) v.ebitda = v.revenue - v.cash_costs
    if (v.ebitda !== undefined && v.revenue) v.ebitda_margin = v.ebitda / v.revenue
    const depreciation = at("da_bn")
    if (depreciation !== undefined) v.depreciation = depreciation * 1e9
    if (v.ebitda !== undefined && v.depreciation !== undefined) v.operating_income = v.ebitda - v.depreciation
    const interest = at("interest_expense_bn")
    if (interest !== undefined) v.interest = interest * 1e9
    const other = at("other_income_bn")
    if (v.operating_income !== undefined && v.interest !== undefined && other !== undefined) v.pretax_income = v.operating_income - v.interest + other * 1e9
    earnings(v, at)
    const conversion = at("cash_conversion_pct")
    if (v.ebitda !== undefined && conversion !== undefined) v.operating_cash_flow = (v.ebitda * conversion) / 100
    const capex = at("capex_bn")
    if (capex !== undefined) v.capex = capex * 1e9
    if (v.operating_cash_flow !== undefined && v.capex !== undefined) v.free_cash_flow = v.operating_cash_flow - v.capex
    rollForward(v, prior, at)
  },
  summary: [
    { key: "revenue", label: "Revenue", unit: "bn" },
    { key: "growth", label: "growth", unit: "pct", indent: true },
    { key: "volume_growth_pct", label: "Volume growth", unit: "pct" },
    { key: "price_change_pct", label: "Price change", unit: "pct" },
    { key: "ebitda", label: "EBITDA", unit: "bn" },
    { key: "ebitda_margin", label: "EBITDA margin", unit: "pct" },
    { key: "eps", label: "EPS, GAAP", unit: "eps" },
    { key: "eps_adjusted", label: "EPS, adjusted", unit: "eps" },
    { key: "capex", label: "Capital spending", unit: "bn" },
    { key: "free_cash_flow", label: "Free cash flow", unit: "bn" },
    { key: "net_debt", label: "Net debt", unit: "bn" },
  ],
  schedules: [
    { section: "CASH", key: "s_cash_open", label: "Opening", unit: "bn" },
    { section: "CASH", key: "operating_cash_flow", label: "Operating cash flow", unit: "bn" },
    { section: "CASH", key: "capex", label: "Capital spending", unit: "bn" },
    { section: "CASH", key: "s_dividends", label: "Dividends", unit: "bn" },
    { section: "CASH", key: "s_buybacks", label: "Buybacks", unit: "bn" },
    { section: "CASH", key: "s_debt_raised", label: "Debt raised", unit: "bn" },
    { section: "CASH", key: "cash", label: "Closing", unit: "bn" },
    { section: "DEBT", key: "s_debt_open", label: "Opening", unit: "bn" },
    { section: "DEBT", key: "s_debt_raised", label: "Raised or repaid", unit: "bn" },
    { section: "DEBT", key: "s_debt_close", label: "Closing", unit: "bn" },
  ],
  rests: {
    revenue: ["price_change_pct", "volume_growth_pct"],
    growth: ["price_change_pct", "volume_growth_pct"],
    cash_costs: ["unit_cost_change_pct", "volume_growth_pct"],
    ebitda: EBITDA,
    ebitda_margin: EBITDA,
    depreciation: ["da_bn"],
    operating_income: ["da_bn", ...EBITDA],
    interest: ["interest_expense_bn"],
    pretax_income: ["other_income_bn", "interest_expense_bn", "da_bn", ...EBITDA],
    tax: ["tax_rate_pct"],
    net_income: EARNINGS,
    eps: ["diluted_shares_bn", ...EARNINGS],
    eps_adjusted: ["eps_adjustment"],
    shares: ["diluted_shares_bn"],
    operating_cash_flow: ["cash_conversion_pct", ...EBITDA],
    capex: ["capex_bn"],
    free_cash_flow: ["capex_bn", "cash_conversion_pct", ...EBITDA],
    cash: ["cash_conversion_pct", "capex_bn", "dividends_bn", "buybacks_bn", "debt_raised_bn", ...EBITDA],
    dividends: ["dividends_bn"],
    s_dividends: ["dividends_bn"],
    buybacks: ["buybacks_bn"],
    s_buybacks: ["buybacks_bn"],
    debt: ["debt_raised_bn"],
    total_debt: ["debt_raised_bn"],
    s_debt_raised: ["debt_raised_bn"],
    s_debt_close: ["debt_raised_bn"],
    net_debt: ["debt_raised_bn", "capex_bn", "cash_conversion_pct", "dividends_bn", "buybacks_bn", ...EBITDA],
  },
  formula(row, { v, yearAgo, prior }) {
    const shared = sharedFormula(row, v)
    if (shared !== undefined) return shared
    switch (row) {
      case "cash_costs":
        return yearAgo?.cash_costs !== undefined && v.volume_growth_pct !== undefined && v.unit_cost_change_pct !== undefined
          ? `cash costs a year earlier ${money(yearAgo.cash_costs)} × (1 + volume ${pct(v.volume_growth_pct)}) × (1 + unit cost ${pct(v.unit_cost_change_pct)})`
          : undefined
      case "ebitda":
        return v.revenue !== undefined && v.cash_costs !== undefined ? `revenue ${money(v.revenue)} − cash costs ${money(v.cash_costs)}` : undefined
      case "ebitda_margin":
        return v.ebitda !== undefined && v.revenue ? `EBITDA ${money(v.ebitda)} ÷ revenue ${money(v.revenue)}` : undefined
      case "operating_income":
        return v.ebitda !== undefined && v.depreciation !== undefined ? `EBITDA ${money(v.ebitda)} − depreciation ${money(v.depreciation)}` : undefined
      case "pretax_income":
        return v.operating_income !== undefined && v.interest !== undefined && v.other_income_bn !== undefined
          ? `operating income ${money(v.operating_income)} − interest ${money(v.interest)} + other income ${amount("bn", v.other_income_bn)}`
          : undefined
      case "operating_cash_flow":
        return v.ebitda !== undefined && v.cash_conversion_pct !== undefined ? `EBITDA ${money(v.ebitda)} × cash conversion ${pct(v.cash_conversion_pct)}` : undefined
      case "cash":
        return prior?.cash !== undefined && v.free_cash_flow !== undefined && v.dividends !== undefined && v.buybacks !== undefined && v.s_debt_raised !== undefined
          ? `opening ${money(prior.cash)} + free cash flow ${money(v.free_cash_flow)} − dividends ${money(v.dividends)} − buybacks ${money(v.buybacks)} + debt raised ${money(v.s_debt_raised)}`
          : undefined
      case "debt":
        return prior?.debt !== undefined && v.s_debt_raised !== undefined ? `opening ${money(prior.debt)} + debt raised ${money(v.s_debt_raised)}` : undefined
      case "total_debt":
      case "s_debt_close":
        return prior?.total_debt !== undefined && v.s_debt_raised !== undefined ? `opening ${money(prior.total_debt)} + debt raised ${money(v.s_debt_raised)}` : undefined
      case "net_debt":
        return v.total_debt !== undefined && v.cash !== undefined ? `debt ${money(v.total_debt)} − cash ${money(v.cash)}` : undefined
      case "s_cash_open":
      case "s_debt_open":
        return "the closing of the quarter before"
      default:
        return undefined
    }
  },
  year: {
    sum: [...YEAR_SUM, "ebitda", "cash_costs", "s_dividends", "s_buybacks", "s_debt_raised"],
    opening: ["s_cash_open", "s_debt_open"],
    closing: YEAR_CLOSE,
    ratios(v, yearAgo) {
      yearRatios(v, yearAgo)
      if (v.ebitda !== undefined && v.revenue) v.ebitda_margin = v.ebitda / v.revenue
    },
  },
  checks: [["cash_conversion_pct", "cash conversion", 60]],
  warnings({ quarters }) {
    return quarters.flatMap(({ label, v }) => (v.cash !== undefined && v.cash < 0 ? [`${label} cash would be −${money(-v.cash)} billion: add funding.`] : []))
  },
  valuation: [evMethod("ev_ebitda", "EV / EBITDA", "ev_ebitda_multiple", [1, 100], (q) => q.ebitda, "EBITDA"), pfcf, peMethod],
  lastQuarter: ["revenue", "ebitda", "eps", "free_cash_flow", "net_debt"],
  focus: "ebitda",
}

/** Operating income plus depreciation, or where no operating income is reported, pretax income plus interest plus depreciation. */
function ebitdaOf(v: Values) {
  if (has(v, "operating_income", "depreciation")) return v.operating_income! + v.depreciation!
  if (has(v, "pretax_income", "interest", "depreciation")) return v.pretax_income! + v.interest! + v.depreciation!
  return undefined
}

/** Cash and debt, each rolled forward from the quarter before by what the forecast says moves them. */
function rollForward(v: Values, prior: Values | undefined, at: (key: string) => number | undefined) {
  const dividends = (at("dividends_bn") ?? 0) * 1e9
  const buybacks = (at("buybacks_bn") ?? 0) * 1e9
  const raised = (at("debt_raised_bn") ?? 0) * 1e9
  v.dividends = dividends
  v.buybacks = buybacks
  v.s_dividends = dividends
  v.s_buybacks = buybacks
  v.s_debt_raised = raised
  v.s_cash_open = prior?.cash
  v.s_debt_open = prior?.total_debt
  if (prior?.cash !== undefined && v.free_cash_flow !== undefined) v.cash = prior.cash + v.free_cash_flow - dividends - buybacks + raised
  if (prior?.total_debt !== undefined) {
    v.total_debt = prior.total_debt + raised
    if (prior.debt !== undefined) v.debt = prior.debt + raised
  }
  v.s_debt_close = v.total_debt
  if (v.total_debt !== undefined && v.cash !== undefined) v.net_debt = v.total_debt - v.cash
}
