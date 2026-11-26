import type { PackDefinition, Values } from "./types"
import { earnings, eps, has, historyOfEarnings, money, peMethod, pct, scale, SHARED_DRIVERS, sharedFormula } from "./shared"

/**
 * The bank pack: net interest on assets, fees on top, less expenses and the credit provision. A bank is valued on
 * its tangible book, so price over tangible book sits beside P/E.
 */
export const bank: PackDefinition = {
  id: "bank",
  label: "Bank model",
  about: "Net interest margin on assets, fee income, the efficiency ratio, credit provisions and loan growth, with tangible book and its return.",
  sic: [
    [6020, 6036],
    [6111, 6199],
    [6211, 6211],
  ],
  tickers: [],
  lines: {
    bank_net_interest_income: ["Net interest income", "flow", ["InterestIncomeExpenseNet"]],
    bank_noninterest_income: ["Noninterest income", "flow", ["NoninterestIncome"]],
    bank_noninterest_expense: ["Noninterest expense", "flow", ["NoninterestExpense"]],
    bank_provision: ["Credit provision", "flow", ["ProvisionForLoanLeaseAndOtherLosses", "ProvisionForLoanAndLeaseLosses", "ProvisionForLoanLossesExpensed", "FinancingReceivableExcludingAccruedInterestCreditLossExpenseReversal"]],
    bank_loans: ["Loans", "balance", ["FinancingReceivableExcludingAccruedInterestAfterAllowanceForCreditLoss", "LoansAndLeasesReceivableNetReportedAmount", "LoansAndLeasesReceivableNetOfDeferredIncome"]],
    bank_deposits: ["Deposits", "balance", ["Deposits"]],
    bank_goodwill: ["Goodwill", "balance", ["Goodwill"]],
    bank_intangibles: ["Other intangible assets", "balance", ["IntangibleAssetsNetExcludingGoodwill"]],
    bank_preferred_stock: ["Preferred stock", "balance", ["PreferredStockIncludingAdditionalPaidInCapitalNetOfDiscount", "PreferredStockIncludingAdditionalPaidInCapital", "PreferredStockValueOutstanding"]],
    bank_preferred_dividends: ["Preferred dividends", "flow", ["PreferredStockDividendsIncomeStatementImpact", "DividendsPreferredStock", "DividendsPreferredStockCash"]],
  },
  drivers: {
    asset_growth_pct: { label: "Total assets growth, a year on year", unit: "pct", need: "required", range: [-90, 500] },
    nim_pct: { label: "Net interest margin, a year", unit: "pct", need: "required", range: [0, 15] },
    fee_growth_pct: { label: "Fee income growth, a year on year", unit: "pct", need: "required", range: [-90, 500] },
    efficiency_ratio_pct: { label: "Efficiency ratio (expenses / revenue)", unit: "pct", need: "required", range: [0, 200] },
    loan_growth_pct: { label: "Loan growth, a year on year", unit: "pct", need: "required", range: [-90, 500] },
    provision_rate_pct: { label: "Credit provision, % of loans a year", unit: "pct", need: "required", range: [0, 20] },
    deposit_growth_pct: { label: "Deposit growth, a year on year", unit: "pct", need: "optional", range: [-90, 500] },
    preferred_dividends_bn: { label: "Preferred dividends", unit: "bn", need: 0, range: (latest) => (latest.revenue === undefined ? [0, 1000] : [0, latest.revenue / 1e9]) },
    dividends_bn: { label: "Common dividends paid", unit: "bn", need: 0, range: (latest) => (latest.revenue === undefined ? [0, 1000] : [0, latest.revenue / 1e9]) },
    buybacks_bn: { label: "Buybacks", unit: "bn", need: 0, range: (latest) => (latest.revenue === undefined ? [0, 1000] : [0, latest.revenue / 1e9]) },
    ...SHARED_DRIVERS,
  },
  reported(v, { yearAgo, prior, perYear }) {
    // A bank that does not report total revenue: net interest income and fee income make it.
    if (v.revenue === undefined && has(v, "bank_net_interest_income", "bank_noninterest_income")) v.revenue = v.bank_net_interest_income! + v.bank_noninterest_income!
    ratiosOf(v, { yearAgo, prior, perYear })
    v.preferred_dividends_bn = scale(v.bank_preferred_dividends, 1e-9)
    v.dividends_bn = scale(v.dividends, 1e-9)
    v.buybacks_bn = scale(v.buybacks, 1e-9)
    historyOfEarnings(v)
    v.s_equity_open = prior?.equity
  },
  forecast(v, { at, yearAgo, prior }) {
    const assetGrowth = at("asset_growth_pct")
    if (assetGrowth !== undefined && yearAgo?.assets !== undefined) v.assets = yearAgo.assets * (1 + assetGrowth / 100)
    const nim = at("nim_pct")
    if (nim !== undefined && v.assets !== undefined && prior?.assets !== undefined) v.bank_net_interest_income = (((prior.assets + v.assets) / 2) * (nim / 100)) / 4
    const feeGrowth = at("fee_growth_pct")
    if (feeGrowth !== undefined && yearAgo?.bank_noninterest_income !== undefined) v.bank_noninterest_income = yearAgo.bank_noninterest_income * (1 + feeGrowth / 100)
    if (v.bank_net_interest_income !== undefined && v.bank_noninterest_income !== undefined) v.revenue = v.bank_net_interest_income + v.bank_noninterest_income
    const efficiency = at("efficiency_ratio_pct")
    if (efficiency !== undefined && v.revenue !== undefined) v.bank_noninterest_expense = (v.revenue * efficiency) / 100
    const loanGrowth = at("loan_growth_pct")
    if (loanGrowth !== undefined && yearAgo?.bank_loans !== undefined) v.bank_loans = yearAgo.bank_loans * (1 + loanGrowth / 100)
    const depositGrowth = at("deposit_growth_pct")
    if (depositGrowth !== undefined && yearAgo?.bank_deposits !== undefined) v.bank_deposits = yearAgo.bank_deposits * (1 + depositGrowth / 100)
    const provisionRate = at("provision_rate_pct")
    if (provisionRate !== undefined && v.bank_loans !== undefined) v.bank_provision = (v.bank_loans * provisionRate) / 100 / 4
    if (v.revenue !== undefined && v.bank_noninterest_expense !== undefined && v.bank_provision !== undefined) v.pretax_income = v.revenue - v.bank_noninterest_expense - v.bank_provision
    const preferred = (at("preferred_dividends_bn") ?? 0) * 1e9
    const dividends = (at("dividends_bn") ?? 0) * 1e9
    const buybacks = (at("buybacks_bn") ?? 0) * 1e9
    v.bank_preferred_dividends = preferred
    v.dividends = dividends
    v.buybacks = buybacks
    // Earnings per share are to common holders, so the preferred dividends come off net income first.
    earnings(v, at, preferred)
    if (prior?.equity !== undefined && v.net_income !== undefined) v.equity = prior.equity + v.net_income - preferred - dividends - buybacks
    v.s_equity_open = prior?.equity
    // Goodwill, other intangibles and preferred stock are held at the quarter before's figures.
    v.bank_goodwill = prior?.bank_goodwill
    v.bank_intangibles = prior?.bank_intangibles
    v.bank_preferred_stock = prior?.bank_preferred_stock
    ratiosOf(v, { yearAgo, prior, perYear: 4 })
  },
  summary: [
    { key: "assets", label: "Total assets", unit: "bn" },
    { key: "bank_loans", label: "Loans", unit: "bn" },
    { key: "bank_deposits", label: "Deposits", unit: "bn" },
    { key: "bank_net_interest_income", label: "Net interest income", unit: "bn" },
    { key: "nim_pct", label: "Net interest margin", unit: "pct" },
    { key: "bank_noninterest_income", label: "Fee income", unit: "bn" },
    { key: "revenue", label: "Revenue", unit: "bn" },
    { key: "efficiency_ratio_pct", label: "Efficiency ratio", unit: "pct" },
    { key: "bank_provision", label: "Credit provision", unit: "bn" },
    { key: "eps", label: "EPS, GAAP", unit: "eps" },
    { key: "eps_adjusted", label: "EPS, adjusted", unit: "eps" },
    { key: "tangible_book_share", label: "Tangible book a share", unit: "eps" },
    { key: "return_on_tangible_equity", label: "Return on tang. eq.", unit: "pct" },
  ],
  schedules: [
    { section: "BALANCE SHEET", key: "assets", label: "Total assets", unit: "bn" },
    { section: "BALANCE SHEET", key: "bank_loans", label: "Loans", unit: "bn" },
    { section: "BALANCE SHEET", key: "bank_deposits", label: "Deposits", unit: "bn" },
    { section: "INCOME", key: "bank_net_interest_income", label: "Net interest income", unit: "bn" },
    { section: "INCOME", key: "bank_noninterest_income", label: "Fee income", unit: "bn" },
    { section: "INCOME", key: "bank_noninterest_expense", label: "Noninterest expense", unit: "bn" },
    { section: "INCOME", key: "bank_provision", label: "Credit provision", unit: "bn" },
    { section: "INCOME", key: "pretax_income", label: "Pretax income", unit: "bn" },
    { section: "EQUITY", key: "s_equity_open", label: "Opening", unit: "bn" },
    { section: "EQUITY", key: "net_income", label: "Net income", unit: "bn" },
    { section: "EQUITY", key: "bank_preferred_dividends", label: "Preferred dividends", unit: "bn" },
    { section: "EQUITY", key: "dividends", label: "Dividends", unit: "bn" },
    { section: "EQUITY", key: "buybacks", label: "Buybacks", unit: "bn" },
    { section: "EQUITY", key: "equity", label: "Closing", unit: "bn" },
    { section: "TANGIBLE BOOK", key: "equity", label: "Equity", unit: "bn" },
    { section: "TANGIBLE BOOK", key: "bank_goodwill", label: "Goodwill", unit: "bn" },
    { section: "TANGIBLE BOOK", key: "bank_intangibles", label: "Other intangible assets", unit: "bn" },
    { section: "TANGIBLE BOOK", key: "bank_preferred_stock", label: "Preferred stock", unit: "bn" },
    { section: "TANGIBLE BOOK", key: "tangible_book", label: "Tangible book", unit: "bn" },
    { section: "TANGIBLE BOOK", key: "tangible_book_share", label: "Tangible book a share", unit: "eps" },
  ],
  rests: {
    assets: ["asset_growth_pct"],
    bank_net_interest_income: ["nim_pct", "asset_growth_pct"],
    bank_noninterest_income: ["fee_growth_pct"],
    revenue: ["nim_pct", "fee_growth_pct", "asset_growth_pct"],
    bank_noninterest_expense: ["efficiency_ratio_pct", "nim_pct", "fee_growth_pct", "asset_growth_pct"],
    bank_loans: ["loan_growth_pct"],
    bank_deposits: ["deposit_growth_pct"],
    bank_provision: ["provision_rate_pct", "loan_growth_pct"],
    pretax_income: ["provision_rate_pct", "efficiency_ratio_pct", "nim_pct", "fee_growth_pct"],
    tax: ["tax_rate_pct"],
    net_income: ["tax_rate_pct"],
    eps: ["diluted_shares_bn", "preferred_dividends_bn", "tax_rate_pct"],
    eps_adjusted: ["eps_adjustment"],
    bank_preferred_dividends: ["preferred_dividends_bn"],
    dividends: ["dividends_bn"],
    buybacks: ["buybacks_bn"],
    equity: ["preferred_dividends_bn", "dividends_bn", "buybacks_bn"],
    tangible_book: ["preferred_dividends_bn", "dividends_bn", "buybacks_bn"],
    tangible_book_share: ["diluted_shares_bn", "preferred_dividends_bn", "dividends_bn", "buybacks_bn"],
    return_on_tangible_equity: ["nim_pct", "efficiency_ratio_pct", "provision_rate_pct", "tax_rate_pct", "preferred_dividends_bn", "dividends_bn", "buybacks_bn"],
    shares: ["diluted_shares_bn"],
  },
  formula(row, { v, yearAgo, prior }) {
    switch (row) {
      case "assets":
        return yearAgo?.assets !== undefined && v.asset_growth_pct !== undefined ? `a year earlier ${money(yearAgo.assets)} × (1 + growth ${pct(v.asset_growth_pct)})` : undefined
      case "bank_net_interest_income":
        return prior?.assets !== undefined && v.assets !== undefined && v.nim_pct !== undefined ? `average assets ${money((prior.assets + v.assets) / 2)} × margin ${pct(v.nim_pct)} ÷ 4` : undefined
      case "bank_noninterest_income":
        return yearAgo?.bank_noninterest_income !== undefined && v.fee_growth_pct !== undefined
          ? `a year earlier ${money(yearAgo.bank_noninterest_income)} × (1 + growth ${pct(v.fee_growth_pct)})`
          : undefined
      case "revenue":
        return v.bank_net_interest_income !== undefined && v.bank_noninterest_income !== undefined
          ? `net interest income ${money(v.bank_net_interest_income)} + fee income ${money(v.bank_noninterest_income)}`
          : undefined
      case "bank_noninterest_expense":
        return v.revenue !== undefined && v.efficiency_ratio_pct !== undefined ? `revenue ${money(v.revenue)} × efficiency ratio ${pct(v.efficiency_ratio_pct)}` : undefined
      case "bank_loans":
        return yearAgo?.bank_loans !== undefined && v.loan_growth_pct !== undefined ? `a year earlier ${money(yearAgo.bank_loans)} × (1 + growth ${pct(v.loan_growth_pct)})` : undefined
      case "bank_deposits":
        return yearAgo?.bank_deposits !== undefined && v.deposit_growth_pct !== undefined
          ? `a year earlier ${money(yearAgo.bank_deposits)} × (1 + growth ${pct(v.deposit_growth_pct)})`
          : undefined
      case "bank_provision":
        return v.bank_loans !== undefined && v.provision_rate_pct !== undefined ? `loans ${money(v.bank_loans)} × provision rate ${pct(v.provision_rate_pct)} ÷ 4` : undefined
      case "pretax_income":
        return v.revenue !== undefined && v.bank_noninterest_expense !== undefined && v.bank_provision !== undefined
          ? `revenue ${money(v.revenue)} − expenses ${money(v.bank_noninterest_expense)} − provision ${money(v.bank_provision)}`
          : undefined
      case "eps":
        return v.net_income !== undefined && v.bank_preferred_dividends !== undefined && v.shares
          ? `net income ${money(v.net_income)} − preferred dividends ${money(v.bank_preferred_dividends)} ÷ diluted shares ${money(v.shares)}`
          : undefined
      case "equity":
        return prior?.equity !== undefined && v.net_income !== undefined && v.bank_preferred_dividends !== undefined && v.dividends !== undefined && v.buybacks !== undefined
          ? `opening ${money(prior.equity)} + net income ${money(v.net_income)} − preferred ${money(v.bank_preferred_dividends)} − dividends ${money(v.dividends)} − buybacks ${money(v.buybacks)}`
          : undefined
      case "s_equity_open":
        return "the closing of the quarter before"
      case "bank_goodwill":
      case "bank_intangibles":
      case "bank_preferred_stock": {
        const held = prior?.[row]
        return held === undefined ? undefined : `held at the quarter before's ${money(held)}`
      }
      case "tangible_book":
        return v.equity !== undefined && v.bank_goodwill !== undefined
          ? `equity ${money(v.equity)} − goodwill ${money(v.bank_goodwill)} − other intangibles ${money(v.bank_intangibles ?? 0)} − preferred ${money(v.bank_preferred_held ?? 0)}`
          : undefined
      case "tangible_book_share":
        return v.tangible_book !== undefined && v.shares ? `tangible book ${money(v.tangible_book)} ÷ diluted shares ${money(v.shares)}` : undefined
      case "return_on_tangible_equity":
        return prior?.tangible_book !== undefined && v.tangible_book !== undefined && v.net_income !== undefined && v.bank_preferred_dividends !== undefined
          ? `net income ${money(v.net_income)} − preferred ${money(v.bank_preferred_dividends)}, × 4, ÷ average tangible book ${money((prior.tangible_book + v.tangible_book) / 2)}`
          : undefined
      default:
        return sharedFormula(row, v)
    }
  },
  year: {
    sum: ["revenue", "bank_net_interest_income", "bank_noninterest_income", "bank_noninterest_expense", "bank_provision", "pretax_income", "tax", "net_income", "eps", "eps_adjusted", "bank_preferred_dividends", "dividends", "buybacks"],
    opening: ["s_equity_open"],
    closing: ["assets", "bank_loans", "bank_deposits", "equity", "bank_goodwill", "bank_intangibles", "bank_preferred_stock", "bank_preferred_held", "shares"],
    ratios(v, yearAgo) {
      ratiosOf(v, { yearAgo, prior: yearAgo, perYear: 1 })
    },
  },
  checks: [
    ["asset_growth_pct", "asset growth", 15],
    ["nim_pct", "net interest margin", 0.5],
    ["efficiency_ratio_pct", "efficiency ratio", 8],
    ["provision_rate_pct", "credit provision rate", 0.5],
    ["loan_growth_pct", "loan growth", 15],
  ],
  valuation: [
    peMethod,
    {
      key: "ptbv",
      label: "Price / tangible book",
      multiple: { driver: "ptbv_multiple", label: "P/TBV multiple", range: [0.1, 20] },
      apply({ latest }) {
        const bookShare = latest.tangible_book_share
        if (bookShare === undefined || bookShare <= 0) return undefined
        return {
          basis: `tangible book a share, latest reported: ${eps(bookShare)}`,
          amountLabel: "tangible book a share",
          amount: bookShare,
          amountText: (e) => eps(e),
          perShare: (multiple, e) => e * multiple,
        }
      },
    },
  ],
  note(row, v) {
    if (!["tangible_book", "tangible_book_share", "return_on_tangible_equity"].includes(row)) return undefined
    const parts = [
      ...(v.bank_intangibles === undefined ? ["Other intangible assets are not filed and count as none."] : []),
      ...(v.bank_preferred_stock !== undefined
        ? []
        : [v.bank_preferred_held === undefined ? "No preferred stock is filed, so none is taken off." : "Preferred stock is not filed for this period: the last filed figure is used."]),
    ]
    return parts.length ? parts.join(" ") : undefined
  },
  lastQuarter: ["revenue", "nim_pct", "efficiency_ratio_pct", "eps", "tangible_book_share"],
  focus: "tangible_book_share",
}

