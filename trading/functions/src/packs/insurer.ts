import type { PackDefinition, Values } from "./types"
import { earnings, eps, has, historyOfEarnings, money, pct, peMethod, scale, SHARED_DRIVERS, sharedFormula, YEAR_CLOSE, YEAR_SUM } from "./shared"

/**
 * The insurer pack: premiums less claims and expenses, plus what the investments earn. Book value a share is the
 * equity a share, and return on equity is on the average equity of the period.
 */
export const insurer: PackDefinition = {
  id: "insurer",
  label: "Insurer model",
  about: "Premiums less claims and expenses, plus what the investments earn: loss and expense ratios, investment yield and book value drive the model.",
  sic: [
    // Life insurers (6311) are left to the general pack: their benefits include interest paid to policyholders.
    [6312, 6331],
    [6350, 6361],
    [6321, 6324],
  ],
  tickers: [],
  lines: {
    insurer_premiums: ["Premiums earned", "flow", ["PremiumsEarnedNet"]],
    insurer_investment_income: ["Net investment income", "flow", ["NetInvestmentIncome"]],
    insurer_claims: ["Claims incurred", "flow", ["PolicyholderBenefitsAndClaimsIncurredNet"]],
    insurer_benefits: ["Total benefits and expenses", "flow", ["BenefitsLossesAndExpenses"]],
    // The shared interest line misses MetLife, which reports InterestAndDebtExpense.
    insurer_interest: ["Interest and debt expense", "flow", ["InterestExpense", "InterestExpenseDebt", "InterestAndDebtExpense"]],
    insurer_investments: ["Investments", "balance", ["Investments"]],
    insurer_claim_reserves: ["Claim reserves", "balance", ["LiabilityForClaimsAndClaimsAdjustmentExpense"]],
  },
  drivers: {
    premium_growth_pct: { label: "Premium growth", unit: "pct", need: "required", range: [-90, 500] },
    loss_ratio_pct: { label: "Loss ratio, claims ÷ premiums", unit: "pct", need: "required", range: [0, 200] },
    expense_ratio_pct: { label: "Expense ratio, expenses ÷ premiums", unit: "pct", need: "required", range: [0, 150] },
    investment_growth_pct: { label: "Investments growth", unit: "pct", need: "required", range: [-90, 500] },
    investment_yield_pct: { label: "Investment yield, a year", unit: "pct", need: "required", range: [0, 25] },
    other_revenue_bn: {
      label: "Other revenue (fees and other)",
      unit: "bn",
      need: 0,
      range: (latest) => (latest.revenue === undefined ? [-1000, 1000] : [-(latest.revenue / 1e9), latest.revenue / 1e9]),
    },
    interest_expense_bn: { label: "Interest and debt expense", unit: "bn", need: 0, range: (latest) => (latest.revenue === undefined ? [0, 1000] : [0, latest.revenue / 1e9]) },
    dividends_bn: { label: "Dividends paid", unit: "bn", need: 0, range: (latest) => (latest.revenue === undefined ? [0, 1000] : [0, latest.revenue / 1e9]) },
    buybacks_bn: { label: "Buybacks", unit: "bn", need: 0, range: (latest) => (latest.revenue === undefined ? [0, 1000] : [0, latest.revenue / 1e9]) },
    ...SHARED_DRIVERS,
  },
  reported(v, { yearAgo, prior, perYear }) {
    if (v.insurer_premiums !== undefined && yearAgo?.insurer_premiums) v.premium_growth = v.insurer_premiums / yearAgo.insurer_premiums - 1
    v.premium_growth_pct = scale(v.premium_growth, 100)
    if (has(v, "insurer_benefits", "insurer_claims", "insurer_interest")) v.insurer_expenses = v.insurer_benefits! - v.insurer_claims! - v.insurer_interest!
    underwriting(v)
    v.loss_ratio_pct = scale(v.loss_ratio, 100)
    v.expense_ratio_pct = scale(v.expense_ratio, 100)
    if (v.insurer_investments !== undefined && yearAgo?.insurer_investments) v.investment_growth_pct = (v.insurer_investments / yearAgo.insurer_investments - 1) * 100
    if (v.insurer_investment_income !== undefined && v.insurer_investments !== undefined && prior?.insurer_investments !== undefined)
      v.investment_yield_pct = ((v.insurer_investment_income * perYear) / ((prior.insurer_investments + v.insurer_investments) / 2)) * 100
    if (has(v, "revenue", "insurer_premiums", "insurer_investment_income")) v.insurer_other_revenue = v.revenue! - v.insurer_premiums! - v.insurer_investment_income!
    v.other_revenue_bn = scale(v.insurer_other_revenue, 1e-9)
    v.interest_expense_bn = scale(v.insurer_interest, 1e-9)
    v.dividends_bn = scale(v.dividends, 1e-9)
    v.buybacks_bn = scale(v.buybacks, 1e-9)
    historyOfEarnings(v)
    if (has(v, "eps_adjusted", "eps")) v.eps_adjustment = v.eps_adjusted! - v.eps!
    v.s_equity_open = prior?.equity
    v.s_dividends = v.dividends
    v.s_buybacks = v.buybacks
    if (has(v, "equity", "net_income", "dividends", "buybacks") && prior?.equity !== undefined) v.s_equity_other = v.equity! - prior.equity - v.net_income! + v.dividends! + v.buybacks!
    returns(v, prior, perYear)
  },
  forecast(v, { at, yearAgo, prior }) {
    const premiumGrowth = at("premium_growth_pct")
    if (premiumGrowth !== undefined && yearAgo?.insurer_premiums !== undefined) v.insurer_premiums = yearAgo.insurer_premiums * (1 + premiumGrowth / 100)
    if (v.insurer_premiums !== undefined && yearAgo?.insurer_premiums) v.premium_growth = v.insurer_premiums / yearAgo.insurer_premiums - 1
    const loss = at("loss_ratio_pct")
    if (v.insurer_premiums !== undefined && loss !== undefined) v.insurer_claims = (v.insurer_premiums * loss) / 100
    const expense = at("expense_ratio_pct")
    if (v.insurer_premiums !== undefined && expense !== undefined) v.insurer_expenses = (v.insurer_premiums * expense) / 100
    underwriting(v)
    const investmentGrowth = at("investment_growth_pct")
    if (investmentGrowth !== undefined && yearAgo?.insurer_investments !== undefined) v.insurer_investments = yearAgo.insurer_investments * (1 + investmentGrowth / 100)
    const yieldPct = at("investment_yield_pct")
    if (yieldPct !== undefined && prior?.insurer_investments !== undefined && v.insurer_investments !== undefined)
      v.insurer_investment_income = ((prior.insurer_investments + v.insurer_investments) / 2) * (yieldPct / 100) / 4
    v.insurer_other_revenue = (at("other_revenue_bn") ?? 0) * 1e9
    v.insurer_interest = (at("interest_expense_bn") ?? 0) * 1e9
    if (has(v, "insurer_premiums", "insurer_investment_income")) v.revenue = v.insurer_premiums! + v.insurer_investment_income! + v.insurer_other_revenue!
    if (has(v, "underwriting_profit", "insurer_investment_income")) v.pretax_income = v.underwriting_profit! + v.insurer_investment_income! + v.insurer_other_revenue! - v.insurer_interest!
    earnings(v, at)
    const dividends = (at("dividends_bn") ?? 0) * 1e9
    const buybacks = (at("buybacks_bn") ?? 0) * 1e9
    v.s_equity_open = prior?.equity
    v.s_dividends = dividends
    v.s_buybacks = buybacks
    v.s_equity_other = 0
    if (prior?.equity !== undefined && v.net_income !== undefined) v.equity = prior.equity + v.net_income - dividends - buybacks
    returns(v, prior, 4)
  },
  summary: [
    { key: "insurer_premiums", label: "Premiums earned", unit: "bn" },
    { key: "premium_growth", label: "growth", unit: "pct", indent: true },
    { key: "loss_ratio", label: "Loss ratio", unit: "pct" },
    { key: "expense_ratio", label: "Expense ratio", unit: "pct" },
    { key: "combined_ratio", label: "Combined ratio", unit: "pct" },
    { key: "underwriting_profit", label: "Underwriting profit", unit: "bn" },
    { key: "insurer_investment_income", label: "Investment income", unit: "bn" },
    { key: "revenue", label: "Revenue", unit: "bn" },
    { key: "eps", label: "EPS, GAAP", unit: "eps" },
    { key: "eps_adjusted", label: "EPS, adjusted", unit: "eps" },
    { key: "book_value_share", label: "Book value a share", unit: "eps" },
    { key: "roe", label: "Return on equity", unit: "pct" },
  ],
  schedules: [
    { section: "UNDERWRITING", key: "insurer_premiums", label: "Premiums earned", unit: "bn" },
    { section: "UNDERWRITING", key: "insurer_claims", label: "Claims incurred", unit: "bn" },
    { section: "UNDERWRITING", key: "insurer_expenses", label: "Expenses", unit: "bn" },
    { section: "UNDERWRITING", key: "underwriting_profit", label: "Underwriting profit", unit: "bn" },
    { section: "INVESTMENTS", key: "insurer_investments", label: "Investments", unit: "bn" },
    { section: "INVESTMENTS", key: "insurer_investment_income", label: "Investment income", unit: "bn" },
    { section: "RESERVES", key: "insurer_claim_reserves", label: "Claim reserves", unit: "bn" },
    { section: "EQUITY", key: "s_equity_open", label: "Opening", unit: "bn" },
    { section: "EQUITY", key: "net_income", label: "Net income", unit: "bn" },
    { section: "EQUITY", key: "s_dividends", label: "Dividends paid", unit: "bn" },
    { section: "EQUITY", key: "s_buybacks", label: "Buybacks", unit: "bn" },
    { section: "EQUITY", key: "s_equity_other", label: "Other changes", unit: "bn" },
    { section: "EQUITY", key: "equity", label: "Closing", unit: "bn" },
  ],
  rests: {
    insurer_premiums: ["premium_growth_pct"],
    premium_growth: ["premium_growth_pct"],
    insurer_claims: ["loss_ratio_pct"],
    loss_ratio: ["loss_ratio_pct"],
    insurer_expenses: ["expense_ratio_pct"],
    expense_ratio: ["expense_ratio_pct"],
    combined_ratio: ["loss_ratio_pct", "expense_ratio_pct"],
    underwriting_profit: ["premium_growth_pct", "loss_ratio_pct", "expense_ratio_pct"],
    insurer_investments: ["investment_growth_pct"],
    insurer_investment_income: ["investment_yield_pct", "investment_growth_pct"],
    revenue: ["premium_growth_pct", "loss_ratio_pct", "expense_ratio_pct", "investment_yield_pct", "investment_growth_pct", "other_revenue_bn"],
    insurer_interest: ["interest_expense_bn"],
    pretax_income: ["loss_ratio_pct", "expense_ratio_pct", "premium_growth_pct", "investment_yield_pct", "interest_expense_bn", "other_revenue_bn"],
    tax: ["tax_rate_pct"],
    net_income: ["tax_rate_pct"],
    eps: ["diluted_shares_bn", "tax_rate_pct"],
    eps_adjusted: ["eps_adjustment"],
    shares: ["diluted_shares_bn"],
    equity: ["dividends_bn", "buybacks_bn"],
    book_value_share: ["diluted_shares_bn", "dividends_bn", "buybacks_bn"],
    roe: ["loss_ratio_pct", "expense_ratio_pct", "investment_yield_pct", "dividends_bn", "buybacks_bn"],
    s_dividends: ["dividends_bn"],
    s_buybacks: ["buybacks_bn"],
  },
  formula(row, { v, yearAgo, prior }) {
    const shared = sharedFormula(row, v)
    if (shared !== undefined) return shared
    switch (row) {
      case "insurer_premiums":
        return yearAgo?.insurer_premiums !== undefined && v.premium_growth_pct !== undefined
          ? `premiums a year earlier ${money(yearAgo.insurer_premiums)} × (1 + growth ${pct(v.premium_growth_pct)})`
          : undefined
      case "premium_growth":
        return has(v, "insurer_premiums") && yearAgo?.insurer_premiums ? `premiums ${money(v.insurer_premiums)} ÷ a year earlier ${money(yearAgo.insurer_premiums)} − 1` : undefined
      case "insurer_claims":
        return has(v, "insurer_premiums", "loss_ratio_pct") ? `premiums ${money(v.insurer_premiums)} × loss ratio ${pct(v.loss_ratio_pct)}` : undefined
      case "insurer_expenses":
        return has(v, "insurer_premiums", "expense_ratio_pct") ? `premiums ${money(v.insurer_premiums)} × expense ratio ${pct(v.expense_ratio_pct)}` : undefined
      case "loss_ratio":
        return has(v, "insurer_claims", "insurer_premiums") ? `claims ${money(v.insurer_claims)} ÷ premiums ${money(v.insurer_premiums)}` : undefined
      case "expense_ratio":
        return has(v, "insurer_expenses", "insurer_premiums") ? `expenses ${money(v.insurer_expenses)} ÷ premiums ${money(v.insurer_premiums)}` : undefined
      case "combined_ratio":
        return has(v, "insurer_claims", "insurer_expenses", "insurer_premiums")
          ? `(claims ${money(v.insurer_claims)} + expenses ${money(v.insurer_expenses)}) ÷ premiums ${money(v.insurer_premiums)}`
          : undefined
      case "underwriting_profit":
        return has(v, "insurer_claims", "insurer_expenses", "insurer_premiums")
          ? `premiums ${money(v.insurer_premiums)} − claims ${money(v.insurer_claims)} − expenses ${money(v.insurer_expenses)}`
          : undefined
      case "insurer_investments":
        return yearAgo?.insurer_investments !== undefined && v.investment_growth_pct !== undefined
          ? `investments a year earlier ${money(yearAgo.insurer_investments)} × (1 + growth ${pct(v.investment_growth_pct)})`
          : undefined
      case "insurer_investment_income":
        return prior?.insurer_investments !== undefined && has(v, "insurer_investments", "investment_yield_pct")
          ? `average investments ${money((prior.insurer_investments + v.insurer_investments!) / 2)} × yield ${pct(v.investment_yield_pct)} ÷ 4`
          : undefined
      case "insurer_interest":
        return v.insurer_interest !== undefined ? `interest and debt expense assumed at ${money(v.insurer_interest)}` : undefined
      case "pretax_income":
        return has(v, "underwriting_profit", "insurer_investment_income")
          ? `underwriting profit ${money(v.underwriting_profit)} + investment income ${money(v.insurer_investment_income)} + other revenue ${money(v.insurer_other_revenue)} − interest and debt expense ${money(v.insurer_interest)}`
          : undefined
      case "book_value_share":
        return v.equity !== undefined && v.shares ? `equity ${money(v.equity)} ÷ diluted shares ${money(v.shares)}` : undefined
      case "roe":
        return has(v, "net_income", "equity") && prior?.equity !== undefined
          ? `net income ${money(v.net_income)} × 4 ÷ average equity ${money((prior.equity + v.equity!) / 2)}`
          : undefined
      case "equity":
        return has(v, "net_income") && prior?.equity !== undefined
          ? `opening ${money(prior.equity)} + net income ${money(v.net_income)} − dividends ${money(v.s_dividends)} − buybacks ${money(v.s_buybacks)}`
          : undefined
      case "s_equity_open":
        return "the closing of the quarter before"
      case "s_dividends":
        return "the dividends assumption"
      case "s_buybacks":
        return "the buybacks assumption"
      case "s_equity_other":
        return "no other changes assumed"
      default:
        return undefined
    }
  },
  year: {
    sum: [...YEAR_SUM, "insurer_premiums", "insurer_investment_income", "insurer_claims", "insurer_expenses", "insurer_other_revenue", "s_dividends", "s_buybacks", "s_equity_other"],
    opening: ["s_equity_open"],
    closing: [...YEAR_CLOSE, "insurer_investments", "shares"],
    ratios(v, yearAgo) {
      if (v.insurer_premiums !== undefined && yearAgo?.insurer_premiums) v.premium_growth = v.insurer_premiums / yearAgo.insurer_premiums - 1
      underwriting(v)
      returns(v, yearAgo, 1)
    },
  },
  checks: [
    ["premium_growth_pct", "premium growth", 30],
    ["loss_ratio_pct", "loss ratio", 10],
    ["expense_ratio_pct", "expense ratio", 5],
    ["investment_yield_pct", "investment yield", 2],
  ],
  warnings({ quarters }) {
    return quarters.flatMap(({ label, v }) =>
      v.combined_ratio !== undefined && v.combined_ratio > 1 ? [`${label} combined ratio of ${pct(v.combined_ratio * 100)} means underwriting loses money: claims and expenses are more than premiums.`] : [],
    )
  },
  valuation: [
    peMethod,
    {
      key: "pb",
      label: "Price / book",
      multiple: { driver: "pb_multiple", label: "P/B multiple", range: [0.1, 20] },
      apply({ latest }) {
        const book = latest.book_value_share
        if (book === undefined || book <= 0) return undefined
        return {
          basis: `book a share, latest reported: ${eps(book)}`,
          amountLabel: "book a share",
          amount: book,
          amountText: (e) => eps(e),
          perShare: (multiple, e) => e * multiple,
        }
      },
    },
  ],
  lastQuarter: ["insurer_premiums", "loss_ratio", "combined_ratio", "eps", "book_value_share"],
  focus: "combined_ratio",
}

/** Loss, expense and combined ratios, and underwriting profit, from the premiums, claims and expenses a period has. */
function underwriting(v: Values) {
  const premiums = v.insurer_premiums
  if (!premiums) return
  if (v.insurer_claims !== undefined) v.loss_ratio = v.insurer_claims / premiums
  if (v.insurer_expenses !== undefined) v.expense_ratio = v.insurer_expenses / premiums
  if (!has(v, "insurer_claims", "insurer_expenses")) return
  v.combined_ratio = (v.insurer_claims! + v.insurer_expenses!) / premiums
  v.underwriting_profit = premiums - v.insurer_claims! - v.insurer_expenses!
}

/** Book value a share, and return on equity over the average equity, with `before` the quarter or year before. */
function returns(v: Values, before: Values | undefined, perYear: number) {
  // A fourth quarter files no share count of its own: the quarter before's stands in for a per-share balance.
  const shares = v.shares ?? before?.shares
  if (v.equity !== undefined && shares) v.book_value_share = v.equity / shares
  if (v.net_income === undefined || v.equity === undefined || before?.equity === undefined) return
  v.roe = (v.net_income * perYear) / ((before.equity + v.equity) / 2)
}
