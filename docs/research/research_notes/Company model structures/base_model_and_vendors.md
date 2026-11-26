# Company model structures: the base model and vendor layouts (US-listed, as of November 2026)

Source tags: untagged citations were read on the cited page or its extracted text. `[snippet]` means the fact comes from a search-result summary, the page was not read, and the exact URL match is less certain. Vendor numbers are vendor claims. Everything under "Inferences" is synthesis or general modelling knowledge, not sourced fact.

## Q1. Standard layout of a sell-side / buy-side operating model: sections, order, links, line items, formulas

### Takeaway
The common spine is: company-specific drivers and segments, then income statement, balance sheet and cash flow, fed by roll-forward schedules (working capital, PP&E, intangibles, debt/interest, equity, shares), then ratios, guidance, valuation and a change log. No public source gives one canonical bank tab order, so the ordering below combines training material with one vendor's published layout (Canalyst).

### Cited Findings

**Published layouts**
- Canalyst models (now in AlphaSense) have these tabs: Front Page (last update date and reason, comments on splits and M&A; optional live price and consensus via third-party add-ins), Model (historicals plus placeholder estimates), Guidance, Summary (one page, only links back to Model), Update Log, optional non-standard tabs (Supplemental Data for historical segments/KPIs not used in forecasts; Exec Comp), and an optional separate Drivers worksheet — [AlphaSense help: Canalyst Models](https://help.alpha-sense.com/en/articles/10384037-canalyst-models)
- On the Canalyst Model tab, company-specific data (segments, operating metrics, margins) sits at the top, followed by the three statements as the company reports them; some models add stock-based compensation, potentially dilutive securities, credit analysis and guidance analysis sections — [AlphaSense help](https://help.alpha-sense.com/en/articles/10384037-canalyst-models)
- Canalyst Guidance tab fields per entry: forward-looking or historical flag, period, low/mid/high, absolute and relative differences against actual or estimate, issue date, source file link — [AlphaSense help](https://help.alpha-sense.com/en/articles/10384037-canalyst-models)
- Macabacus operating-model tutorial sequence: income statement projections, balance sheet projections, working capital, cash flow statement, debt characteristics, debt balances, revolver and cash sweep, interest and preferred dividends, PIK, equity investments, depreciation, taxable income, NOL, AMT, deferred taxes, fully diluted shares, common dividends, cash earnings, summary credit metrics. This is an article order, not necessarily a tab order (and it is transaction-model oriented) — [Macabacus](https://macabacus.com/operating-model/introduction)
- Wall Street Prep (WSP) favours one long sheet over many short ones (fewer cross-sheet linking errors), with a separation into assumptions, calculations and output — [WSP best practices](https://www.wallstreetprep.com/knowledge/financial-modeling-best-practices-and-conventions/)
- CFA Institute's forecasting reading covers revenue, operating expenses, working capital, capital investment, capital structure and scenarios — [CFA Institute, Company Analysis: Forecasting (2026)](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/company-analysis-forecasting)

**Statement linking**
- Revenue is forecast first, then expenses down to net income and EPS; the balance sheet is driven mainly by income statement assumptions with roll-forward schedules; the cash flow statement is not forecast independently but reconciles balance sheet changes, so every line should reference other parts of the model — [WSP 3-statement guide](https://www.wallstreetprep.com/knowledge/build-integrated-3-statement-financial-model/)
- Cash and a revolver are the plugs: a shortfall draws the revolver, a surplus builds cash; this creates circularity through interest. An imbalance usually comes from a sign error, broken link or hardcoded cash flow line — [WSP 3-statement guide](https://www.wallstreetprep.com/knowledge/build-integrated-3-statement-financial-model/)

**Line-item forecast methods (WSP balance sheet guide)** — all from [WSP balance sheet projections](https://www.wallstreetprep.com/knowledge/guide-balance-sheet-projections/)

| Line | Default method |
|---|---|
| Accounts receivable | grows with revenue; optional DSO override, DSO = AR / credit sales x days in period |
| Inventory | grows with COGS; optional turnover override (COGS / average inventory) |
| Prepaids | with SG&A if SG&A-related, else revenue |
| Accounts payable | with COGS if inventory-related, else revenue; optional payment-period override |
| Accrued expenses | with SG&A, else revenue |
| Deferred revenue | revenue growth rate |
| Taxes payable | tax expense growth rate |
| Other current assets/liabilities | with revenue, or held flat if non-operating |
| PP&E | BOP + capex - depreciation - asset sales = EOP; capex from guidance or % of sales; depreciation as % of capex or waterfall; asset sales zero unless guided |
| Intangibles | BOP + purchases - amortization = EOP; amortization from 10-K schedule |
| Goodwill | held flat |
| Deferred tax assets / liabilities | with revenue, or held flat |
| Other non-current | held flat |
| Long-term debt | held flat or grown with net income (refinancing assumed) |
| Revolver | plug, computed after the cash flow statement |
| Cash | plug |
| Common stock + APIC | increased by stock-based compensation (SBC as % of revenue or opex); no new issuance unless justified |
| Treasury stock | buybacks at historical cash flow levels unless guided |
| Retained earnings | BOP + net income - dividends = EOP; historical payout ratio |
| OCI | held at last balance |

**Debt and interest** — [WSP debt schedule](https://www.wallstreetprep.com/knowledge/debt-schedule/)
- One block per tranche: beginning balance, mandatory repayment, optional repayment (sweep), ending balance; total debt sums tranches; interest is computed per tranche.
- Mandatory repayment = MIN(original principal x amortization %, outstanding principal); ending balance floored at zero.
- Cash sweep is a percentage of cash available for optional paydown, capped at the remaining balance; negative free cash flow after mandatory repayment draws the revolver, and optional repayment goes to the revolver first.
- Interest = rate x average of beginning and ending balance; floating = MAX(base rate, floor) + spread. A "Circ" toggle (1 = average balance, 0 = interest zeroed) breaks the circular loop.

**Working capital and shares**
- Net working capital = non-cash current assets minus non-debt current liabilities; Macabacus projects AR as % of sales and inventory and AP as % of COGS, with days metrics imputed (or inventory days as the input and the ratio imputed) — [Macabacus working capital](https://macabacus.com/operating-model/working-capital)
- Fully diluted shares = basic + net shares from in-the-money options + dilutive convertibles. Treasury stock method: proceeds = options x strike; repurchased = proceeds / share price; net new = options - repurchased. Convertible debt adds back interest x (1 - tax rate) to the EPS numerator; convertible preferred adds back dividends with no tax effect; include only if dilutive — [Macabacus diluted shares](https://macabacus.com/operating-model/fully-diluted-shares-outstanding)

### Inferences

Proposed section order for the base model (calculation flows top to bottom; each is a `section` value in the table):

0. `meta` : ticker, CIK, fiscal year end, currency, units, price, price date, model version, last filing ingested.
1. `summary` (links only): revenue, growth, margins, EBITDA, EPS GAAP and adjusted, FCF, net debt, leverage, multiples, price target, vs consensus.
2. `drivers` (inputs for forecast periods).
3. `kpi` (company/sector specific, historical plus forecast).
4. `revenue_build` / `segment_build`:
   - segment revenue = driver product (volume x price, subs x ARPU, stores x sales per store, capacity x utilisation x price, backlog x conversion) or prior-year period x (1 + y/y growth)
   - total revenue = sum of segments + corporate/eliminations; check against reported total
   - segment operating income = segment revenue x segment margin; reconciliation to consolidated = segment OI sum - unallocated corporate - other reconciling items
5. `income_statement`: revenue; cost of revenue; gross profit = revenue - COGS; R&D; S&M; G&A (or SG&A); D&A if shown separately; other operating items; operating income (EBIT) = GP - opex; interest expense; interest and other income; pre-tax income; tax = pre-tax x effective tax rate; equity-method income; net income; noncontrolling interest; preferred dividends; net income to common; weighted basic and diluted shares; EPS = NI to common / shares; dividends per share.
6. `non_gaap_bridge`: GAAP operating income + SBC + acquired-intangible amortization + restructuring + other items = adjusted operating income; adjusted NI = GAAP NI + pre-tax adjustments - tax effect; adjusted EPS = adjusted NI / adjusted diluted shares; EBITDA = EBIT + D&A; adjusted EBITDA = EBITDA + listed adjustments.
7. `balance_sheet`: cash; short-term investments; AR; inventory; prepaids/other current; PP&E; ROU lease assets; goodwill; intangibles; long-term investments; deferred tax assets; other; total assets; AP; accrued; deferred revenue; current debt; current lease liabilities; other current; long-term debt; lease liabilities; deferred tax liabilities; other; total liabilities; preferred; common stock + APIC; retained earnings; AOCI; treasury stock; noncontrolling interest; total equity. Check: assets - liabilities - equity = 0.
8. `cash_flow`: net income; D&A; SBC; deferred taxes; other non-cash; change in each working capital line (asset increase = outflow); CFO; capex; capitalized software; acquisitions; divestitures; investment purchases/sales; CFI; debt issued; debt repaid; revolver; shares issued; buybacks; dividends; other; CFF; FX; net change in cash; beginning cash; ending cash (must equal balance sheet cash, allowing for restricted cash). FCF = CFO - capex (company definitions vary).
9. `sched_working_capital`: AR = revenue x DSO / days; inventory = COGS x DIO / days; AP = COGS x DPO / days; deferred revenue = revenue x ratio.
10. `sched_capex_ppe_intangibles`: capex = revenue x capex % (or guided amount); PP&E and intangible roll-forwards.
11. `sched_debt_interest`: tranches with coupon, maturity; interest income = yield x average cash and investments.
12. `sched_tax`.
13. `sched_equity_shares`: basic shares end = beginning + issued - (buyback $ / assumed price); weighted average = f(beginning, end); diluted = weighted basic + options/RSUs (TSM) + converts; equity roll-forwards.
14. `ratios` : growth, margins, returns (ROIC, ROE), leverage, coverage, FCF conversion, per-share.
15. `guidance`, 16. `consensus`, 17. `valuation`, 18. `scenarios`, 19. `checks`, 20. `change_log`.

- Banks, insurers and REITs break this template (no COGS or working capital; net interest income, provisions, capital ratios; combined ratio; FFO/AFFO). The base schema should let a sector template replace sections 4 to 13 while keeping meta, summary, share count, guidance, consensus, valuation and log.
- The "grow with revenue" defaults are simplest to automate; days-based ratios are a better visible default for AR, inventory and AP because users argue in days.
- For a quarterly research model, mandatory-repayment/cash-sweep mechanics (LBO style) are usually unnecessary; a maturity ladder with a refinancing assumption plus buyback/cash plug is enough. Computing interest on beginning balances avoids circularity entirely (consistent with FAST 1.01-11, see Q3).

### Gaps
- No public, authoritative source gives a bulge-bracket sell-side tab order. Real broker templates are proprietary.
- Breaking Into Wall Street and A Simple Model material was not reviewed.
- WSP's pages did not give formulas for noncontrolling interest, share count or an explicit revolver formula.
- The "Inferences" line-item catalogue is general modelling knowledge and should be validated against a few real 10-K/10-Q filings.

## Q2. Column conventions: periods, quarterly vs annual, calendarisation, actual/estimate marking, GAAP vs adjusted

### Takeaway
Equity research models are quarterly plus annual, with at least about 3 historical years and around 5 forecast years; Canalyst offers either chronological or annual-grouped columns and separates actuals from forecasts with a vertical line. GAAP and adjusted values must be stored as separate bases, because vendors restate actuals onto the consensus basis.

### Cited Findings
- At least three years of history; annual for DCF/LBO (DCF needs at least five explicit forecast years), quarterly for equity research and M&A; annual models need a stub period for the latest 3, 6 or 9 months — [WSP 3-statement guide](https://www.wallstreetprep.com/knowledge/build-integrated-3-statement-financial-model/)
- DCF stage 1 is roughly 5 to 10 years, until growth normalises — [WSP DCF](https://wallstreetprep.com/knowledge/walk-me-through-dcf)
- CFA: forecast horizon depends on investment strategy, cyclicality, company factors and employer preference — [CFA Institute](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/company-analysis-forecasting)
- Canalyst: history back to 2009, forecasts five fiscal years; period order chosen at download (chronological or annual grouped); annual columns shaded; historicals left of a vertical black line, forecasts right; forecast values are placeholders for the user to edit — [AlphaSense help](https://help.alpha-sense.com/en/articles/10384037-canalyst-models)
- Canalyst Ratios tab spans 10 years (5 historical, 5 forecast) — [Canalyst blog](https://canalyst.com/blog/ratios-tab/) [snippet]
- Macabacus's operating model is annual, starts from the most recent actual year, projects five years, and carries a "fractional years per period" row (0.25 quarter, 0.5 half-year stub) that timing-dependent formulas reference — [Macabacus](https://macabacus.com/operating-model/introduction)
- WSP: build at the smallest time unit needed and roll up (forecast quarters, aggregate to annual); keep quarterly and annual data on separate worksheets; check that quarters sum to annuals — [WSP best practices](https://www.wallstreetprep.com/knowledge/financial-modeling-best-practices-and-conventions/). This differs from Canalyst's interleaved annual-grouped option.
- FAST: identical time axis on every sheet (1.01-03), consistent column structure (1.01-02), a single end-of-period date in the frozen header (2.03-02), timing flags not embedded date logic (2.02-06) — [FAST Standard 02c](https://www.stl-training.co.uk/download/forum/40296_FAST-Standard-02c-July-2019.pdf)
- Calendarisation: calendar value = (m/12 x FY value) + ((12 - m)/12 x next FY value), m = fiscal year-end month. Example: Sept year-end, $80M and $100M gives $85M — [WSP calendarization](https://wallstreetprep.com/knowledge/calendarization)
- Actual vs estimate basis: LSEG I/B/E/S aligns reported results to the "operating or comparable basis used by the majority of contributing analysts", adjusting one-time and non-comparable items; it publishes comparable, restatement and go-forward actuals — [LSEG I/B/E/S Actuals](https://www.lseg.com/en/data-catalogue/company-data/ibes-estimates/actuals)
- Bloomberg's point-in-time company financials product offers as-reported and corporate-action-adjusted history, built-in LTM views, and comparable fields aligned with consensus and guidance — [Bloomberg COFI](https://professional.bloomberg.com/products/data/enterprise-catalog/cofi/)
- SEC: public non-GAAP measures need a quantitative reconciliation to the most directly comparable GAAP measure — [Deloitte DART 3.2](https://dart.deloitte.com/USDART/home/accounting/sec/sec-reporting-interpretations-manual/roadmap-non-gaap-financial-measures/chapter-3-disclosures-about-non-gaap/3-2-reconciliation-requirement) [snippet]; GAAP must have equal or greater prominence, including in 8-K Item 2.02 earnings releases — [Deloitte DART 3.3](https://dart.deloitte.com/USDART/home/accounting/sec/sec-reporting-interpretations-manual/roadmap-non-gaap-financial-measures/chapter-3-disclosures-about-non-gaap/3-3-presentation-equal-or-greater) [snippet]

### Inferences
- Suggested default: 8 to 12 historical quarters visible (store 5+ years), 8 forecast quarters, FY history 3 to 5 years, FY forecast 5 years (extend to 10 for DCF). The exact visible counts are a product choice, not a published standard.
- Period record: `period_id, fiscal_year, fiscal_quarter (null for FY), period_type (Q|FY|LTM|NTM|CY|stub), start_date, end_date, days, status (actual|estimate|partial), filing_accession, reported_at`. Labels like `1Q26A` / `3Q26E` are the widely used convention (no source collected).
- US filing mechanics the ingest layer must handle: Q4 is normally not filed on its own, so Q4 = FY - 9M YTD; 10-Q cash flow statements are year-to-date, so a quarter = current YTD - prior YTD; Q4 EPS and weighted shares should not be derived by simple subtraction without flagging it. 52/53-week years need the `days` field.
- Roll-up rules per line item (`aggregation` column): flows = sum of quarters; balances = period end; ratios = recomputed from aggregated components; per-share and share counts = recomputed or company-reported.
- Calendarise from quarters where available (sum the four calendar-aligned fiscal quarters); use the month-weighted formula only for annual-only data.
- Value key: `(line_item, period, basis, scenario, version)` with `basis` in {gaap, company_adjusted, analyst_adjusted, consensus_comparable} and `value_type` in {reported, derived, guidance, estimate, consensus}. Keep both originally reported and restated values.

### Gaps
- No source collected for the A/E suffix convention or a standard number of historical/forecast quarters in sell-side models.
- No vendor's calendarisation method (FactSet, Bloomberg, Capital IQ) was found in public text.

## Q3. Drivers and assumptions; separating inputs from formulas; modelling standards

### Takeaway
All the standards agree: inputs entered once and visibly separated, no constants inside formulas, one consistent formula per row, calculate once, balances via roll-forward ("corkscrew") blocks, and explicit checks. Revenue drivers are either top-down (GDP, market size x share) or bottom-up (volume x price, segment/geography, capacity, returns).

### Cited Findings

**FAST Standard 02c (July 2019), CC BY 4.0** — all [FAST Standard PDF](https://www.stl-training.co.uk/download/forum/40296_FAST-Standard-02c-July-2019.pdf)
- FAST = flexible, appropriate, structured, transparent.
- Sheets: group/separate by type Foundation, Workings, Presentation, Control (1.01-01); calculation order flows left to right across sheets (1.02-01) and generally top to bottom within them (2.01-04); flags and factors on dedicated sheets (1.02-03).
- Calculate only once (1.01-07); positive-sign convention on Workings sheets, with direction given by the label (1.01-08), in/out-flow signs on Presentation sheets (1.01-09).
- Never release a model with purposeful circularity (1.01-11).
- Each column one purpose (2.01-01); only the constants column and first series column should be needed to review a row (2.01-03); do not hide anything (2.01-08).
- Corkscrew blocks for balance accumulation, not cumulative SUMs (2.02-05).
- Master error checks visible in the freeze pane (2.03-05).
- Constants distinct from time series (3.01-01); line items are the smallest indivisible object (3.01-02); no row totals in model logic (3.01-04).
- Consistent formulas across a series (3.02-01); short formulas, explainable in 24 seconds (3.03-01/02); no nested IFs (3.03-07); no Excel Names, except external links (3.03-08); no array formulas (3.03-09).
- No embedded constants, except universal ones such as 12 or 1000 (3.04-01).
- Every line item has a unique label (3.05-03) and a units designator (3.05-04).
- Row-anchor links and no daisy chains (3.06-01/02); no NPV, OFFSET or INDIRECT (4.01-02/03).
- The Standard's formatting appendix is still a placeholder, so FAST does not prescribe blue/black colouring.

**Training-provider conventions**
- Blue = hardcoded input, black = formula, green = link to another sheet, red = link to another file, dark red = data-provider link; typical, varies by firm — [WSP best practices](https://www.wallstreetprep.com/knowledge/financial-modeling-best-practices-and-conventions/)
- One row, one calculation; enter each input once; roll-forward schedules; checks (balance sheet, sources = uses, quarters = annual, repayment not above principal) gathered in one dashboard; recommended sign convention income positive, expenses negative (note this differs from FAST's workings convention) — [WSP best practices](https://www.wallstreetprep.com/knowledge/financial-modeling-best-practices-and-conventions/)
- WSP accepts intentional circularity only if understood, iteration enabled, a breaker exists and users are capable — [WSP best practices](https://www.wallstreetprep.com/knowledge/financial-modeling-best-practices-and-conventions/); conflicts with FAST 1.01-11.
- Decimals: one for figures, two for per-share, three for share counts — [WSP 3-statement guide](https://www.wallstreetprep.com/knowledge/build-integrated-3-statement-financial-model/)

**Drivers (CFA)** — [CFA Institute](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/company-analysis-forecasting)
- Top-down: growth relative to GDP; market growth and market share. Bottom-up: volume and average selling price; product line/geography/segment; capacity-based; return-based.
- Four forecast approaches: historical results; historical base rates and convergence; management guidance; analyst discretion.
- Opex often forecast with aggregated measures, consistent with revenue; working capital via efficiency ratios; maintenance capex often tied to D&A and growth capex to expansion plans and revenue; capital structure from historical leverage, financial strategy and capex.
- Scenarios: several based on risk factors, with judged likelihoods.
- Scenario mechanics: a drop-down switching base/upside/downside/management cases; sensitivity of one output against one or two inputs — [WSP 3-statement guide](https://www.wallstreetprep.com/knowledge/build-integrated-3-statement-financial-model/)

### Inferences
- Schema translation of the standards: `line_item(id, section, order, label UNIQUE, unit, sign_convention, kind: input|calc|link|check, value_nature: flow|balance|ratio|per_share|count, aggregation, formula_historical, formula_forecast, driver_of)`. Store one formula per row per period regime (actual vs forecast), referencing other line-item ids with period offsets, e.g. `rev[t-4] * (1 + g[t])`. This enforces "one row, one formula" structurally.
- Each forecast input should carry `method` (one of CFA's four approaches), `rationale`, `source`, `author` (agent|user), `locked` flag so the agent never overwrites user overrides.
- Historical driver values are computed from actuals; forecast driver values are inputs; the flip happens at the actual/estimate boundary.
- Typical sector drivers (general knowledge): software (ARR, net retention, customers x ARPC, RPO/billings); retail/restaurants (store count, comps, sales per square foot); telecom/media/internet (subscribers, net adds, ARPU, MAU/DAU, GMV x take rate); industrials (orders, backlog, volume, price, capacity utilisation); energy/mining (production x realised price, unit cost); airlines (ASMs, load factor, yield, CASM); banks (earning assets x NIM, provision rate); pharma (patients x price x penetration, by drug).
- A DAG with no circular references is the right engine constraint; compute interest on opening balances.

### Gaps
- No bank internal training manual was found publicly. PwC's global modelling guidelines and ICAEW material exist ([PwC](https://www.pwc.com.au/deals/assets/pwc-global-financial-modeling-guidelines-booklet-live.pdf)) [snippet] but were not reviewed.
- FAST 02c (2019) is the version located; whether a newer edition exists was not confirmed.

## Q4. Default valuation methods and outputs beside consensus (revisions, beat/miss, surprise)

### Takeaway
Default toolkit: unlevered DCF (perpetuity growth and exit multiple), forward multiples (EV/EBITDA, P/E), and SOTP for multi-segment companies, ending in a per-share value and price target. Consensus display needs mean, median, high, low, count, dispersion, revision history, and actual vs last pre-release consensus on a comparable basis.

### Cited Findings

**DCF**
- Six steps: project 5 to 10 years of FCF (unlevered at WACC is more common than levered at cost of equity); terminal value by perpetuity growth (typically 1% to 3%) or exit multiple (usually EV/EBITDA); discount; subtract net debt and noncontrolling interest; divide by treasury-method diluted shares; sensitise discount rate and terminal assumptions — [WSP DCF](https://wallstreetprep.com/knowledge/walk-me-through-dcf)
- EV = sum of FCF_t/(1+r)^t + TV/(1+r)^n; mid-period version multiplies the PV of FCFs by (1+r)^0.5; equity = EV - net debt; price = equity / diluted shares. Include a liability in net debt only if its expense is not already deducted in EBIT, and an asset only if its income is not in EBIT — [Macabacus EV bridge](https://macabacus.com/valuation/dcf-enterprise-equity-values)

**SOTP**
- Value each segment on its own multiple, adjust for corporate overhead, sum to EV, subtract net debt and other non-operating/financial items — [Macabacus SOTP](https://macabacus.com/valuation/sum-of-the-parts) [snippet]

**Consensus and surprise**
- Bloomberg BEst EPS is consensus adjusted EPS, the mean of sell-side estimates; there is a companion estimate-count field; EEB is the consensus detail screen and EM shows earnings trends — [Bloomberg student manual, WU Vienna](https://library.wu.ac.at/bib/fit4research/wp-content/uploads/2024/02/Forecasts_manuals_Bloomberg.pdf)
- FactSet On Demand estimates reports: Actuals, BrokerDetail, BrokerSnapshot, Consensus, Guidance, Surprise, Consensus Recommendations, Detailed Recommendations, Broker Coverage — [FactSet manual](https://go.factset.com/hubfs/Website_Downloads/Statistical%20Package%20Integration/Docs%203.0/estimates-ondemand.pdf) [snippet]
- FactSet surprise fields: last consensus before the event, surprise amount (actual vs that consensus), surprise percent — [apis.io mirror of FactSet schema](https://apis.io/schemas/factset/factset-estimates-surprise/) [snippet; third-party mirror]
- FactSet point-in-time consensus is dated at local midnight and not retroactively adjusted for later corrections or late-arriving broker estimates — [FactSet PIT consensus](https://insight.factset.com/resources/at-a-glance-factset-estimates-point-in-time-consensus) [snippet]
- LSEG StarMine SmartEstimate weights recent and historically accurate analysts more; Predicted Surprise = percentage gap between SmartEstimate and the I/B/E/S mean — [LSEG SmartEstimates](https://www.lseg.com/en/data-analytics/financial-data/analytics/quantitative-analytics/starmine-smartestimates) [snippet]
- Post-earnings output tables used in one AI-agent skill: per-line prior estimate / actual / delta / notes; old vs new vs change for current and next FY revenue, EBITDA, EPS; prior vs updated DCF value, P/E (NTM EPS x target multiple), EV/EBITDA (NTM EBITDA x target multiple), price target; then thesis and rating decision — [Anthropic model-update skill](https://raw.githubusercontent.com/anthropics/financial-services/main/plugins/agent-plugins/earnings-reviewer/skills/model-update/SKILL.md) (a tool prompt, not an industry standard)

### Inferences
- `valuation` tables: DCF assumptions (rf, ERP, beta, cost of debt, tax, weights, g, exit multiple, mid-year flag, valuation date); UFCF = EBIT x (1 - t) + D&A - capex - increase in NWC (show SBC treatment explicitly; treat SBC as a cost by default); TV = FCF_(n+1) / (WACC - g) or multiple x terminal EBITDA; WACC = E/V x Re + D/V x Rd x (1 - t), Re = rf + beta x ERP. With the mid-year convention, discount a perpetuity TV on the mid-year basis and an exit-multiple TV at year n; verify this in tests.
- Bridge: EV - debt - preferred - noncontrolling interest - other debt-like items (leases consistent with EBITDA definition, pensions) + cash + investments + equity-method stakes = equity value.
- Multiples: EV/Sales, EV/EBITDA, EV/EBIT, P/E, FCF yield, dividend yield, on LTM, NTM, FY1, FY2; NTM = time-weighted blend of FY1 and FY2 or sum of next four quarters.
- Price target = weighted blend of method values with visible weights; show implied upside, bull/base/bear values and probability-weighted value.
- Consensus table: `(line_item, period, basis, snapshot_date, mean, median, high, low, std_dev, n, source)`. Derived: ours - consensus (abs and %), surprise % = (actual - last pre-release consensus) / |consensus|, revisions over 7/30/90 days, up/down counts, guidance midpoint vs consensus. Never overwrite snapshots.
- Consensus is licensed data; unless the tool licenses a feed, the column should be optional and clearly sourced.

### Gaps
- No public methodology text for realised-surprise formulas or revision windows from Bloomberg or FactSet.
- No public sell-side initiation note from a major bank was reviewed for standard "vs consensus" page layout.
- Additional Bloomberg consensus variants (e.g., post-event or recent-revision consensus) and blended-forward period definitions appeared only in unattributable search summaries and are not relied on here.

## Q5. How data vendors structure company models

### Takeaway
Vendors standardise the identifiers, period axis, statement taxonomy, consensus statistics and source linkage; segments, KPIs and analyst drivers stay company-specific, sometimes grouped into sector KPI sets. Two philosophies exist: normalised/standardised data (Capital IQ, Bloomberg, I/B/E/S) and as-reported-structure models (Canalyst, Daloopa).

### Cited Findings

**Bloomberg**
- MODL covers consensus on hundreds of line items including granular KPIs and segment detail, for benchmarking your own forecasts and comparing reported results — [Bloomberg: five earnings-season tools](https://www.bloomberg.com/professional/insights/financial-services/five-tools-to-enhance-your-earnings-season-analysis/) [snippet; page returned 403]
- Bloomberg has linked BI interactive calculators to MODL, where user assumptions override prepopulated consensus — [Bloomberg webinar page](https://www.bloomberg.com/professional/insights/webinar/bloomberg-interactive-calculator-running-scenarios-on-a-companys-key-drivers-bi-replay) [snippet; exact source page uncertain]
- Enterprise "Company Financials, Estimates and Pricing Point-in-Time": actuals, consensus, guidance, pricing, security master; 530+ fields, about 100K companies, 35 years; LTM and as-reported views standardised across industry sectors; comparable fields aligned to consensus and guidance; 5,500+ index companies updated same day as release, others within 48 hours of filing — [Bloomberg COFI](https://professional.bloomberg.com/products/data/enterprise-catalog/cofi/)

**Visible Alpha (S&P Global)**
- March 2025 release: consensus estimates and financials on more than 1 million line items, 200+ contributors, 7,300+ companies, average 156 line items per company — [S&P Global press release](https://press.spglobal.com/2025-03-25-S-P-Global-Market-Intelligence-Launches-Visible-Alpha-on-S-P-Capital-IQ-Pro-Platform) [snippet]
- Built from full sell-side working models (not published reports); assumptions extracted and consensus built across products, segments, geographies and business drivers; model revisions reflected within 24 hours on average; three views (analyst, company, industry); coverage of 170+ industries — [S&P Visible Alpha](https://www.spglobal.com/market-intelligence/en/solutions/visible-alpha) [snippet]
- Conflicting counts across pages: 250+ vs 140+ brokers; about 3,800 to 3,899 analyst line items per company (distinct from the 156 consensus items); actuals from 2006 vs 2011; forecast horizon up to 15 to 20 years by industry — [Visible Alpha Insights](https://www.spglobal.com/market-intelligence/en/solutions/products/visible-alpha-insights), [Visible Alpha Data Services](https://visiblealpha.com/products/data-services/) [snippet]
- Standardised industry metrics launched 2020 for like-for-like peer comparison across 184 industry data sets — [Mondo Visione news](https://mondovisione.com/news/visible-alpha-releases-184-industry-data-sets-2020519) [snippet]; public KPI guides are listed at [Visible Alpha KPI guides](https://visiblealpha.com/investment_research/kpi-guide) [snippet]

**S&P Capital IQ**
- Standardized Financials use all filings (press releases, originals, restatements); As Reported is a separate product linked to standardised items for drill-through — [S&P Marketplace: Capital IQ Financials](https://www.marketplace.spglobal.com/en/datasets/s-p-capital-iq-financials-(10)) [snippet]
- S&P's short standardisation note: normalises accounting differences by reclassification, converts currency, adjusts or excludes non-recurring items, validates with automated checks and manual review, and standardises industry-specific metrics — [S&P Standardization Methodology (hosted by AAII)](https://www.aaii.com/files/images/SandP-Standardization-Methdology.pdf) (two-page overview, no line-item rules)
- A brochure cites industry-specific metrics for 17 industries — [Capital IQ brochure](https://www.spglobal.com/content/dam/spglobal/mi/en/documents/general/S-P-Capital-IQ-Platform-Brochure.pdf) [snippet; may be dated]

**I/B/E/S and FactSet** — see Q2 and Q4 for actuals basis, report types, surprise fields and point-in-time behaviour.

**Daloopa**
- Excel add-in updates existing models of any format with new data, incrementally, key data "within minutes of release", with notifications; every data point hyperlinks to its source document; values are hardcoded; detects unit and sign mismatches (thousands vs millions, flipped expense signs); covers reported financials, KPIs, guidance and GAAP to non-GAAP adjustments from filings, presentations, supplements, footnotes and transcripts; over a decade of history; claims 15 to 45 minutes saved per model — [Daloopa model updates](https://daloopa.com/products/model-updates)

**Canalyst / Tegus / AlphaSense**
- Uniform layout across all models; sections company-specific at top, statements as reported — [AlphaSense help](https://help.alpha-sense.com/en/articles/10384037-canalyst-models)
- 80+ industry comp sheets with industry-specific KPIs (beta module) — [AlphaSense Industry Comps & Models](https://help.alpha-sense.com/hc/en-us/articles/42671942460691-Industry-Comps-Models) [snippet]

### Inferences
- Common to all companies: entity/security ids, fiscal calendar, units/currency, core statement lines, EBITDA/EPS/FCF/net debt derivations, period axis, basis flags, consensus statistics, guidance records, source citation per value, point-in-time timestamps.
- Company-specific: segments and geographies, KPIs and their definitions, non-GAAP adjustment list, driver formulas, line labels and sub-lines.
- Recommended two-layer design: `line_item` stores the company's as-reported label and hierarchy, plus an optional `standard_concept_id` (canonical taxonomy such as revenue, cogs, capex; XBRL us-gaap tags are a natural free anchor for US filers) and `sector_kpi_id`. The model renders as-reported; comps use the canonical mapping. Version definitions, because companies redefine KPIs and recast segments.

### Gaps
- Bloomberg FA, EE and MODL field-level layouts and BI industry KPI lists are behind the Terminal; not publicly verifiable here. No public detail on FA was collected at all.
- Visible Alpha's standardised line-item taxonomy and sector KPI sets are not public in detail; S&P pages returned 403 to direct fetch.
- FactSet fundamentals standardisation and templates were not found or searched in depth.
- Capital IQ industry-template mappings and estimates revision features are not publicly documented in what was found.
- Daloopa and Canalyst internal taxonomies are not published; accuracy and speed figures are unverified vendor claims.

## Q6. Maintaining a model after earnings: roll-forward, actuals replacing estimates, version history, change records

### Takeaway
The cycle is: ingest the release, record actual vs prior estimate and consensus, convert the period to actual, revise forward drivers and guidance, re-run valuation, and log what changed and why while preserving user customisations. Vendor tools show two needed features: source-linked incremental data insertion and a merge that keeps user edits with line-by-line review.

### Cited Findings
- Workflow: identify trigger (release, guidance change, estimate revision, macro, corporate event); enter actuals vs prior estimates by line; update segments, cash, debt, share count, capex, working capital; revise current and next FY with documented assumption changes and one-offs; recompute valuation; summarise thesis/rating/target. Reminders: reconcile to reported figures before forecasting, label GAAP vs adjusted, flag non-recurring items, keep revision history, compare with consensus, handle dilution — [Anthropic model-update skill](https://raw.githubusercontent.com/anthropics/financial-services/main/plugins/agent-plugins/earnings-reviewer/skills/model-update/SKILL.md)
- Canalyst Update Log records every update with purpose, comments and links to supporting documents; the Front Page shows last update date and reason — [AlphaSense help](https://help.alpha-sense.com/en/articles/10384037-canalyst-models)
- Canalyst Updater compares the local model with the latest database version and merges new filings data, inserted rows, restructured segments, new sheets and formulas while preserving the user's inputs, with an audit trail of citations for line-by-line review before finalising. User rows are retained only if placed in a defined range; vendor rows should be hidden not deleted; rows 1 to 5 are reserved. The article describes no separate change log or highlighting for merged changes — [AlphaSense help: Updater](https://help.alpha-sense.com/hc/en-us/articles/43681910370963-Updater-Tool)
- Daloopa: incremental updates as data arrives, source hyperlink per point, unit/sign mismatch detection — [Daloopa](https://daloopa.com/products/model-updates)
- LSEG keeps separate comparable, restatement and go-forward actuals when accounting bases change or filings are restated — [LSEG](https://www.lseg.com/en/data-catalogue/company-data/ibes-estimates/actuals)
- Item 2.02 of Form 8-K requires earnings releases on completed periods to be furnished to the SEC — [Deloitte DART 3.1](https://dart.deloitte.com/USDART/home/accounting/sec/sec-reporting-interpretations-manual/roadmap-non-gaap-financial-measures/chapter-3-disclosures-about-non-gaap/3-1-overview-general-requirements-regulation) [snippet]

### Inferences
- Roll-forward procedure for the tool:
  1. Snapshot the current version and the pre-release consensus (immutable).
  2. Stage extracted values from the 8-K exhibit 99.1 first (`preliminary`), then confirm against the 10-Q/10-K (`filed`); show differences. The release usually arrives before the filing and may omit statement detail.
  3. Validate: subtotals, balance sheet balance, cash tie-out, segments sum to total, Q4 derivation, units/signs.
  4. Flip the period from estimate to actual; formulas switch from forecast to historical; retain the superseded estimate for the variance view.
  5. Apply restatements/recasts as new versions of prior-period values.
  6. Recompute historical drivers; propose forward driver changes (agent) for user approval; never overwrite locked user inputs.
  7. Roll the horizon (append a new forecast year when a fiscal year closes), advance valuation date, LTM/NTM windows, price and share count.
  8. Write the change report: variance table, old vs new estimates, valuation bridge, reasons.
- Version tables: `model_version(id, parent_id, created_at, author, trigger: filing|guidance|user|price|restatement, filing_accession, summary)`; `change(version_id, line_item, period, scenario, old_value, new_value, old_formula, new_formula, reason, source_ref, author)`; `source_ref(accession, document_url, page_or_xbrl_tag, quoted_text, extracted_at)`.
- Attribution of an estimate change is useful: how much of the EPS or target change came from each driver (apply changes sequentially and record deltas).
- Treat agent edits like the Canalyst merge: a reviewable diff, accept/reject per row.

### Gaps
- No authoritative sell-side or CFA checklist for post-earnings model maintenance or version control was found; FAST explicitly leaves version control and testing outside its main remit ([FAST](https://www.stl-training.co.uk/download/forum/40296_FAST-Standard-02c-July-2019.pdf)).
- Regulatory record-keeping or disclosure rules for sell-side estimate and price-target changes (e.g., FINRA research rules) were not researched.
- How Bloomberg, Visible Alpha or FactSet record restatements for end users is not publicly documented in what was found.