/**
 * The ratios a bank is read by, the same for a quarter (perYear 4) and a fiscal year (perYear 1): margin on average
 * assets, the efficiency ratio, the provision on loans, growth a year on year, tangible book and its return.
 */
function ratiosOf(v: Values, { yearAgo, prior, perYear }: { yearAgo?: Values; prior?: Values; perYear: number }) {
  if (v.assets !== undefined && yearAgo?.assets) v.asset_growth_pct = (v.assets / yearAgo.assets - 1) * 100
  if (v.bank_loans !== undefined && yearAgo?.bank_loans) v.loan_growth_pct = (v.bank_loans / yearAgo.bank_loans - 1) * 100
  if (v.bank_deposits !== undefined && yearAgo?.bank_deposits) v.deposit_growth_pct = (v.bank_deposits / yearAgo.bank_deposits - 1) * 100
  if (v.bank_noninterest_income !== undefined && yearAgo?.bank_noninterest_income) v.fee_growth_pct = (v.bank_noninterest_income / yearAgo.bank_noninterest_income - 1) * 100
  if (v.bank_net_interest_income !== undefined && v.assets !== undefined && prior?.assets !== undefined)
    v.nim_pct = ((v.bank_net_interest_income * perYear) / ((prior.assets + v.assets) / 2)) * 100
  if (v.bank_noninterest_expense !== undefined && v.revenue) v.efficiency_ratio_pct = (v.bank_noninterest_expense / v.revenue) * 100
  if (v.bank_provision !== undefined && v.bank_loans) v.provision_rate_pct = ((v.bank_provision * perYear) / v.bank_loans) * 100
  // Some banks file no other intangibles apart, and some skip preferred stock in a quarter: the first count as
  // none, the second as what was last filed.
  v.bank_preferred_held = v.bank_preferred_stock ?? prior?.bank_preferred_held
  if (has(v, "equity", "bank_goodwill")) v.tangible_book = v.equity! - v.bank_goodwill! - (v.bank_intangibles ?? 0) - (v.bank_preferred_held ?? 0)
  // A fourth quarter files no share count of its own: the quarter before's stands in for a per-share balance.
  const shares = v.shares ?? prior?.shares
  if (v.tangible_book !== undefined && shares) v.tangible_book_share = v.tangible_book / shares
  if (has(v, "net_income", "bank_preferred_dividends") && prior?.tangible_book !== undefined && v.tangible_book !== undefined)
    v.return_on_tangible_equity = ((v.net_income! - v.bank_preferred_dividends!) * perYear) / ((prior.tangible_book + v.tangible_book) / 2)
}
