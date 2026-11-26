import { amount, earnings, evEbitda, has, historyOfEarnings, money, otherIncomeOf, peMethod, pct, scale, SHARED_DRIVERS, sharedFormula, YEAR_CLOSE, YEAR_SUM, yearRatios } from "./shared"
import type { PackDefinition } from "./types"

/** Days in a quarter: the basis of every days figure in the pack. A fiscal year is 365 days. */
const QUARTER_DAYS = 91

/**
 * The units and price pack: revenue is the year before grown by volume, price and other growth; cost of sales and
 * operating costs follow from margins, and working capital from days. Volume and price are not in filings, so
 * they have no history.
 */
export const units: PackDefinition = {
  id: "units",
  label: "Units and price model",
  about: "Revenue from volume and price growth, with gross margin, operating costs, and working capital in days.",
  sic: [
    [2000, 2199],
    [2840, 2844],
    [3011, 3021],
    [3570, 3579],
    [3630, 3716],
    [3674, 3674],
    [5200, 5999],
  ],
  tickers: [],
  segments: true,
  lines: {
    units_accounts_payable: ["Accounts payable", "balance", ["AccountsPayableCurrent"]],
  },
  drivers: {
    volume_growth_pct: { label: "Volume growth", unit: "pct", need: "required", range: [-90, 500] },
    price_growth_pct: { label: "Price growth", unit: "pct", need: "required", range: [-90, 500] },
    other_growth_pct: { label: "Other revenue growth", unit: "pct", need: 0, range: [-90, 500] },
    gross_margin_pct: { label: "Gross margin", unit: "pct", need: "required", range: [-100, 100] },
    sga_pct: { label: "Selling, general and admin, % of revenue", unit: "pct", need: "required", range: [0, 100] },
    r_and_d_pct: { label: "Research and development, % of revenue", unit: "pct", need: 0, range: [0, 100] },
    other_opex_pct: { label: "Other operating costs, % of revenue", unit: "pct", need: 0, range: [-100, 100] },
    other_income_bn: {
      label: "Other income (general: interest and other, net)",
      unit: "bn",
      need: 0,
      range: (latest) => (latest.revenue === undefined ? [-1000, 1000] : [-(latest.revenue / 1e9), latest.revenue / 1e9]),
    },
    inventory_days: { label: "Inventory days", unit: "num", need: "optional", range: [0, 1000] },
    receivable_days: { label: "Receivable days", unit: "num", need: "optional", range: [0, 1000] },
    payable_days: { label: "Payable days", unit: "num", need: "optional", range: [0, 1000] },
    capex_bn: { label: "Capital spending", unit: "bn", need: "optional", range: (latest) => (latest.revenue === undefined ? [0, 1000] : [0, (latest.revenue / 1e9) * 5]) },
    da_bn: { label: "Depreciation and amortization", unit: "bn", need: "optional", range: (latest) => (latest.revenue === undefined ? [0, 1000] : [0, latest.revenue / 1e9]) },
    ...SHARED_DRIVERS,
  },
  reported(v, { perYear }) {
    const days = perYear === 4 ? QUARTER_DAYS : 365
    if (v.gross_profit === undefined && has(v, "revenue", "cost_of_revenue")) v.gross_profit = v.revenue! - v.cost_of_revenue!
    if (v.revenue) {
      if (v.gross_profit !== undefined) v.gross_margin_pct = (v.gross_profit / v.revenue) * 100
      if (v.r_and_d !== undefined) v.r_and_d_pct = (v.r_and_d / v.revenue) * 100
      if (v.admin !== undefined) v.sga_pct = (v.admin / v.revenue) * 100
      // A company that reports no research line is taken to have none.
      if (v.gross_profit !== undefined && v.admin !== undefined && v.operating_income !== undefined)
        v.other_opex_pct = ((v.gross_profit - v.admin - (v.r_and_d ?? 0) - v.operating_income) / v.revenue) * 100
    }
    otherIncomeOf(v)
    historyOfEarnings(v)
    v.capex_bn = scale(v.capex, 1e-9)
    v.da_bn = scale(v.depreciation, 1e-9)
    if (v.inventory !== undefined && v.cost_of_revenue) v.inventory_days = (v.inventory / v.cost_of_revenue) * days
    if (v.receivables !== undefined && v.revenue) v.receivable_days = (v.receivables / v.revenue) * days
    if (v.units_accounts_payable !== undefined && v.cost_of_revenue) v.payable_days = (v.units_accounts_payable / v.cost_of_revenue) * days
  },
  forecast(v, { at, yearAgo, prior }) {
    const volume = at("volume_growth_pct")
    const price = at("price_growth_pct")
    const other = at("other_growth_pct")
    // Revenue already there is the sum of the recorded segments, which the rates must not replace.
    if (v.revenue === undefined && yearAgo?.revenue !== undefined && volume !== undefined && price !== undefined && other !== undefined) {
      const factor = (1 + volume / 100) * (1 + price / 100) * (1 + other / 100)
      v.revenue = yearAgo.revenue * factor
      // The growth the three rates compound to, so the revenue row's formula shows it. The engine has no growth for it otherwise.
      v.growth = factor - 1
      v.revenue_growth_pct = (factor - 1) * 100
    }
    const grossMargin = at("gross_margin_pct")
    if (v.revenue !== undefined && grossMargin !== undefined) {
      v.gross_profit = v.revenue * (grossMargin / 100)
      v.cost_of_revenue = v.revenue - v.gross_profit
    }
    const research = at("r_and_d_pct")
    const sga = at("sga_pct")
    const otherCost = at("other_opex_pct")
    if (v.revenue !== undefined && v.gross_profit !== undefined && research !== undefined && sga !== undefined && otherCost !== undefined) {
      v.r_and_d = (v.revenue * research) / 100
      v.admin = (v.revenue * sga) / 100
      v.operating_income = v.gross_profit - v.r_and_d - v.admin - (v.revenue * otherCost) / 100
    }
    const income = at("other_income_bn")
    if (v.operating_income !== undefined && income !== undefined) v.pretax_income = v.operating_income + income * 1e9
    earnings(v, at)
    const da = at("da_bn")
    if (da !== undefined) v.depreciation = da * 1e9
    const capex = at("capex_bn")
    if (capex !== undefined) v.capex = capex * 1e9
    // Balances are set in every forecast quarter, so the next quarter's change can be worked out from them.
    const inventoryDays = at("inventory_days")
    if (inventoryDays !== undefined && v.cost_of_revenue !== undefined) v.inventory = (v.cost_of_revenue * inventoryDays) / QUARTER_DAYS
    const receivableDays = at("receivable_days")
    if (receivableDays !== undefined && v.revenue !== undefined) v.receivables = (v.revenue * receivableDays) / QUARTER_DAYS
    const payableDays = at("payable_days")
    if (payableDays !== undefined && v.cost_of_revenue !== undefined) v.units_accounts_payable = (v.cost_of_revenue * payableDays) / QUARTER_DAYS
    // Cash tied up: the rise in inventory and receivables less the rise in payables. A part missing in either quarter is left out.
    const parts = [
      ["inventory", 1],
      ["receivables", 1],
      ["units_accounts_payable", -1],
    ] as const
    const tied = parts.flatMap(([key, sign]) => (prior !== undefined && v[key] !== undefined && prior[key] !== undefined ? [sign * (v[key] - prior[key])] : []))
    if (tied.length) v.s_wc_change = tied.reduce((sum, x) => sum + x, 0)
    if (v.net_income !== undefined && v.depreciation !== undefined && v.capex !== undefined) v.free_cash_flow = v.net_income + v.depreciation - v.capex - (v.s_wc_change ?? 0)
  },
  summary: [
    { key: "revenue", label: "Revenue", unit: "bn" },
    { key: "growth", label: "growth", unit: "pct", indent: true },
    { key: "volume_growth_pct", label: "Volume growth", unit: "pct" },
    { key: "price_growth_pct", label: "Price growth", unit: "pct" },
    { key: "gross_margin_pct", label: "Gross margin", unit: "pct" },
    { key: "margin", label: "Operating margin", unit: "pct" },
    { key: "eps", label: "EPS, GAAP", unit: "eps" },
    { key: "eps_adjusted", label: "EPS, adjusted", unit: "eps" },
    { key: "inventory_days", label: "Inventory days", unit: "num" },
    { key: "capex", label: "Capital spending", unit: "bn" },
    { key: "free_cash_flow", label: "Free cash flow", unit: "bn" },
  ],
  schedules: [
    { section: "PROPERTY", key: "capex", label: "Capital spending", unit: "bn" },
    { section: "PROPERTY", key: "depreciation", label: "Depreciation", unit: "bn" },
    { section: "WORKING CAPITAL", key: "inventory", label: "Inventory", unit: "bn" },
    { section: "WORKING CAPITAL", key: "receivables", label: "Receivables", unit: "bn" },
    { section: "WORKING CAPITAL", key: "units_accounts_payable", label: "Accounts payable", unit: "bn" },
    { section: "WORKING CAPITAL", key: "s_wc_change", label: "Cash tied up in working capital", unit: "bn" },
    { section: "FREE CASH FLOW", key: "net_income", label: "Net income", unit: "bn" },
    { section: "FREE CASH FLOW", key: "depreciation", label: "Add: depreciation", unit: "bn" },
    { section: "FREE CASH FLOW", key: "capex", label: "Less: capital spending", unit: "bn" },
    { section: "FREE CASH FLOW", key: "s_wc_change", label: "Less: cash tied up in working capital", unit: "bn" },
    { section: "FREE CASH FLOW", key: "free_cash_flow", label: "Free cash flow", unit: "bn" },
  ],
  rests: {
    revenue: ["volume_growth_pct", "price_growth_pct", "other_growth_pct"],
    growth: ["volume_growth_pct", "price_growth_pct", "other_growth_pct"],
    gross_profit: ["gross_margin_pct"],
    cost_of_revenue: ["gross_margin_pct"],
    r_and_d: ["r_and_d_pct"],
    admin: ["sga_pct"],
    operating_income: ["gross_margin_pct", "sga_pct", "r_and_d_pct", "other_opex_pct"],
    margin: ["gross_margin_pct", "sga_pct", "r_and_d_pct", "other_opex_pct"],
    pretax_income: ["other_income_bn"],
    tax: ["tax_rate_pct"],
    net_income: ["tax_rate_pct"],
    eps: ["diluted_shares_bn", "tax_rate_pct"],
    eps_adjusted: ["eps_adjustment"],
    depreciation: ["da_bn"],
    capex: ["capex_bn"],
    inventory: ["inventory_days"],
    receivables: ["receivable_days"],
    units_accounts_payable: ["payable_days"],
    s_wc_change: ["inventory_days", "receivable_days", "payable_days"],
    free_cash_flow: ["gross_margin_pct", "capex_bn", "da_bn", "inventory_days", "receivable_days", "payable_days"],
    shares: ["diluted_shares_bn"],
  },
  formula(row, { v }) {
    switch (row) {
      case "gross_profit":
        return v.revenue !== undefined && v.gross_margin_pct !== undefined ? `revenue ${money(v.revenue)} × gross margin ${pct(v.gross_margin_pct)}` : undefined
      case "cost_of_revenue":
        return v.revenue !== undefined && v.gross_profit !== undefined ? `revenue ${money(v.revenue)} − gross profit ${money(v.gross_profit)}` : undefined
      case "r_and_d":
        return v.revenue !== undefined && v.r_and_d_pct !== undefined ? `revenue ${money(v.revenue)} × research and development ${pct(v.r_and_d_pct)}` : undefined
      case "admin":
        return v.revenue !== undefined && v.sga_pct !== undefined ? `revenue ${money(v.revenue)} × selling, general and admin ${pct(v.sga_pct)}` : undefined
      case "operating_income":
        return v.gross_profit !== undefined && v.r_and_d !== undefined && v.admin !== undefined && v.other_opex_pct !== undefined
          ? `gross profit ${money(v.gross_profit)} − research and development ${money(v.r_and_d)} − selling, general and admin ${money(v.admin)} − other costs ${pct(v.other_opex_pct)} of revenue`
          : undefined
      case "pretax_income":
        return v.operating_income !== undefined && v.other_income_bn !== undefined ? `operating income ${money(v.operating_income)} + other income ${amount("bn", v.other_income_bn)}` : undefined
      case "inventory":
        return v.cost_of_revenue !== undefined && v.inventory_days !== undefined ? `cost of revenue ${money(v.cost_of_revenue)} × inventory days ${amount("num", v.inventory_days)} ÷ ${QUARTER_DAYS}` : undefined
      case "receivables":
        return v.revenue !== undefined && v.receivable_days !== undefined ? `revenue ${money(v.revenue)} × receivable days ${amount("num", v.receivable_days)} ÷ ${QUARTER_DAYS}` : undefined
      case "units_accounts_payable":
        return v.cost_of_revenue !== undefined && v.payable_days !== undefined ? `cost of revenue ${money(v.cost_of_revenue)} × payable days ${amount("num", v.payable_days)} ÷ ${QUARTER_DAYS}` : undefined
      case "s_wc_change":
        return v.s_wc_change !== undefined ? "the change from the quarter before in inventory and receivables, less the change in accounts payable" : undefined
      case "free_cash_flow":
        return v.net_income !== undefined && v.depreciation !== undefined && v.capex !== undefined
          ? `net income ${money(v.net_income)} + depreciation ${money(v.depreciation)} − capital spending ${money(v.capex)}${v.s_wc_change === undefined ? "" : ` − cash tied up in working capital ${money(v.s_wc_change)}`}`
          : undefined
      default:
        return sharedFormula(row, v)
    }
  },
  year: {
    sum: [...YEAR_SUM, "s_wc_change"],
    opening: [],
    closing: [...YEAR_CLOSE, "units_accounts_payable"],
    ratios(v, yearAgo) {
      yearRatios(v, yearAgo)
      if (v.revenue && v.gross_profit !== undefined) v.gross_margin_pct = (v.gross_profit / v.revenue) * 100
      if (v.cost_of_revenue && v.inventory !== undefined) v.inventory_days = (v.inventory / v.cost_of_revenue) * 365
    },
  },
  checks: [
    ["gross_margin_pct", "gross margin", 10],
    ["sga_pct", "selling, general and admin", 5],
  ],
  valuation: [peMethod, evEbitda],
  lastQuarter: ["revenue", "gross_margin_pct", "margin", "eps", "free_cash_flow"],
  focus: "volume_growth_pct",
}
