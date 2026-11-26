# Share one spine, swap the engines

Build one base model as a fixed **spine** (periods, as-reported statements, share count, guidance, valuation, checks and change log) and let each company category plug in its own **engine**, meaning the drivers, schedules, metrics and valuation method that turn business activity into earnings. A base model with extra metrics bolted on fails for banks, insurers, REITs and pre-revenue biotech, because their economics replace revenue, working capital or EBITDA outright. The public record shows a consistent analyst pattern: company-specific drivers feed linked statements, which feed valuation, with actuals, estimates, GAAP and adjusted figures kept distinct. Data vendors standardize identifiers, periods and consensus statistics, while segments and operating metrics stay company-specific. Free SEC data covers the consolidated spine, but most sector metrics have to be parsed from filings and earnings releases, and the research found no free consensus source. For an AI-drafted model that users chat with, every number therefore needs a source, an author and a version, and every update should arrive as a reviewable change. Two limits apply throughout: no real bank or buy-side template was found, and most sector formulas below are standard convention that was not checked against a source.

## Analyst models run from company drivers to checked statements

No public source gives a canonical bank tab order, and broker templates are proprietary. The best visible proxies are training material, a modelling standard and one vendor whose product is the analyst model itself. **Canalyst, now part of AlphaSense, uses a front page, a main model tab, a guidance tab, a one-page summary that only links back to the model, and an update log**, with optional tabs for supplemental data and drivers ([AlphaSense help](https://help.alpha-sense.com/en/articles/10384037-canalyst-models)). On its model tab, segments, operating metrics and margins sit at the top, followed by the three statements as the company reports them. Some models add stock compensation, dilutive securities, credit and guidance analysis sections.

The calculation chain is more settled than the layout. Revenue is forecast first, then expenses down to earnings per share. The balance sheet follows mainly from income statement assumptions and roll-forward schedules, and **the cash flow statement is derived from balance sheet changes, never forecast independently**, with cash and a revolving credit line absorbing any surplus or shortfall ([Wall Street Prep](https://www.wallstreetprep.com/knowledge/build-integrated-3-statement-financial-model/)). Transaction-oriented training adds debt tranches, cash sweeps, tax losses and diluted shares as separate schedules ([Macabacus](https://macabacus.com/operating-model/introduction)).

What analysts spend judgment on is the drivers. The CFA Institute's forecasting reading covers revenue, operating expenses, working capital, capital investment, capital structure and scenarios. It describes top-down drivers (economic growth, market size and share) and bottom-up ones (volume and price, segment, capacity, returns), supported by **four forecasting approaches: historical results, base rates and convergence, management guidance, and analyst discretion** ([CFA Institute](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/company-analysis-forecasting)). Visible Alpha's product, built from full sell-side working models, extracts assumptions by product, segment, geography and business driver, which shows where sell-side detail concentrates ([S&P Global](https://www.spglobal.com/market-intelligence/en/solutions/visible-alpha)). The research found nothing that describes how buy-side models differ. The CFA reading says only that forecast horizon depends on strategy, cyclicality, company factors and employer preference.

### Columns separate time, certainty and accounting basis

Equity research models are quarterly as well as annual, with **at least three years of history, and a discounted cash flow needs at least five explicit forecast years** ([Wall Street Prep](https://www.wallstreetprep.com/knowledge/build-integrated-3-statement-financial-model/)). Canalyst carries history to 2009 where available, forecasts five fiscal years, and draws a vertical line between actuals and forecasts ([AlphaSense help](https://help.alpha-sense.com/en/articles/10384037-canalyst-models)). Practice differs on arrangement: Wall Street Prep builds quarters and rolls them into annual figures on separate sheets ([best practices](https://www.wallstreetprep.com/knowledge/financial-modeling-best-practices-and-conventions/)), while Canalyst offers interleaved annual columns. Comparing fiscal years across companies requires calendarisation, which weights adjacent years by month: a September year-end company earning $80 million and then $100 million shows $85 million on a calendar basis ([Wall Street Prep](https://wallstreetprep.com/knowledge/calendarization)).

Accounting basis matters as much as period. Companies must reconcile public non-GAAP measures to the nearest GAAP measure ([Deloitte](https://dart.deloitte.com/USDART/home/accounting/sec/sec-reporting-interpretations-manual/roadmap-non-gaap-financial-measures/chapter-3-disclosures-about-non-gaap/3-2-reconciliation-requirement)), and consensus is usually kept on an adjusted basis. LSEG's I/B/E/S restates reported results onto the basis most contributing analysts use, and keeps separate comparable, restated and go-forward actuals ([LSEG](https://www.lseg.com/en/data-catalogue/company-data/ibes-estimates/actuals)). **A single "EPS" cell is therefore ambiguous**, and comparing a GAAP actual with an adjusted estimate produces a false surprise.

### Valuation and variance close the loop

The default toolkit is a **discounted cash flow, forward multiples and, for multi-segment companies, a sum of the parts**. The standard cash flow method projects five to ten years, sets terminal value by perpetual growth (typically 1% to 3%) or an exit multiple, subtracts net debt and noncontrolling interest, divides by diluted shares and shows sensitivities ([Wall Street Prep](https://wallstreetprep.com/knowledge/walk-me-through-dcf)). The bridge needs consistency: a liability belongs in net debt only if its expense is not already deducted in operating profit ([Macabacus](https://macabacus.com/valuation/dcf-enterprise-equity-values)). A sum of the parts values each segment on its own multiple, then adjusts for corporate overhead and net debt ([Macabacus](https://macabacus.com/valuation/sum-of-the-parts)).

The other output analysts watch is the gap between their numbers, the market's and what the company reports. Bloomberg's headline EPS consensus is a mean of adjusted sell-side estimates with a companion estimate count ([WU Vienna manual](https://library.wu.ac.at/bib/fit4research/wp-content/uploads/2024/02/Forecasts_manuals_Bloomberg.pdf)). FactSet measures surprise against the last consensus before the event ([schema mirror](https://apis.io/schemas/factset/factset-estimates-surprise/)) and dates point-in-time consensus without later revision ([FactSet](https://insight.factset.com/resources/at-a-glance-factset-estimates-point-in-time-consensus)). LSEG's StarMine goes further, reweighting toward recent and historically accurate analysts to predict surprises ([LSEG](https://www.lseg.com/en/data-analytics/financial-data/analytics/quantitative-analytics/starmine-smartestimates)).

## Vendors standardize the frame and preserve company detail

Vendors follow two philosophies, and a research tool needs both. The normalized approach makes companies comparable. S&P Capital IQ reclassifies accounting differences, converts currency, treats non-recurring items and standardizes industry metrics ([S&P methodology note](https://www.aaii.com/files/images/SandP-Standardization-Methdology.pdf)), while offering as-reported data as a linked product for drill-through ([S&P Marketplace](https://www.marketplace.spglobal.com/en/datasets/s-p-capital-iq-financials-%2810%29)). The as-reported approach, used by Canalyst, keeps each company's structure inside a uniform layout.

| Vendor | What it structures | Design lesson |
|---|---|---|
| Bloomberg | Point-in-time financials, estimates and guidance with 530+ fields, as-reported and trailing-year views, and fields aligned to consensus ([COFI](https://professional.bloomberg.com/products/data/enterprise-catalog/cofi/)); the MODL screen shows consensus down to segments and operating metrics ([Bloomberg](https://www.bloomberg.com/professional/insights/financial-services/five-tools-to-enhance-your-earnings-season-analysis/)) | Keep what was known when, and compare on matching definitions |
| Visible Alpha | Consensus on more than 1 million line items across 7,300+ companies, averaging 156 per company ([S&P Global](https://press.spglobal.com/2025-03-25-S-P-Global-Market-Intelligence-Launches-Visible-Alpha-on-S-P-Capital-IQ-Pro-Platform)) | Company-level detail runs far past the three statements |
| Capital IQ | Standardized and as-reported financials, linked | Store both layers and map between them |
| Canalyst | Uniform tabs, company-specific top section, merge tool for updates ([AlphaSense](https://help.alpha-sense.com/hc/en-us/articles/43681910370963-Updater-Tool)) | Updates must preserve user work |
| Daloopa | Inserts new data into the analyst's own model, with a source link on every point and checks for unit and sign errors ([Daloopa](https://daloopa.com/products/model-updates)) | Provenance and validation are product features |

The counts and speeds in this table are vendor claims, and Visible Alpha's own pages disagree on contributor numbers. Bloomberg's field-level layouts and industry metric lists sit behind the Terminal and were not verifiable, so nothing here supports copying "the Bloomberg template". The transferable design is a **two-layer model: each row keeps the company's label and hierarchy, plus an optional standard concept** such as revenue or capital expenditure. The model renders as reported, and peer comparison reads the standard layer.

## Forty categories rest on a handful of engines

The research covered about 40 distinct templates. Their differences collapse into a few reusable mechanics: units times price, a recurring base rolled forward (subscribers, recurring revenue, assets under management, members), backlog converted to revenue, balances times a spread, an asset base times a yield, and probability-weighted project values. **One block type, opening balance plus additions minus removals equals closing balance, appears almost everywhere**, from loans and reserves to backlog, store counts, rate base and biotech cash. Implement it once and most packs become configuration plus a modest set of formulas.

The tables below are working templates. Where the prose cites a definition it was sourced; the driver chains, metric lists and valuation defaults in the tables are analyst convention for a tool to treat as editable.

### Technology and consumer companies keep the three statements

| Pack (examples) | Forecast engine | Headline metrics | Usual valuation |
|---|---|---|---|
| Software (CRM, NOW, DDOG) | Recurring or usage revenue base; billings = revenue + change in deferred revenue | Recurring revenue, net retention, current remaining performance obligations, free cash flow margin, stock pay, growth plus margin ("Rule of 40") | EV/forward revenue, EV/free cash flow, P/E |
| Cloud and data centres (ORCL, CRWV, EQIX) | Powered capacity x revenue per megawatt, gated by backlog and funding | Backlog, active and contracted power, capex, leverage; REITs add adjusted funds from operations | Sum of parts, project cash flows, outer-year multiples |
| Semiconductors (NVDA, MU, AMAT) | Units or end markets x price; memory uses bits x price per bit | Gross margin, inventory days, utilisation, capex | Forward and through-cycle P/E |
| Hardware (AAPL, DELL, ANET) | Product units x price, plus services | Margin by stream, cash conversion cycle, backlog | P/E, free cash flow yield |
| Advertising (META, GOOGL, PINS) | Users x revenue per user, or impressions x price | Daily users, ad volume and price, expense and capex guides | P/E, EV/EBITDA |
| Marketplaces (UBER, ETSY, ABNB) | Customers x frequency x order value = bookings; x take rate | Gross bookings, take rate, EBITDA as % of bookings | EV/EBITDA, EV/free cash flow |
| Subscription media (NFLX, SPOT) | Paid members x monthly revenue, plus ads; content spend against amortisation | Margin, free cash flow, members where disclosed | P/E, EV/free cash flow |
| Telecom and cable (TMUS, VZ, CHTR) | Accounts x revenue per account, with churn | Net additions, churn, core EBITDA, capex, leverage | EV/EBITDA, free cash flow yield |
| Retail (WMT, COST, HD) | Comparable base x comparable growth, plus new stores and online | Traffic, ticket, margin, inventory turns | P/E, EV/EBITDA |
| Restaurants (MCD, CMG, DPZ) | Company units x average sales; franchise sales x royalty and rent | Same-store sales, unit growth, restaurant margin | EV/EBITDA, P/E |
| Consumer goods (PG, KO, PEP) | Prior sales x volume, price, mix, currency and deals | Organic growth, margin change, advertising, core EPS | P/E, EV/EBITDA |

Shared labels hide different definitions, so **a definition is data and belongs beside the value**. McDonald's comparable sales include franchised restaurants open at least 13 months ([McDonald's](https://www.sec.gov/Archives/edgar/data/63908/000006390826000080/exhibit991-9302026.htm)), while Walmart's use stores open 12 months ([Walmart](https://www.sec.gov/Archives/edgar/data/104169/000010416926000168/earningsreleasefy27q3.htm)). Free cash flow at Meta also deducts finance-lease principal ([Meta](https://www.sec.gov/Archives/edgar/data/1326801/000162828026066700/meta-09302026xexhibit991.htm)), and at Datadog it deducts capitalised software ([Datadog](https://www.sec.gov/Archives/edgar/data/1561550/000162828026069792/ex-991x20260930x8k.htm)). Disclosure also disappears: **Netflix stopped reporting quarterly subscribers in 2025** ([TechCentral](https://techcentral.co.za/netflix-to-stop-quarterly-subscribers/243198/)), and T-Mobile no longer breaks out phone additions ([T-Mobile](https://www.t-mobile.com/news/business/t-mobile-q3-2026-earnings)). Packs must tolerate retired rows.

Oracle shows how far an engine can diverge from its industry code. In the quarter ended August 2026, cloud infrastructure revenue rose 121% to $7.39 billion, capex reached $28.5 billion and free cash flow was **negative $5.4 billion** ([Oracle release](https://s23.q4cdn.com/440135859/files/content_files/1q27-pressrelease-September_FINAL.pdf)). That cash flow includes $11.4 billion of customer prepayments with a financing component; removing them gives about negative $16.8 billion. Remaining performance obligations were $664 billion, only about 13% due within 12 months, and **$288 billion of data-centre lease commitments were not yet on the balance sheet** ([10-Q](https://www.sec.gov/Archives/edgar/data/1341439/000119312526389274/orcl-20260831.htm)). Management's illustrative gigawatt in a leased building costs about $37 billion, yields about $16 billion of annual revenue once ramped, and earns about 35% gross margin ([Investor Day transcript](https://stockanalysis.com/stocks/orcl/transcripts/780561-investor-day-2026/)). A software template captures none of this. Oracle needs a capacity schedule, a backlog waterfall, a depreciation roll and a funding waterfall that tie together.

### Resource, industrial and health companies add physical and policy drivers

| Pack (examples) | Forecast engine | Headline metrics | Usual valuation |
|---|---|---|---|
| Oil and gas producers (EOG, DVN) | Volume x (benchmark + differential) + hedges, less per-barrel costs | Production, unit costs, EBITDAX (EBITDA before exploration), reserves, reinvestment rate | EV/EBITDAX, free cash flow yield, reserve value |
| Refiners and integrateds (VLO, XOM) | Throughput x margin per barrel, summed with other segments | Capture of benchmark margin, utilisation, cash flow | Mid-cycle EV/EBITDA, sum of parts |
| Midstream (EPD, KMI) | Volume x fee, plus project additions | Adjusted EBITDA, distributable cash flow, coverage, leverage | EV/EBITDA, cash flow yield |
| Metals and mining (FCX, NEM, NUE) | Ore x grade x recovery x payable share x price; steel uses tons x price | All-in sustaining cost, reserve life | Price to net asset value, EV/EBITDA |
| Chemicals (DOW, LIN, CF) | Price and volume bridge, or capacity x rate x feedstock spread | Spreads, operating rate, margin | Mid-cycle EV/EBITDA |
| Regulated utilities (DUK, SO) | Rate base x equity share x earned return, less parent costs | Rate base growth, cash flow to debt, share issuance | P/E, sum of parts, dividends |
| Power producers (VST, CEG) | Hedged and open generation margin + capacity + retail | Spark spread, hedge ratio, free cash flow per share | EV/EBITDA, free cash flow yield |
| Industrials (CAT, PH, ETN) | Volume, price, currency and deal bridge checked to backlog | Orders, book-to-bill, incremental margin | P/E, EV/EBITDA |
| Aerospace and defence (LMT, BA) | Backlog conversion or deliveries x price | Backlog, programme profit adjustments, pension effects, cash flow | Free cash flow yield |
| Airlines (DAL, UAL) | Seat miles x load x yield; unit cost with fuel separate | Unit revenue, unit cost excluding fuel | EV/EBITDAR (before aircraft rent), P/E |
| Autos (GM, F, TSLA) | Wholesales x revenue per unit; separate finance arm | Adjusted operating profit, auto cash flow, dealer supply | P/E, sum of parts |
| Homebuilders (DHI, LEN) | Communities x sales pace = orders; backlog closes at average price | Cancellations, gross margin, lot supply | Price/tangible book against return on equity |
| Large pharma (LLY, MRK) | Each product by region, with patent-expiry erosion and price resets | Product sales, adjusted EPS, expiry exposure | P/E, risk-adjusted pipeline value |
| Clinical biotech (VKTX, BEAM) | Cash burn and financing; each asset valued by probability | Cash runway, trial dates, diluted shares | Risk-adjusted net present value |
| Devices (SYK, BSX) | Franchise or procedures x share x price | Organic growth, margins | EV/EBITDA, P/E |
| Providers, labs, distributors (HCA, DGX) | Volume x revenue per unit | Equivalent admissions, labour ratio, EBITDA | EV/EBITDA, P/E |

These packs lean on outside series and company-specific definitions. Gold producers have an industry guide for all-in sustaining cost ([World Gold Council](https://www.gold.org/goldhub/research/guidance-note-non-gaap-metrics-%e2%80%93-all-sustaining-costs-and-all-costs)), but airline cost-excluding-fuel measures remove different items at [Southwest](https://www.southwestairlinesinvestorrelations.com/news-events/press-releases/detail/1914/) and in another [industry comparison](https://www.swapa.org/globalassets/external-assets/efa/2026.q1-industry-financials.pdf). One homebuilder's cancellation rate was **10.1% of opening backlog and 15.4% of gross orders** in the same quarter ([Taylor Morrison](https://www.fool.com/earnings/call-transcripts/2025/10/22/taylor-morrison-tmhc-q3-2025-earnings-transcript/)). Cyclicals need a normalised view: Micron's gross margin moved from 44.7% to 86.8% in a year ([Micron](https://www.sec.gov/Archives/edgar/data/723125/000072312526000018/a2026q4ex991-pressrelease.htm)), and a US Gulf Coast refining margin benchmark averaged about $71 a barrel in September 2026 ([RBN](https://rbnenergy.com/daily-posts/analyst-insight/usgc-crack-spread-turns-down-volume-after-september-rally)), a level that should not be treated as mid-cycle. In health care, patent cliffs dominate large pharma, with **about $400 billion of revenue at the 12 largest companies losing exclusivity during 2026-2032** ([Oliver Wyman](https://www.oliverwyman.com/our-expertise/perspectives/health/2026/jun/portfolio-discipline-the-key-to-pharma-growth.html)). Biotech probabilities need dated sources: a 2006-2015 study put approval odds from Phase I near 10% ([BIO](https://cdn.vanderbilt.edu/t2-main/medschool-prd/wp-content/uploads/sites/106/2025/05/BiomedtrackerPDF.pdf)), an old figure, and rates for individual diseases can differ from broader averages ([Nature Reviews](https://media.nature.com/original/magazine-assets/d41573-019-00124-6/d41573-019-00124-6.pdf)).

### Financials and real estate replace the operating model

| Pack (examples) | Forecast engine | Headline metrics | Usual valuation |
|---|---|---|---|
| Banks (JPM, USB, RF) | Balances x yields, less funding cost, plus fees, less expenses and credit provision | Net interest margin, efficiency, charge-offs, core capital ratio, return on tangible equity | Price/tangible book against that return, P/E |
| Card and consumer lenders (COF, SYF) | Bank engine plus purchase volume | Loan yield, delinquency, charge-offs | Price/tangible book, P/E |
| Fintech lenders (SOFI, AFRM) | Originations to loan roll-forward, spread, losses, sale gains | Volume, revenue after transaction costs, losses | P/E, price/book, revenue multiple early on |
| Property and casualty insurers (PGR, TRV) | Policies x premium to earned premium, loss and expense ratios, investment income, reserves | Combined ratio, catastrophe losses, reserve development | Price/book against return on equity, P/E |
| Life insurers (MET, PRU) | Segment account balances, spreads, fees, underwriting | Adjusted EPS, capital ratio, parent cash | P/E, price/book |
| Managed care (UNH, ELV) | Member months x premium, less medical costs | Medical care ratio, members, claims days | P/E |
| Traditional asset managers (BLK, TROW) | Assets rolled for flows and markets x fee rate | Net flows, fee rate, margin | P/E, EV/EBITDA |
| Alternative managers (BX, KKR) | Fundraising to fee-earning assets, plus performance income | Fee-related and distributable earnings | Sum of parts |
| Brokers (SCHW, IBKR) | Balances x rate, trades x price, asset fees | New client assets, daily trades, cash balances | P/E, price/tangible book |
| Exchanges (CME, CBOE) | Daily volume x days x rate per contract, plus data | Volume, rate per contract | P/E, EV/EBITDA |
| Payment networks (V, MA) | Volume and transactions x price, less client incentives | Volume growth, incentives, margin | P/E, free cash flow yield |
| Processors and wallets (PYPL) | Payment volume x take rate, less transaction costs and losses | Transaction margin dollars | P/E, EV/gross profit |
| Equity REITs (PLD, O, AMT) | Same-property income plus deals and development, less overhead and interest | Funds from operations (FFO), adjusted FFO, occupancy, net asset value | Price/adjusted FFO, net asset value |
| Mortgage REITs (AGNC, NLY) | Asset yield less funding cost and hedges | Book value per share, economic return | Price/book, dividend yield |

The substitutions are structural. A bank model starts from an average balance sheet and rates, rolls forward loans, credit allowance and regulatory capital, and normally forecasts no cash flow statement. Its mature price-to-book can be expressed as **(return on equity minus growth) divided by (cost of equity minus growth)** ([Damodaran](https://pages.stern.nyu.edu/~adamodar/pdfiles/valonlinetests/session17.pdf)). Property insurers run on earned premium and the combined ratio, which adds loss and expense ratios so that 96 means a 4% underwriting profit ([Progressive](https://s202.q4cdn.com/605347829/files/content_files/Interpreting-Monthly-Results-September-2026.pdf)); analysts often strip unrealised bond gains from book value and read price-to-book against return on equity ([Nissim](https://business.columbia.edu/sites/default/files-efs/imce-uploads/dnissim/publications/Doron%20Nissim%20-%20Relative%20Valuation%20of%20U.S.%20Insurance%20Companies%20published%20version.pdf)). Life insurers need adjusted earnings; at annuity writers, remeasuring certain guarantees can swing net income 10% to 25% between quarters ([American Academy of Actuaries](https://actuary.info/insights/ldti-year-three-earnings-volatility-life-actuaries)). REIT funds from operations removes real estate depreciation, property sale gains and related impairments, while **the industry body states there is no agreed definition of adjusted FFO** ([Nareit](https://www.reit.com/sites/default/files/2018-FFO-white-paper-%2811-27-18%29.pdf)). Visa's net revenue of $45.9 billion in fiscal 2026 came after $18.3 billion of client incentives, a line no generic revenue build would include ([Visa](https://www.sec.gov/Archives/edgar/data/0001403161/000140316126000126/q42026earningsrelease.htm)).

## The base model should fix the spine and swap the engine

This section is a design recommendation drawn from the evidence above. The section order puts a linked summary first for reading, while calculations flow from drivers downward.

| Order | Section | Contents | What a pack changes |
|---|---|---|---|
| 1 | Header | Ticker, SEC company number, fiscal year end, units, price and date, packs, version, last filing | Nothing |
| 2 | Summary | Links only: growth, margins, EBITDA, GAAP and adjusted EPS, free cash flow, net debt, multiples, target, variance | Headline rows |
| 3 | Drivers | Forecast inputs with method, reason, source and lock | Replaces |
| 4 | Operating metrics | Company metrics with their definitions | Replaces |
| 5 | Revenue and segment build | Drivers to revenue and segment profit, reconciled to the total | Replaces |
| 6 | Income statement | As reported, forecast to net income and EPS | Line structure |
| 7 | Adjustment bridge | GAAP to adjusted, item by item | Items, including FFO or distributable earnings |
| 8 | Balance sheet | As reported | Line structure |
| 9 | Cash flow | As reported, with the company's free cash flow definition | Banks keep history only |
| 10 | Schedules | Working capital, fixed and intangible assets, debt, tax | Replaces with loans, reserves, capacity or properties |
| 11 | Shares and capital | Buybacks, issuance, stock pay, dilution | Adds regulatory capital |
| 12 | Ratios | Growth, margins, returns, leverage, per share | Adds ratios |
| 13 | Guidance | Low, midpoint, high, period, issue date, source | Nothing |
| 14 | Consensus (optional) | Dated snapshots | Chooses fields |
| 15 | Valuation | Methods and weights, equity bridge, target, sensitivity | Chooses methods |
| 16 | Between-quarter indicators | Series with frequency, lag and licence | Replaces |
| 17 | Checks | Tie-outs and validation results | Adds checks |
| 18 | Change log | What changed, why, from which source | Nothing |

A **pack** is then a declared bundle: its drivers, the formulas linking them to earnings, replacement schedules, metric definitions, headline consensus fields, valuation methods, indicator feeds and checks. Conglomerates take one pack per segment and a sum of the parts, as Amazon, Alphabet, Disney or Comcast require. Companies that fit no pack get the general operating engine. A company-level override layer sits on top, because definitions and segments change.

### Rows, periods and cells carry the discipline

Store the model as structured records and render it as a grid. A flat spreadsheet of values cannot distinguish a filed number from the AI's guess.

| Record | Required fields |
|---|---|
| Row | Stable ID, section, order, unique company label, standard concept with ordered filing-tag fallbacks, unit, nature (flow, balance, ratio, per share, count), kind (input, calculation, link, check), historical formula, forecast formula, definition and its version |
| Period | Fiscal year and quarter, type (quarter, year, trailing, forward, calendar, stub), start, end, day count, status (actual, partial, estimate) |
| Cell | Row, period, basis (GAAP, company adjusted, analyst adjusted, consensus comparable), scenario, version, value, type (reported, derived, guidance, estimate, consensus), source reference, author, preliminary or filed, locked; forecast inputs add method and reason |

Reasonable display defaults are 8 to 12 historical quarters, 8 forecast quarters, three to five historical years and five forecast years, extended to ten for long cash flow valuations, with at least five years of history stored. These counts are a product choice. Show one base forecast, and keep scenarios as optional overlays on its drivers. Flows aggregate by summing, balances take the period end, and ratios and per-share figures are recomputed or taken as reported. US filings add traps: fourth quarters usually have to be derived as the full year less nine months, quarterly cash flows must be differenced from year-to-date figures, fourth-quarter EPS and share counts should be flagged if derived, and 52- or 53-week calendars require day counts.

Adopt the open FAST modelling standard for formulas: **one consistent formula across a row, no embedded constants, each quantity calculated once, balances built as roll-forwards, unique labelled units, and no intentional circularity** ([FAST 02c](https://www.stl-training.co.uk/download/forum/40296_FAST-Standard-02c-July-2019.pdf)). Wall Street Prep permits controlled circularity and prefers negative expenses ([best practices](https://www.wallstreetprep.com/knowledge/financial-modeling-best-practices-and-conventions/)). For software, FAST is the better fit: compute interest on opening balances, keep the dependency graph acyclic, store positive magnitudes with direction on the row, and apply display signs afterwards.

Default forecasting rules for the general engine can start from standard training practice ([balance sheet guide](https://www.wallstreetprep.com/knowledge/guide-balance-sheet-projections/), [debt schedule](https://www.wallstreetprep.com/knowledge/debt-schedule/)), adjusted where users reason differently.

| Item | Default |
|---|---|
| Segment revenue | Driver product, or same quarter last year x (1 + growth) |
| Costs | Margin or percentage of revenue, shown by line |
| Receivables, inventory, payables | Days on revenue (receivables) or cost of goods (the other two) |
| Fixed assets | Opening + capex - depreciation - disposals; capex from guidance or % of revenue |
| Goodwill and unexplained other items | Held flat |
| Debt | Maturity ladder with a stated refinancing assumption; cash or revolver balances the model |
| Retained earnings | Opening + net income - dividends |
| Diluted shares | Basic + options by the treasury stock method + dilutive convertibles ([Macabacus](https://macabacus.com/operating-model/fully-diluted-shares-outstanding)) |
| Unlevered free cash flow | Operating profit x (1 - tax rate) + depreciation and amortisation - capex - increase in working capital, with stock pay treated as a cost |

Blocking checks should cover balance sheet balance, cash tie-out, segments summing to the total, quarters summing to years, non-negative debt, and unit or sign anomalies. The cash plug makes a balanced sheet easy to fake, so a model also needs to flag implausible results, such as a surging revolver or margins far outside history.

## Filings feed the spine, and every update needs review

SEC data interfaces need no key and update within about a minute, with bulk files rebuilt nightly, but they **aggregate only standard-taxonomy facts that apply to the whole company** ([SEC](https://www.sec.gov/search-filings/edgar-application-programming-interfaces)). Segment, product and company-defined metrics fall outside them. Even basic lines vary: a scan of 62 example filers for this research found revenue split between two standard tags (38 and 25 filers) and capex likewise (48 and 11), as visible in per-company [fact files](https://data.sec.gov/api/xbrl/companyfacts/CIK0001341439.json). Spotify reports under international accounting tags. Each standard concept therefore needs an ordered fallback list and per-company verification.

| Source tier | Supplies | Reliability work |
|---|---|---|
| SEC fact interfaces | Consolidated statements | Tag mapping |
| [SEC statement and notes data sets](https://www.sec.gov/data-research/financial-statement-notes-data-sets) and filings | Segments, products, note detail | Dimension parsing |
| Earnings releases (8-K exhibits) | Adjusted figures, guidance, operating metrics | Text and table extraction |
| Agencies and company monthly releases | Bank, energy, enrollment, trial and industry series; some company volumes | Lag and definition matching |
| Licensed vendors | Consensus, scanner and device-tracker detail | Cost and redistribution terms |

Some sectors can be tracked between quarters. [Progressive](https://globenewswire.com/news-release/2026/11/18/3405621/0/en/progressive-reports-october-2026-results.html), [Schwab](https://pressroom.aboutschwab.com/press-releases/press-release/2026/Schwab-Reports-Monthly-Activity-Highlights-522f3351b/default.aspx) and [CME](https://www.cmegroup.com/media-room/press-releases/2026/11/03/cme_group_reportsrecordoctoberadvof30millioncontractsup15yearove.html) publish monthly operating data, and the [FDIC interface](https://api.fdic.gov/banks/docs/) supplies bank ratios, though for insured subsidiaries rather than the listed holding company. Without a licensed consensus feed, compare estimates with company guidance and label the column as guidance.

Template selection should run from a per-ticker override to the SEC industry code, then confirm against metric language in the latest release. Industry codes mislead on important names: [Oracle's filing record](https://data.sec.gov/submissions/CIK0001341439.json) places it in packaged software, the same code as CoreWeave, and the codes cannot separate equity from mortgage REITs or regulated from merchant power. The proprietary GICS classification is finer but licensed, and S&P and MSCI [consulted on changes](https://press.spglobal.com/2026-07-17-S-P-DOW-JONES-INDICES-AND-MSCI-ANNOUNCE-CONSULTATION-ON-POTENTIAL-CHANGES-TO-THE-GLOBAL-INDUSTRY-CLASSIFICATION-STANDARD-GICS-R) touching software, AI and fintech between July and October 2026, with results not found. Treat routing as a suggestion the user can see and change.

### Drafting and chat should obey the same rules

The AI's first draft should extract historical values with source references, never recall them, then compute historical drivers and propose forecast inputs, each tagged with one of the four forecasting approaches and a short reason. Chat edits should change drivers, definitions or adjustments and let formulas move the statements. An answer such as why EPS changed should trace to specific cells and apply driver changes one at a time to attribute the difference. User overrides stay locked until the user releases them.

Earnings updates follow a repeatable cycle. A published [model-update agent instruction](https://raw.githubusercontent.com/anthropics/financial-services/main/plugins/agent-plugins/earnings-reviewer/skills/model-update/SKILL.md), useful as an example and short of an industry standard, compares actuals with prior estimates, updates balance sheet and share data, revises current and next-year forecasts with reasons, and revalues. Canalyst's updater merges new filing data while preserving user inputs and offering line-by-line review ([AlphaSense](https://help.alpha-sense.com/hc/en-us/articles/43681910370963-Updater-Tool)). The tool should first freeze the current version and pre-release consensus. It should load the earnings release, furnished under [8-K Item 2.02](https://dart.deloitte.com/USDART/home/accounting/sec/sec-reporting-interpretations-manual/roadmap-non-gaap-financial-measures/chapter-3-disclosures-about-non-gaap/3-1-overview-general-requirements-regulation), as preliminary, run the checks, turn the period from estimate to actual while retaining the old estimate, and confirm against the 10-Q or 10-K later. Restatements create new versions of old values. Forecast changes arrive as a **proposed diff that the user accepts or rejects row by row**, ending in a variance table, old and new estimates, a valuation bridge and a log entry. Guidance changes, deals, user requests and monthly data enter through the same path.

## Conclusion

The hard part of this product is meaning rather than layout. Statement grids are well understood, but the same label changes definition between companies, adjusted and GAAP figures answer different questions, and disclosures vanish between quarters. A schema that treats definition, basis, source, author and version as first-class data handles all three, and it is also what lets users trust an AI that edits their model. Consensus is the input most likely to be missing, so the early product should be valuable on variance against guidance and against its own prior forecast.

Test the architecture on its hardest cases before widening coverage. A bank, a property insurer, a REIT, a clinical biotech and Oracle will break more assumptions than 20 software companies. For each, load several years of filings, require every historical total to tie, then replay one earnings release and inspect the diff. That exercise also closes the largest gaps here: tag coverage was only partly checked, many citations rest on search summaries rather than full page reads, sector formulas need validation against company definitions, no extraction accuracy was measured, and real sell-side and buy-side templates remain unseen. A few sample models from practising analysts would test the layout better than further public research.
