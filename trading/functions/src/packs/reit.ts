import type { PackDefinition, ValuationMethod } from "./types"
import { amount, earnings, eps, has, historyOfEarnings, money, peMethod, pct, scale, SHARED_DRIVERS, sharedFormula, total, YEAR_CLOSE, YEAR_SUM, yearRatios } from "./shared"

/**
 * The property trust pack: rent growth and an EBITDA margin, with depreciation, interest and gains on sales. Funds
 * from operations (FFO) and after maintenance capital spending (AFFO) are what the shares are priced on, so both are
 * worked out a share. Property and debt use the tags trusts file under, where the shared lines have none.
 */
export const reit: PackDefinition = {
  id: "reit",
  label: "Property trust model",
  about: "Property trusts: revenue growth and an EBITDA margin, with depreciation, interest and gains on sales, valued on FFO and AFFO a share.",
  sic: [[6798, 6798]],
  tickers: [],
  lines: {
    reit_common_income: ["Net income to common shareholders", "flow", ["NetIncomeLossAvailableToCommonStockholdersBasic"]],
    reit_real_estate: ["Real estate, net", "balance", ["RealEstateInvestmentPropertyNet"]],
    // Trusts that report no total debt line under the shared tags: loans payable add to notes payable.
    reit_debt: ["Debt, as reported", "balance", ["LongTermDebt", "NotesPayable"]],
    reit_loans: ["Loans payable", "balance", ["LoansPayable"]],
    reit_interest: ["Interest expense, operating", "flow", ["InterestExpenseOperating"]],
    reit_gains: ["Gains on property sales", "flow", ["GainLossOnSaleOfProperties"]],
    reit_dividend_per_share: ["Dividends a share", "perShare", ["CommonStockDividendsPerShareDeclared", "CommonStockDividendsPerShareCashPaid"]],
  },
  drivers: {
    revenue_growth_pct: { label: "Revenue growth", unit: "pct", need: "required", range: [-90, 500] },
    ebitda_margin_pct: { label: "EBITDA margin", unit: "pct", need: "required", range: [-200, 95] },
    da_bn: { label: "Depreciation and amortization", unit: "bn", need: "required", range: (latest) => (latest.revenue === undefined ? [0, 1000] : [0, (latest.revenue / 1e9) * 2]) },
    interest_rate_pct: { label: "Interest rate on debt, a year", unit: "pct", need: "required", range: [0, 25] },
    debt_raised_bn: { label: "Debt raised (negative repays)", unit: "bn", need: 0, range: (latest) => (latest.revenue === undefined ? [-1000, 1000] : [-(latest.revenue / 1e9) * 10, (latest.revenue / 1e9) * 10]) },
    gains_bn: { label: "Gains on property sales", unit: "bn", need: 0, range: (latest) => (latest.revenue === undefined ? [-1000, 1000] : [-(latest.revenue / 1e9), latest.revenue / 1e9]) },
    maintenance_capex_bn: { label: "Maintenance capital spending", unit: "bn", need: 0, range: (latest) => (latest.revenue === undefined ? [0, 1000] : [0, (latest.revenue / 1e9) * 2]) },
    acquisitions_bn: { label: "Acquisitions", unit: "bn", need: 0, range: (latest) => (latest.revenue === undefined ? [0, 100_000] : [0, (latest.revenue / 1e9) * 10]) },
    other_income_bn: {
      label: "Other income, net",
      unit: "bn",
      need: 0,
      range: (latest) => (latest.revenue === undefined ? [-1000, 1000] : [-(latest.revenue / 1e9), latest.revenue / 1e9]),
    },
    dividend_per_share: { label: "Dividend a share", unit: "eps", need: "optional", range: [0, 20] },
    ...SHARED_DRIVERS,
    // A trust's tax is inside its allowed distributions, so the forecast takes none unless one is given.
    tax_rate_pct: { ...SHARED_DRIVERS.tax_rate_pct, need: 0 },
  },
  reported(v, { prior, perYear }) {
    v.revenue_growth_pct = scale(v.growth, 100)
    v.property = v.reit_real_estate
    if (v.interest === undefined) v.interest = v.reit_interest
    if (v.debt === undefined && v.reit_debt !== undefined) v.debt = v.reit_debt + (v.reit_loans ?? 0)
    v.total_debt = v.debt === undefined ? undefined : v.debt + (v.debt_current ?? 0)
    v.net_debt = has(v, "total_debt", "cash") ? v.total_debt! - v.cash! : undefined
    // Net income to common shareholders leaves out the partners' share a trust consolidates.
    v.net_income = v.reit_common_income ?? v.net_income
    historyOfEarnings(v)
    v.dividend_per_share = v.reit_dividend_per_share
    v.gains_bn = scale(v.reit_gains, 1e-9)
    v.s_gains_deducted = scale(v.reit_gains, -1)
    v.da_bn = scale(v.depreciation, 1e-9)
    // A trust that files no operating income: pretax income with interest and depreciation added back, less sales gains.
    const fromPretax = v.operating_income === undefined && has(v, "pretax_income", "interest", "depreciation")
    const ebitda = fromPretax
      ? v.pretax_income! + v.interest! + v.depreciation! - (v.reit_gains ?? 0)
      : has(v, "operating_income", "depreciation")
        ? v.operating_income! + v.depreciation!
        : undefined
    v.reit_ebitda_from_pretax = fromPretax ? 1 : undefined
    if (ebitda !== undefined && v.revenue) {
      v.ebitda_margin = ebitda / v.revenue
      v.ebitda_margin_pct = v.ebitda_margin * 100
    }
    // Interest is a rate a year on the debt the quarter began with.
    if (has(v, "interest") && prior?.debt) v.interest_rate_pct = ((v.interest! * perYear) / prior.debt) * 100
    if (has(v, "pretax_income", "operating_income", "interest", "reit_gains")) v.other_income_bn = (v.pretax_income! - v.operating_income! + v.interest! - v.reit_gains!) / 1e9
    if (has(v, "net_income", "depreciation", "s_gains_deducted")) v.ffo = v.net_income! + v.depreciation! + v.s_gains_deducted!
    if (v.ffo !== undefined && v.shares) v.ffo_per_share = v.ffo / v.shares
    if (v.debt !== undefined && prior?.debt !== undefined) v.s_debt_raised = v.debt - prior.debt
    v.debt_raised_bn = scale(v.s_debt_raised, 1e-9)
    v.s_property_open = prior?.property
    v.s_debt_open = prior?.debt
  },
  forecast(v, { at, prior }) {
    const margin = at("ebitda_margin_pct")
    const depreciation = at("da_bn")
    const rate = at("interest_rate_pct")
    const other = at("other_income_bn")
    const gains = at("gains_bn")
    const maintenance = at("maintenance_capex_bn")
    const acquisitions = at("acquisitions_bn")
    const raised = at("debt_raised_bn")
    v.tax_rate_pct = at("tax_rate_pct")
    v.ebitda_margin = margin === undefined ? undefined : margin / 100
    v.depreciation = scale(depreciation, 1e9)
    if (v.revenue !== undefined && margin !== undefined && v.depreciation !== undefined) v.operating_income = v.revenue * (margin / 100) - v.depreciation
    v.interest = prior?.debt !== undefined && rate !== undefined ? (prior.debt * rate) / 100 / 4 : undefined
    v.s_gains_deducted = scale(gains, -1e9)
    if (v.operating_income !== undefined && v.interest !== undefined && other !== undefined && gains !== undefined) v.pretax_income = v.operating_income - v.interest + other * 1e9 + gains * 1e9
    earnings(v, at)
    if (v.net_income !== undefined && v.depreciation !== undefined && v.s_gains_deducted !== undefined) v.ffo = v.net_income + v.depreciation + v.s_gains_deducted
    if (v.ffo !== undefined && v.shares) v.ffo_per_share = v.ffo / v.shares
    v.s_maintenance = scale(maintenance, 1e9)
    if (v.ffo !== undefined && v.s_maintenance !== undefined) v.affo = v.ffo - v.s_maintenance
    if (v.affo !== undefined && v.shares) v.affo_per_share = v.affo / v.shares
    if (v.dividend_per_share !== undefined && v.affo_per_share) v.payout = v.dividend_per_share / v.affo_per_share
    // Property rolls forward with acquisitions and maintenance spending, less depreciation.
    v.s_property_open = prior?.property
    v.s_acquisitions = scale(acquisitions, 1e9)
    if (prior?.property !== undefined && v.s_acquisitions !== undefined && v.s_maintenance !== undefined && v.depreciation !== undefined)
      v.property = prior.property + v.s_acquisitions + v.s_maintenance - v.depreciation
    // Debt rolls forward with the debt raised; cash is held at the quarter before.
    v.s_debt_open = prior?.debt
    v.s_debt_raised = scale(raised, 1e9)
    v.debt = prior?.debt !== undefined && v.s_debt_raised !== undefined ? prior.debt + v.s_debt_raised : undefined
    v.total_debt = v.debt
    v.cash = prior?.cash
    if (v.debt !== undefined && v.cash !== undefined) v.net_debt = v.debt - v.cash
  },
  summary: [
    { key: "revenue", label: "Revenue", unit: "bn" },
    { key: "growth", label: "growth", unit: "pct", indent: true },
    { key: "ebitda_margin", label: "EBITDA margin", unit: "pct" },
    { key: "ffo", label: "FFO (approximate)", unit: "bn" },
    { key: "ffo_per_share", label: "FFO a share", unit: "eps" },
    { key: "affo_per_share", label: "AFFO a share", unit: "eps" },
    { key: "eps", label: "EPS, GAAP", unit: "eps" },
    { key: "eps_adjusted", label: "EPS, adjusted", unit: "eps" },
    { key: "dividend_per_share", label: "Dividend a share", unit: "eps" },
    { key: "payout", label: "Payout of AFFO", unit: "pct" },
    { key: "net_debt", label: "Net debt", unit: "bn" },
  ],
  schedules: [
    { section: "PROPERTY", key: "s_property_open", label: "Opening", unit: "bn" },
    { section: "PROPERTY", key: "s_acquisitions", label: "Acquisitions", unit: "bn" },
    { section: "PROPERTY", key: "s_maintenance", label: "Maintenance capital spending", unit: "bn" },
    { section: "PROPERTY", key: "depreciation", label: "Depreciation", unit: "bn" },
    { section: "PROPERTY", key: "property", label: "Closing", unit: "bn" },
    { section: "DEBT", key: "s_debt_open", label: "Opening", unit: "bn" },
    { section: "DEBT", key: "s_debt_raised", label: "Raised or repaid", unit: "bn" },
    { section: "DEBT", key: "debt", label: "Closing", unit: "bn" },
    { section: "FUNDS FROM OPERATIONS", key: "net_income", label: "Net income", unit: "bn" },
    { section: "FUNDS FROM OPERATIONS", key: "depreciation", label: "Depreciation", unit: "bn" },
    { section: "FUNDS FROM OPERATIONS", key: "s_gains_deducted", label: "Gains on sales, taken out", unit: "bn" },
    { section: "FUNDS FROM OPERATIONS", key: "ffo", label: "FFO (approximate)", unit: "bn" },
    { section: "FUNDS FROM OPERATIONS", key: "s_maintenance", label: "Maintenance capital spending", unit: "bn" },
    { section: "FUNDS FROM OPERATIONS", key: "affo", label: "AFFO", unit: "bn" },
  ],
  rests: {
    revenue: ["revenue_growth_pct"],
    growth: ["revenue_growth_pct"],
    ebitda_margin: ["ebitda_margin_pct"],
    operating_income: ["ebitda_margin_pct", "da_bn"],
    depreciation: ["da_bn"],
    interest: ["interest_rate_pct"],
    pretax_income: ["other_income_bn", "gains_bn", "interest_rate_pct"],
    tax: ["tax_rate_pct"],
    net_income: ["tax_rate_pct", "other_income_bn", "gains_bn"],
    eps: ["diluted_shares_bn", "tax_rate_pct"],
    eps_adjusted: ["eps_adjustment"],
    ffo: ["ebitda_margin_pct", "interest_rate_pct", "gains_bn", "da_bn"],
    ffo_per_share: ["diluted_shares_bn", "ebitda_margin_pct", "interest_rate_pct", "gains_bn"],
    affo: ["maintenance_capex_bn", "ebitda_margin_pct", "interest_rate_pct"],
    affo_per_share: ["diluted_shares_bn", "maintenance_capex_bn"],
    payout: ["dividend_per_share", "maintenance_capex_bn"],
    s_acquisitions: ["acquisitions_bn"],
    s_maintenance: ["maintenance_capex_bn"],
    s_gains_deducted: ["gains_bn"],
    s_debt_raised: ["debt_raised_bn"],
    debt: ["debt_raised_bn"],
    total_debt: ["debt_raised_bn"],
    net_debt: ["debt_raised_bn"],
    property: ["acquisitions_bn", "maintenance_capex_bn", "da_bn"],
    shares: ["diluted_shares_bn"],
  },
  formula(row, { v, prior }) {
    const shared = sharedFormula(row, v)
    if (shared !== undefined) return shared
    switch (row) {
      case "ebitda_margin":
        return v.ebitda_margin_pct !== undefined ? `EBITDA margin ${pct(v.ebitda_margin_pct)}, as assumed` : undefined
      case "operating_income":
        return v.revenue !== undefined && v.ebitda_margin_pct !== undefined && v.depreciation !== undefined
          ? `revenue ${money(v.revenue)} × EBITDA margin ${pct(v.ebitda_margin_pct)} − depreciation ${money(v.depreciation)}`
          : undefined
      case "interest":
        return prior?.debt !== undefined && v.interest_rate_pct !== undefined ? `debt ${money(prior.debt)} × interest rate ${pct(v.interest_rate_pct)} ÷ 4` : undefined
      case "pretax_income":
        if (v.operating_income === undefined || v.interest === undefined || v.other_income_bn === undefined || v.gains_bn === undefined) return undefined
        return `operating income ${money(v.operating_income)} − interest ${money(v.interest)} + other income ${amount("bn", v.other_income_bn)} + gains ${amount("bn", v.gains_bn)}`
      case "ffo":
        return v.net_income !== undefined && v.depreciation !== undefined && v.s_gains_deducted !== undefined
          ? `net income ${money(v.net_income)} + depreciation ${money(v.depreciation)} − gains ${money(-v.s_gains_deducted)}`
          : undefined
      case "ffo_per_share":
        return v.ffo !== undefined && v.shares ? `FFO ${money(v.ffo)} ÷ diluted shares ${money(v.shares)}` : undefined
      case "affo":
        return v.ffo !== undefined && v.s_maintenance !== undefined ? `FFO ${money(v.ffo)} − maintenance capital spending ${money(v.s_maintenance)}` : undefined
      case "affo_per_share":
        return v.affo !== undefined && v.shares ? `AFFO ${money(v.affo)} ÷ diluted shares ${money(v.shares)}` : undefined
      case "payout":
        return v.dividend_per_share !== undefined && v.affo_per_share ? `dividend a share ${eps(v.dividend_per_share)} ÷ AFFO a share ${eps(v.affo_per_share)}` : undefined
      case "property":
        return prior?.property !== undefined && v.s_acquisitions !== undefined && v.s_maintenance !== undefined && v.depreciation !== undefined
          ? `opening ${money(prior.property)} + acquisitions ${money(v.s_acquisitions)} + maintenance ${money(v.s_maintenance)} − depreciation ${money(v.depreciation)}`
          : undefined
      case "debt":
        return prior?.debt !== undefined && v.s_debt_raised !== undefined ? `opening ${money(prior.debt)} + debt raised ${money(v.s_debt_raised)}` : undefined
      case "net_debt":
        return v.debt !== undefined && v.cash !== undefined ? `debt ${money(v.debt)} − cash ${money(v.cash)}` : undefined
      case "cash":
        return prior?.cash !== undefined ? `held at the quarter before, ${money(prior.cash)}` : undefined
      case "s_property_open":
      case "s_debt_open":
        return "the closing of the quarter before"
      default:
        return undefined
    }
  },
  year: {
    sum: [...YEAR_SUM, "ffo", "affo", "ffo_per_share", "affo_per_share", "dividend_per_share", "s_acquisitions", "s_maintenance", "s_debt_raised", "s_gains_deducted"],
    opening: ["s_property_open", "s_debt_open"],
    closing: YEAR_CLOSE,
    ratios(v, yearAgo) {
      yearRatios(v, yearAgo)
      if (has(v, "operating_income", "depreciation") && v.revenue) v.ebitda_margin = (v.operating_income! + v.depreciation!) / v.revenue
      if (v.dividend_per_share !== undefined && v.affo_per_share) v.payout = v.dividend_per_share / v.affo_per_share
    },
  },
  checks: [
    ["revenue_growth_pct", "revenue growth", 30],
    ["ebitda_margin_pct", "EBITDA margin", 15],
  ],
  valuation: [priceTo("pffo", "Price / FFO", "ffo_per_share", "FFO"), priceTo("paffo", "Price / AFFO", "affo_per_share", "AFFO"), peMethod],
  note(row, v) {
    return row === "ebitda_margin" && v.reit_ebitda_from_pretax
      ? "Operating income is not filed: pretax income plus interest and depreciation, less sales gains, stands in."
      : undefined
  },
  lastQuarter: ["revenue", "ffo_per_share", "affo_per_share", "payout", "net_debt"],
  focus: "ffo_per_share",
}

/** Price to FFO or AFFO: the multiple on the next four quarters' per-share figure, when all four are forecast. */
function priceTo(key: string, label: string, field: "ffo_per_share" | "affo_per_share", name: string): ValuationMethod {
  return {
    key,
    label,
    multiple: { driver: `${key}_multiple`, label: `${label.replace(" / ", "/")} multiple`, range: [1, 60] },
    apply({ ahead }) {
      const sum = total(ahead, field)
      if (sum === undefined || sum <= 0) return undefined
      return {
        basis: `${name} a share, next four quarters: ${eps(sum)}`,
        amountLabel: `${name} a share`,
        amount: sum,
        amountText: (e) => eps(e),
        perShare: (multiple, e) => e * multiple,
      }
    },
  }
}
