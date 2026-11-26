# Company model structures: financials and real estate

Notes compiled 2026-11-26, US-listed companies.

How to read these notes:
- "Cited Findings" were checked in this research pass. Many come from search-result summaries rather than a full read of the page. The pages read directly were the Nareit white paper and glossary, the Progressive monthly guide, the SEC SIC list and API page, the SEC XBRL frames, the FDIC API, the FINRA page, the Visa release, the Blackstone 8-K exhibit (partial) and the Wikipedia GICS table.
- "Inferences" hold the template specifications. Any formula, driver chain, ticker or XBRL tag there **without a source link is standard analyst convention from model background knowledge and was not verified**. Companies define non-GAAP metrics differently, so each template needs a per-company definition override.
- Units used: $ = reporting currency amount; % = ratio; bps = basis points; x = multiple.

## 1. Template selection (SIC/GICS) and machine-readable data sources

### Takeaway
Use GICS sub-industry as the primary template selector where licensed, SIC as the free fallback with per-ticker overrides. SEC XBRL APIs, the FDIC API, FRED/H.8 and FINRA files are free; company KPIs (non-GAAP, segment, operating metrics) mostly need parsing of releases and supplements.

### Cited Findings

#### SIC codes (SEC titles)
- 6021 National commercial banks; 6022 State commercial banks; 6029 Commercial banks NEC; 6035/6036 Savings institutions (federal / not federal); 6099 Functions related to depository banking; 6111 Federal credit agencies; 6141 Personal credit institutions; 6153 Short-term business credit; 6159 Misc business credit; 6162 Mortgage bankers; 6163 Loan brokers; 6172 Finance lessors; 6189 Asset-backed securities; 6199 Finance services — [SEC SIC list](https://www.sec.gov/search-filings/standard-industrial-classification-sic-code-list)
- 6200 Security and commodity brokers, dealers, exchanges and services; 6211 Security brokers, dealers and flotation companies; 6221 Commodity contracts brokers and dealers; 6282 Investment advice — [SEC SIC list](https://www.sec.gov/search-filings/standard-industrial-classification-sic-code-list)
- 6311 Life insurance; 6321 Accident and health insurance; 6324 Hospital and medical service plans; 6331 Fire, marine and casualty insurance; 6351 Surety; 6361 Title; 6399 Insurance carriers NEC; 6411 Insurance agents and brokers — [SEC SIC list](https://www.sec.gov/search-filings/standard-industrial-classification-sic-code-list)
- 6500/6510/6512/6513/6519 Real estate operators and lessors; 6531 Agents and managers; 6532 Dealers; 6552 Land subdividers and developers; 6798 Real estate investment trusts; 7389 Business services NEC — [SEC SIC list](https://www.sec.gov/search-filings/standard-industrial-classification-sic-code-list)

#### GICS codes
- Banks: 40101010 Diversified Banks, 40101015 Regional Banks — [GICS table (Wikipedia, secondary)](https://en.wikipedia.org/wiki/Global_Industry_Classification_Standard)
- Financial Services: 40201020 Diversified Financial Services, 40201030 Multi-Sector Holdings, 40201040 Specialized Finance, 40201050 Commercial & Residential Mortgage Finance, 40201060 Transaction & Payment Processing Services, 40202010 Consumer Finance — [GICS table](https://en.wikipedia.org/wiki/Global_Industry_Classification_Standard)
- Capital Markets: 40203010 Asset Management & Custody Banks, 40203020 Investment Banking & Brokerage, 40203030 Diversified Capital Markets, 40203040 Financial Exchanges & Data; 40204010 Mortgage REITs — [GICS table](https://en.wikipedia.org/wiki/Global_Industry_Classification_Standard)
- Insurance: 40301010 Insurance Brokers, 40301020 Life & Health, 40301030 Multi-line, 40301040 Property & Casualty, 40301050 Reinsurance; 35102030 Managed Health Care — [GICS table](https://en.wikipedia.org/wiki/Global_Industry_Classification_Standard)
- Equity REITs: 60101010 Diversified, 60102510 Industrial, 60103010 Hotel & Resort, 60104010 Office, 60105010 Health Care, 60106010 Multi-Family Residential, 60106020 Single-Family Residential, 60107010 Retail, 60108010 Other Specialized, 60108020 Self-Storage, 60108030 Telecom Tower, 60108040 Timber, 60108050 Data Center. Real estate operating/services companies: 60201010 to 60201040 — [GICS table](https://en.wikipedia.org/wiki/Global_Industry_Classification_Standard)
- The March 2023 GICS revision moved transaction and payment processors from IT into Financials (40201060) and split residential and specialized REITs into more sub-industries — [S&P DJI/MSCI press release](https://press.spglobal.com/2022-03-31-S-P-DOW-JONES-INDICES-AND-MSCI-ANNOUNCE-REVISIONS-TO-THE-GLOBAL-INDUSTRY-CLASSIFICATION-STANDARD-GICS-R-STRUCTURE-IN-2023)

#### Free machine-readable sources
- SEC `data.sec.gov` APIs (companyfacts, companyconcept, frames) need no authentication or key. They aggregate only non-custom taxonomy facts (us-gaap, ifrs-full, dei, srt) that apply to the entire filing entity, so company extension tags are excluded. XBRL API lag is typically under a minute; bulk `companyfacts.zip` is rebuilt nightly around 3:00 a.m. ET — [SEC EDGAR APIs](https://www.sec.gov/search-filings/edgar-application-programming-interfaces)
- XBRL tags confirmed to exist with live filers (CY2025 frames; number = reporting entities):

| us-gaap tag | Use | Entities | Source |
|---|---|---|---|
| `InterestIncomeExpenseNet` | net interest income (also used by many non-banks) | 808 | [frames](https://data.sec.gov/api/xbrl/frames/us-gaap/InterestIncomeExpenseNet/USD/CY2025.json) |
| `NoninterestExpense` | bank operating expense | 387 | [frames](https://data.sec.gov/api/xbrl/frames/us-gaap/NoninterestExpense/USD/CY2025.json) |
| `Deposits` (instant) | total deposits | 486 | [frames](https://data.sec.gov/api/xbrl/frames/us-gaap/Deposits/USD/CY2025Q4I.json) |
| `PremiumsEarnedNet` | net earned premium | 129 | [frames](https://data.sec.gov/api/xbrl/frames/us-gaap/PremiumsEarnedNet/USD/CY2025.json) |
| `PolicyholderBenefitsAndClaimsIncurredNet` | incurred benefits/claims | 112 | [frames](https://data.sec.gov/api/xbrl/frames/us-gaap/PolicyholderBenefitsAndClaimsIncurredNet/USD/CY2025.json) |
| `LiabilityForClaimsAndClaimsAdjustmentExpense` (instant) | loss and LAE reserves | 131 | [frames](https://data.sec.gov/api/xbrl/frames/us-gaap/LiabilityForClaimsAndClaimsAdjustmentExpense/USD/CY2025Q4I.json) |
| `LiabilityForFuturePolicyBenefits` (instant) | life reserves (before reinsurance) | 51 | [frames](https://data.sec.gov/api/xbrl/frames/us-gaap/LiabilityForFuturePolicyBenefits/USD/CY2025Q4I.json) |
| `OperatingLeaseLeaseIncome` | rental revenue | 368 | [frames](https://data.sec.gov/api/xbrl/frames/us-gaap/OperatingLeaseLeaseIncome/USD/CY2025.json) |
| `RealEstateInvestmentPropertyNet` (instant) | net real estate | 253 | [frames](https://data.sec.gov/api/xbrl/frames/us-gaap/RealEstateInvestmentPropertyNet/USD/CY2025Q4I.json) |

- Visible Alpha (S&P Global) sells KPI-level consensus (170+ industries, 1,700+ comp tables) and publishes KPI guides, including commercial banks and asset management; it is a commercial product — [Visible Alpha guides](https://visiblealpha.com/investment_research/kpi-guide); [commercial bank forecasts](https://visiblealpha.com/?p=10162)

### Inferences
- Template router (assignment is a design recommendation):

| Template | SIC | GICS |
|---|---|---|
| Bank | 602x, 603x | 401010xx |
| Consumer / card lender (bank variant) | 6141, 6153 | 40202010 |
| Fintech lender | 6141, 6199, 7389 (override) | 40202010, 40201020 |
| P&C / reinsurer | 6331, 6351 | 40301040, 40301050 |
| Multi-line insurer (segmented P&C + life) | 6311/6331/6399 | 40301030 |
| Life and health | 6311, 6321 | 40301020 |
| Managed care | 6324 | 35102030 |
| Insurance broker (use industrial template) | 6411 | 40301010 |
| Traditional asset manager | 6282 | 40203010 (custody banks need bank-like override) |
| Alternative manager | 6282, 6211 (override) | 40203010 |
| Broker / investment bank | 6211, 6200 | 40203020 |
| Exchange | 6200, 6211 | 40203040 (data vendors in this code need an industrial/subscription template) |
| Payment network / processor | 7389, 6099 | 40201060 |
| Equity REIT by type | 6798 | 60101010 to 60108050 |
| Mortgage REIT | 6798 | 40204010 |

- SIC cannot separate equity from mortgage REITs, traditional from alternative managers, or exchanges from brokers; a ticker override table is required.
- Prefer `companyfacts` bulk files for backfill and releases (8-K Item 2.02 exhibits) for non-GAAP KPIs, which XBRL will largely not carry.
- All financial templates share: no EBITDA, no conventional working capital or net debt; the balance sheet drives revenue; regulatory capital replaces the cash-flow constraint on dividends and buybacks.

### Gaps
- The official MSCI/S&P GICS code file was not read; codes come from Wikipedia. Company-level GICS assignments are licensed data.
- SEC fair-access rate limits and user-agent rules were not stated on the API page read; check SEC's access policy before bulk use.
- Candidate tags NOT verified (validate per company against companyfacts): `ProvisionForLoanLeaseAndOtherLosses`, `ProvisionForLoanAndLeaseLosses`, `NoninterestIncome`, `InterestAndDividendIncomeOperating`, `InterestExpense`, `FinancingReceivableAllowanceForCreditLosses`, `Goodwill`, `IntangibleAssetsNetExcludingGoodwill`, `StockholdersEquity`, `AccumulatedOtherComprehensiveIncomeLossNetOfTax`, `PremiumsWrittenNet`, `NetInvestmentIncome`, `DeferredPolicyAcquisitionCosts`, `PolicyholderAccountBalance`, `UnearnedPremiums`, `InvestmentAdvisoryManagementAndAdministrativeFees`, `Revenues`, `EarningsPerShareDiluted`, `WeightedAverageNumberOfDilutedSharesOutstanding`.

## 2. Banks

### Takeaway
Replace revenue/EBITDA with net interest income (balance x rate) plus fees, less expenses (= PPNR), less credit provision; replace working capital and capex with loan, deposit, securities and regulatory capital roll-forwards. Value mainly on P/TBV against ROTCE, and P/E.

### Cited Findings
- Analysts commonly refine P/B into P/TBV (removing goodwill and intangibles), with ROTCE as the main driver of the multiple — [IB Interview Questions, bank valuation (secondary training source)](https://ibinterviewquestions.com/blog/how-to-value-a-bank-fig-valuation)
- Justified P/B for a mature bank: (ROE - g) / (cost of equity - g) — [Damodaran valuation test](https://pages.stern.nyu.edu/~adamodar/pdfiles/valonlinetests/session17.pdf); with g = 0, P/B = ROE / COE, noting ROE is book-based and COE market-based — [RBA Bulletin](https://www.rba.gov.au/publications/bulletin/2017/mar/6.html)
- FDIC BankFind API: no unique key currently required (recommended); field definitions are published as YAML — [FDIC API docs](https://api.fdic.gov/banks/docs/); [field YAML](https://api.fdic.gov/banks/docs/risview_properties.yaml)
- Live query for CERT 628 returned data for report date 2026-09-30 with these fields: `ASSET` 4,174,631,000; `DEP` 2,901,316,000; `LNLSNET` 1,582,013,000; `NIM` 77,732,000; `NONII` 57,092,000; `NONIX` 73,788,000; `ELNATR` 7,958,000; `NETINC` 44,485,000; `NIMY` 2.90; `EEFFR` 54.63; `ROA` 1.48; `ROE` 17.64; `INTINCY` 4.84; `INTEXPY` 1.94; `NTLNLSR` 0.59; `NCLNLSR` 0.76; `LNATRESR` 1.62; `RBC1AAJ` 7.24; `RBCRWAJ` 15.37; `IDT1CER` 14.19; `DEPUNINS` 1,436,864,000; `BRO` 60,281,000 — [FDIC financials query](https://api.fdic.gov/banks/financials?filters=CERT%3A628&fields=CERT,REPDTE,ASSET,DEP,LNLSNET,NIMY,EEFFR,ROA,ROE,NIM,NONII,NONIX,ELNATR,NETINC,NTLNLSR,NCLNLSR,LNATRESR,RBC1AAJ,RBCRWAJ,IDT1CER,DEPUNINS,BRO,INTEXPY,INTINCY&sort_by=REPDTE&sort_order=DESC&limit=2&format=json)
- FFIEC call report data is available through the CDR Public Data Distribution web service — [FFIEC SIS611 spec](https://cdr.ffiec.gov/Public/Files/SIS611_-_Retrieve_Public_Data_via_Web_Service.pdf). Third-party documentation says the legacy SOAP API and its tokens ended 2026-02-28 and the REST API uses JWT bearer tokens valid 90 days — [ffiec-data-connect account setup (unofficial)](https://ffiec-data-connect.readthedocs.io/en/v2.0.5/account_setup.html)
- H.8 (weekly assets and liabilities of US commercial banks) is released Fridays, generally 4:15 p.m. ET (Thursday if Friday is a holiday). The Board's Data Download Program preformatted packages retire 2027-03-31 (page removal 2027-07-01); use FRED — [Federal Reserve H.8](https://www.federalreserve.gov/releases/h8/current/)
- FRED example: `DPSACBW027SBOG`, deposits at all commercial banks, weekly (Wednesday), seasonally adjusted, $bn — [FRED](https://fred.stlouisfed.org/graph/?g=1aK2v)

### Inferences

#### Model structure (replaces the base three statements)
- Sections in order: (1) average balance sheet and rate/volume table; (2) net interest income; (3) noninterest income by line (service charges, card, trust/wealth, investment banking, trading, mortgage, other); (4) noninterest expense (compensation, occupancy/tech, other); (5) credit (NCOs, allowance roll-forward, provision); (6) pretax, tax, preferred dividends, EPS; (7) period-end balance sheet (loans by class, securities AFS/HTM, cash; deposits by type, borrowings, equity); (8) capital (CET1 roll-forward, RWA, buybacks, TBVPS). No cash flow statement is normally forecast.

#### Metrics (formulas are convention; `field` = FDIC equivalent verified to return data above)

| Metric | Formula | Unit | FDIC field |
|---|---|---|---|
| Net interest income (NII) | interest income - interest expense | $ | `NIM` |
| Net interest margin | annualized NII (often fully taxable equivalent) / avg earning assets | % | `NIMY` |
| Efficiency ratio | noninterest expense (company may exclude amortization/one-offs) / (NII + noninterest income) | % | `EEFFR` |
| PPNR | NII + noninterest income - noninterest expense | $ | derive |
| Net charge-off ratio | annualized (charge-offs - recoveries) / avg loans | % | `NTLNLSR` |
| Noncurrent / NPL ratio | (90+ days past due + nonaccrual) / loans | % | `NCLNLSR` |
| Allowance ratio | allowance for credit losses / period-end loans | % | `LNATRESR` |
| ROA | annualized net income / avg assets | % | `ROA` |
| ROTCE | (NI to common [+ after-tax intangible amortization]) / avg tangible common equity | % | derive |
| TBV per share | (total equity - preferred - goodwill - intangibles [net of related deferred tax]) / period-end common shares | $/share | derive |
| CET1 ratio | CET1 capital / risk-weighted assets | % | `IDT1CER` |
| Tier 1 leverage | Tier 1 capital / avg adjusted assets | % | `RBC1AAJ` |
| Loan-to-deposit | loans / deposits | % | derive |
| Deposit beta | change in deposit cost / change in policy rate (cumulative over cycle) | % | derive |
| Operating leverage | revenue growth - expense growth | % pts | derive |

- Arithmetic check on the FDIC row: `NONIX` / (`NIM` + `NONII`) = 54.7%, close to `EEFFR` 54.63, which supports reading `NIM` as dollar NII, `NONII` as noninterest income and `NONIX` as noninterest expense. The Q3 dollar values exceed Q2 by about half, so income fields appear year-to-date cumulative and must be differenced for quarters; dollar units appear to be thousands.
- FDIC and call report data are per insured bank subsidiary, not the listed holding company. Use them as cross-checks and leading indicators, with SEC filings (or FR Y-9C) as the consolidated basis.

#### Drivers chaining to EPS
1. avg balance(i) x yield(i) summed = interest income; avg liability(j) x rate(j) summed = interest expense; NII = difference. Rate inputs: forward curve, loan repricing/beta, deposit beta, deposit mix.
2. NCOs = avg loans x NCO rate; ending allowance = ending loans x allowance ratio; provision = NCOs + (ending allowance - beginning allowance).
3. PPNR = NII + fees - expense; pretax = PPNR - provision; NI common = pretax x (1 - tax) - preferred dividends.
4. CET1(end) = CET1(begin) + NI common - dividends - buybacks +/- other (AOCI where it counts); RWA = assets x RWA density; buybacks = capital above target CET1 ratio x RWA.
5. shares(end) = shares(begin) - buyback $ / price + issuance; EPS = NI common / avg diluted shares.

#### Valuation and consensus
- Primary: P/TBV regressed on forward ROTCE across peers; justified P/TBV = (ROTCE - g)/(COE - g); P/E on next-year EPS; dividend discount / excess capital model as a cross-check. EV-based multiples are not meaningful.
- Consensus usually quoted on: EPS, NII (and full-year NII guide), NIM, fee income, expenses/efficiency ratio, provision/NCO rate, loan and deposit balances, CET1, TBVPS, ROTCE.

#### Where to find it, and interim data
- XBRL (free): income statement and balance sheet totals. Supplements (free, unstructured): average balance/yield table, ROTCE reconciliation, CET1. Call report/FDIC (free): bank-level ratios, quarterly. Interim: H.8 weekly (system loans/deposits, large vs small banks); card master-trust and monthly card 8-K data (section 7).
- Example tickers: JPM, USB, RF.

### Gaps
- CET1/RWA XBRL tags and FR Y-9C machine access (FFIEC NIC bulk files) were not researched.
- FDIC YAML titles for `NIMY`, `EEFFR`, `NCLNLSR`, `NTLNLSR`, `RBC1AAJ`, `RBCRWAJ`, `IDT1CER`, `DEPUNINS` were in an unread part of the file; meanings are inferred from names and values.
- Federal Reserve H.15 and Senior Loan Officer Survey feeds, current capital rule changes (Basel III / stress capital buffer status in late 2026) were not researched.
- No source found that documents which line items bank consensus aggregators publish.

## 3. Property and casualty insurers

### Takeaway
Revenue is earned premium plus investment income; margin is the underwriting combined ratio, split into catastrophe, prior-year development and underlying accident-year pieces; reserves and the investment portfolio replace working capital. Value on P/B (often ex-AOCI) against operating ROE, and P/E.

### Cited Findings

#### Definitions from Progressive's monthly-results guide (revised Sept 2026) — [Progressive guide](https://s202.q4cdn.com/605347829/files/content_files/Interpreting-Monthly-Results-September-2026.pdf)
- Net premiums written (NPW): new and renewal policy value sold in the period (direct premiums written) less ceded share. Net premiums earned (NPE): share of premium exposed to loss in the period; reduces the unearned premium liability (a $600 six-month policy earns $100 per month).
- Loss/LAE ratio = incurred losses and loss adjustment expenses / NPE (Progressive nets certain fees and other revenues).
- Expense ratio = (policy acquisition + other underwriting expenses, net of certain fees and other revenues) / NPE.
- Combined ratio = loss/LAE ratio + expense ratio; 96 means a 4% pretax underwriting profit.
- Net catastrophe loss ratio = catastrophe losses net of reinsurance / NPE.
- Calendar-year loss ratio includes prior-accident-year development recognized in the period; accident-year ratio covers only current-year losses. Example: AY 69.0% and CY 67.0% means 2.0 points favorable development.
- Paid losses = incurred losses less the change in net loss and LAE reserves.
- Policies in force; investment book yield = annualized investment income / average book value of portfolio; trailing-12-month ROE = TTM net income to common / average common equity; BVPS = shareholders' equity / common shares outstanding (as described); debt-to-total capital = debt / (debt + equity).

#### Valuation and interim data
- Progressive October 2026 (released Nov 18): NPW $7,079M vs $7,002M; NPE $7,166M vs $7,078M; net income $828M (-2%); combined ratio 91.2% vs 89.7%; policies in force 40.53M (+6%) — [release](https://globenewswire.com/news-release/2026/11/18/3405621/0/en/progressive-reports-october-2026-results.html) (figures via search summary; direct fetch returned 403)
- Analysts often exclude AOCI from book value to reduce volatility from unrealized investment gains/losses; conditioning P/B on ROE materially improves insurer valuation accuracy; excluding AOCI has caveats — [Nissim, Relative Valuation of US Insurance Companies](https://business.columbia.edu/sites/default/files-efs/imce-uploads/dnissim/publications/Doron%20Nissim%20-%20Relative%20Valuation%20of%20U.S.%20Insurance%20Companies%20published%20version.pdf)
- Bloomberg Intelligence frames value creation as growth in ex-AOCI BVPS plus dividends — [Bloomberg](https://www.bloomberg.com/professional/?p=111321)
- Kroll (Oct 2026): no single P&C multiple; business mix, retained risk and earnings quality drive valuation — [Kroll](https://www.kroll.com/en/publications/valuation/growing-valuation-divide-in-p-and-c-insurance)

### Inferences

#### Model structure
- Sections: (1) premium build by line (PIF, average premium, rate, retention; NPW to NPE via unearned premium reserve); (2) loss ratio stack; (3) expense ratio; (4) underwriting income; (5) investment portfolio and net investment income; (6) fee/service income, interest expense, tax; (7) reserve roll-forward; (8) capital: equity, AOCI, BVPS, buybacks/dividends.

#### Metrics (ratios per Progressive guide where listed above; the rest convention)

| Metric | Formula | Unit |
|---|---|---|
| NPW growth | NPW(t)/NPW(t-4) - 1 | % |
| NPE | NPW + beginning UPR - ending UPR (net) | $ |
| Loss/LAE ratio | losses and LAE / NPE | % |
| Expense ratio | underwriting expenses / NPE (statutory convention divides by NPW) | % |
| Combined ratio | loss ratio + expense ratio [+ policyholder dividend ratio] | % |
| Cat loss ratio | net cat losses / NPE | points |
| Prior-year development ratio | PYD / NPE (state the sign convention) | points |
| Underlying (AY ex-cat) combined ratio | CR - cat points + favorable PYD points | % |
| Underwriting income | NPE - losses - LAE - UW expenses | $ |
| Investment yield | annualized NII / avg invested assets at amortized cost | % |
| Operating (core) ROE | annualized operating income / avg equity ex-AOCI | % |
| BVPS and BVPS ex-AOCI | equity [- AOCI] / shares outstanding | $/share |
| Operating EPS | (NI - after-tax realized gains and one-offs) / diluted shares | $/share |
| Premium leverage | NPW / statutory surplus (or equity) | x |
| PIF growth, retention | PIF(t)/PIF(t-n) - 1; renewed / expiring policies | % |

#### Drivers to EPS
PIF x average premium (rate + mix) -> NPW -> earning pattern -> NPE. Underwriting income = NPE x (1 - (underlying loss ratio + cat load - favorable PYD + expense ratio)). Underlying loss ratio trend = earned rate versus loss-cost trend (frequency x severity). Add NII (portfolio = prior + operating cash flow; yield moves toward new-money rate), fees, minus interest and tax = operating income; / diluted shares = operating EPS. Reserve end = begin + incurred - paid.

#### Valuation, consensus, sources
- Valuation: P/BV (ex-AOCI) vs forward operating ROE; P/operating EPS; BVPS growth plus dividends. Reinsurers lean on P/TBV.
- Consensus: operating EPS, combined ratio (reported and underlying), cat losses, NPW growth, NII, BVPS.
- Interim: monthly results (Progressive); some peers publish monthly or pre-announced catastrophe loss estimates (convention, unverified per company).
- Free by machine: XBRL premiums, claims, reserves; ratios and PYD mostly from releases and financial supplements. Statutory (NAIC) annual statement data is generally a paid product (unverified).
- Example tickers: PGR, TRV, ALL.

### Gaps
- The S&P Global P&C KPI page returned 403.
- A secondary report puts the industry P/B at 1.41x, highest since 2007, from a mid-year review of uncertain date ([Insurance Insider](https://insuranceinsiderus.com/article/2876gv60zg4benskk76dc/h1-valuations-review-investors-bet-on-quality-but-not-a-rising-tide-as-p-c-valuations-hit-highest-since-2007)); do not use as a current benchmark.
- XBRL tags for catastrophe losses and prior-year development (likely dimensional short-duration contract disclosures) were not verified.
- NAIC data access terms and which carriers besides Progressive publish monthly figures were not researched.

## 4. Life and health insurers, and managed care

### Takeaway
Life insurers are modeled by segment from account balances, spreads, fees and underwriting margins, using adjusted operating earnings that strip market-driven GAAP noise; capital return depends on RBC and cash to the holding company. Managed care is a different template: members x premium per member, medical care ratio and claims reserves, valued on P/E.

### Cited Findings
- Under LDTI, market risk benefit remeasurement can swing net income 10% to 25% quarter to quarter, widening the GAAP versus adjusted operating earnings gap for variable and indexed annuity writers — [American Academy of Actuaries](https://actuary.info/insights/ldti-year-three-earnings-volatility-life-actuaries)
- Return targets are quoted as adjusted (operating) ROE: MetLife 2026 guide 15% to 17%, with adjusted EPS, direct expense ratio and free cash flow commitments — [MetLife Q4 2025 transcript](https://www.aol.com/finance/metlife-met-q4-2025-earnings-154307119.html); Corebridge 12.5% against a 12% to 14% goal — [Corebridge Q4 2025 transcript](https://www.fool.com/earnings/call-transcripts/2026/02/10/corebridge-q4-2025-earnings-call-transcript/); RGA 16.2% trailing-12-month adjusted operating ROE — [RGA Q1 2026 transcript](https://www.fool.com/earnings/call-transcripts/2026/05/08/rga-q1-2026-earnings-transcript/)
- UnitedHealth Q3 2026: medical care ratio 88.4% vs 89.9%; adjusted EPS $4.69; 2026 adjusted EPS guide raised to at least $20.50; about $610M favorable medical reserve development related to 2026 service dates — [Healthcare Finance News](https://www.healthcarefinancenews.com/news/unitedhealth-targets-growth-q3-profit-rises); [call transcript](https://www.benzinga.com/news/26/10/62323237)
- Regulatory (ACA/Medicaid) MLR includes incurred claims plus quality-improvement spending and differs from a simple claims/premium ratio — [Medicaid.gov MLR](https://medicaid.gov/medicaid/managed-care/guidance/medical-loss-ratio); [KFF](https://www.kff.org/other/issue-brief/health-insurer-financial-performance/)
- CMS publishes free monthly Medicare Advantage/Part D enrollment files by contract, plan, state and county, typically by the 15th; cells under 11 enrollees are suppressed in the granular files — [CMS enrollment data](https://www.cms.gov/data-research/statistics-trends-and-reports/medicare-advantagepart-d-contract-and-enrollment-data); [KFF](https://www.kff.org/medicare/medicare-advantage-enrollment-grew-by-about-1-million-people-mainly-due-to-special-needs-plans/)

### Inferences

#### Life and health: structure
Segments (retirement/annuities, group benefits, individual life, international, reinsurance) each with: balance roll-forward (begin + sales/deposits - surrenders/benefits +/- interest credited, market, FX = end); revenue = premiums + policy fees + net investment income; deductions = benefits, interest credited, DAC amortization, expenses; adjusted operating earnings. Then reconciliation to GAAP (market risk benefits, derivatives, realized gains, assumption reviews), then capital and holdco cash.

| Metric | Formula | Unit |
|---|---|---|
| Adjusted operating EPS | adjusted operating earnings to common / diluted shares | $/share |
| Adjusted ROE ex-AOCI | annualized adjusted earnings / avg equity excl. AOCI (some also exclude MRB effects) | % |
| BVPS ex-AOCI (adjusted BVPS) | adjusted equity / shares | $/share |
| Net investment spread | portfolio yield - crediting/funding rate | bps |
| Spread income | avg spread-earning balance x net spread | $ |
| Net flows | deposits - surrenders - withdrawals - benefit outflows | $ |
| Surrender/lapse rate | annualized surrenders / avg account value | % |
| Benefit ratio (group, health) | benefits / premiums and fees | % |
| Expense ratio | direct expenses / adjusted premiums, fees and other revenue | % |
| Variable investment income | alternatives and prepayment income, actual vs plan | $ |
| RBC ratio | total adjusted capital / company action level RBC (state basis; some quote authorized control level) | % |
| Free cash flow conversion | cash flow to holding company (or deployable) / adjusted earnings | % |
| Holdco liquidity | cash and liquid assets at parent | $ |
| New business sales / value of new business | company-defined | $ |

- Drivers: sales and flows -> balances -> spread + fee income; premiums x (1 - benefit ratio) -> underwriting margin; less expenses and tax -> adjusted earnings; x conversion -> dividends and buybacks -> share count -> adjusted EPS.
- Valuation: P/E on adjusted operating EPS; P/BV ex-AOCI vs adjusted ROE; free cash flow yield; sum-of-parts or embedded-value style for multinational blocks.
- Consensus: adjusted operating EPS, segment pretax adjusted earnings, adjusted BVPS, sales, flows, RBC, buybacks.
- Tickers: MET, PRU, AFL.

#### Managed care: structure
Membership by product (commercial risk, commercial fee-based, Medicare Advantage, Medicaid, Part D) x premium PMPM; medical costs; operating expenses; services segments (pharmacy benefit, care delivery) modeled as industrial revenue and margin with intersegment eliminations; claims payable roll-forward.

| Metric | Formula | Unit |
|---|---|---|
| Medical membership; member months | period-end members; sum of monthly members | members |
| Premium PMPM | premium revenue / member months | $/member/month |
| Medical care (benefit) ratio | medical costs / premium revenue | % |
| Medical cost trend | growth in medical cost PMPM | % |
| SG&A / operating cost ratio | operating costs / total revenue | % |
| Operating margin (total, by segment) | operating earnings / revenue | % |
| Days claims payable | medical claims payable / (period medical costs / days in period) | days |
| Prior-period reserve development | favorable (unfavorable) development | $ |
| Operating cash flow / net income | CFO / net income | x |
| Debt-to-capital | debt / (debt + equity) | % |
| Adjusted EPS | company-adjusted NI / diluted shares | $/share |

- Chain: member months x PMPM = premiums; x (1 - MCR) = gross underwriting margin; + services earnings + investment income - SG&A - interest - tax; / shares.
- Valuation: forward P/E on adjusted EPS (EV/EBITDA secondary). Consensus: adjusted EPS, revenue, MCR, membership, SG&A ratio.
- Machine data: premiums and benefits XBRL tags in section 1; MCR, DCP, membership from releases and 10-K critical accounting estimates; CMS monthly files for Medicare Advantage.
- Tickers: UNH, ELV, HUM.

### Gaps
- No source obtained for a days-claims-payable definition, RBC ratio definitions or peer levels, free cash flow conversion benchmarks, or life valuation multiples.
- UnitedHealth Q3 2026 membership and claims payable were not retrieved.
- Interim data for life insurers was not found; none is assumed beyond market variables (rates, credit spreads, equity indices).

## 5. Asset managers and alternative managers

### Takeaway
Everything starts from an AUM roll-forward multiplied by fee rates; traditional managers are judged on organic growth, fee rate and adjusted margin (P/E), while alternative managers split fee-related earnings from performance income and are valued on a sum-of-parts / distributable earnings basis.

### Cited Findings
- BlackRock Q2 2026: AUM $15.3T, $868B net inflows over 12 months — [Q2 2026 release](https://www.blackrock.com/corporate/newsroom/media/press-releases/blackrock-reports-second-quarter-2026). Q1 2026: GAAP EPS $14.06, adjusted $12.53, $130B net inflows, 8% organic base fee growth — [Q1 2026 release](https://www.blackrock.com/corporate/newsroom/media/press-releases/blackrock-reports-first-quarter-2026)
- Blackstone Q3 2026: fee-earning AUM about $989.7B (+9%), perpetual capital about $562.3B (+12%), total AUM about $1.37T — [RTTNews](https://www.rttnews.com/3701819/blackstone-q3-net-income-rises-total-aum-up-10.aspx). The 8-K exhibit reports dry powder of $228.9B, states net accrued performance revenues are net of performance compensation, and bases DE per common share on DE attributable to common shareholders — [Blackstone 8-K](https://www.sec.gov/Archives/edgar/data/0001393818/000119312526428297/d160590dex991.htm)
- FRE is generally described as recurring fee earnings excluding carried interest, realized investment income and unrealized gains; analysts often value fee-related and performance-related earnings separately — [GP valuation guide (secondary)](https://ibinterviewquestions.com/guides/private-capital-advisory/valuing-a-gp-fee-related-earnings-carry-and-balance-sheet); [Stout](https://www.stout.com/en/insights/article/valuation-alternative-asset-management-firms-sources-value)
- Alternative manager public multiples compressed in the 2026 review: median EV/EBITDA 16.4x to 10.7x year over year — [Mercer Capital](https://mercercapital.com/insights/blogs/ria-valuation-insights-blog/2026/alternative-asset-managers-face-a-reset-in-public-market-valuations/)
- T. Rowe Price publishes monthly AUM: October 2026 about $1.83T (Sept $1.86T), net outflows $10.8B, split equity $873B, fixed income incl. money market $223B, multi-asset $674B, alternatives $64B — [release](https://finviz.com/news/420975/t-rowe-price-group-reports-month-end-assets-under-management-for-october-2026)
- Visible Alpha's asset management guide separates traditional managers, alternative managers, and investment holding companies/BDCs — [Visible Alpha](https://visiblealpha.com/investment_research/kpi-guide)

### Inferences

#### Structure
(1) AUM roll-forward by asset class / strategy / vehicle; (2) fee revenue = average AUM x fee rate; (3) performance fees; technology/services revenue; (4) compensation and other expense; (5) operating income, non-operating investment income, tax, EPS. Alternatives replace (2) to (5) with: fundraising, deployment, realizations -> fee-earning AUM; FRE; realized performance income; principal investment income; DE.

| Metric | Formula | Unit |
|---|---|---|
| AUM roll-forward | begin + inflows - outflows + market + FX + M&A/other = end | $ |
| Average AUM | mean of month-end (or daily) AUM | $ |
| Net flows; organic AUM growth | gross in - gross out; annualized net flows / beginning AUM | $; % |
| Effective fee rate | annualized base fees / avg AUM | bps |
| Organic base fee growth | annualized net new base fees / beginning base-fee run rate | % |
| Adjusted operating margin | adjusted operating income / adjusted revenue (often net of distribution costs) | % |
| Compensation ratio | compensation / revenue | % |
| Investment performance | share of AUM beating benchmark or peer median (1/3/5 yr) | % |
| Fee-earning AUM (FPAUM) | AUM on which fees are charged (invested or committed basis) | $ |
| Perpetual capital share | perpetual-capital FEAUM / total FEAUM | % |
| Dry powder | uncalled committed capital available | $ |
| FRE | management fees + transaction/advisory fees + fee-related performance revenue - fee-related compensation - other fee-related opex | $ |
| FRE margin | FRE / fee-related revenue | % |
| DE | FRE + net realized performance income + realized principal investment income - interest - current taxes (some start pre-tax) | $ |
| DE/share, FRE/share | / distributable (adjusted) share count | $/share |
| Net accrued carry | unrealized performance revenue less related compensation | $ |

- Drivers: flows and market return by asset class -> average AUM -> x fee rate -> revenue; comp ratio + non-comp growth -> margin -> adjusted EPS. Alts: fundraising + deployment - realizations -> FEAUM x fee rate -> FRE; realizations x carry rate net of comp -> net realized performance income -> DE and GAAP/adjusted EPS.
- Valuation: traditional = P/E, EV/EBITDA, dividend yield, sometimes % of AUM. Alternatives = SOTP: multiple x after-tax FRE + lower multiple x after-tax performance-related earnings + net accrued carry and balance sheet investments; also P/DE. GAAP statements consolidate funds and are poor model bases.
- Consensus: traditional = adjusted EPS, AUM, long-term net flows, fee rate, margin. Alts = FRE/share, DE/share, FEAUM, inflows/fundraising.
- Machine data: XBRL gives GAAP revenue and expenses only reliably; AUM, flows, FRE, DE are in releases/supplements (parse). Interim: monthly AUM releases; mark-to-market AUM with indices between releases.
- Tickers: traditional BLK, TROW, BEN; alternative BX, KKR, APO.

### Gaps
- Formal company definitions of FEAUM, perpetual capital, FRE and DE were not in the Blackstone exhibit text retrieved; read the 10-K/10-Q "key financial measures" section.
- Franklin and Invesco appear to publish monthly preliminary AUM, but no direct release URL was isolated.
- No current multiple benchmarks for traditional managers.

## 6. Brokers and exchanges

### Takeaway
Revenue is volume x capture (or balances x rate) with several streams, and monthly company metrics let the model be nowcast before each quarter; value on forward P/E (exchanges also EV/EBITDA), with brokers highly rate-sensitive.

### Cited Findings
- Schwab monthly activity, October 2026: core net new assets $66.5B (+50% y/y), total client assets $13.27T, transactional sweep cash $485.8B (down $7.0B) — [Schwab release](https://pressroom.aboutschwab.com/press-releases/press-release/2026/Schwab-Reports-Monthly-Activity-Highlights-522f3351b/default.aspx)
- Interactive Brokers, October 2026: DARTs 4.306M (-4% y/y, +5% m/m); accounts 5.678M; client equity $928.6B; margin loans $106.8B; average commission per cleared commissionable order $2.46 — [IBKR release](https://finviz.com/news/413393/interactive-brokers-group-reports-brokerage-metrics-and-other-financial-information-for-october-2026-includes-reg-nms-execution-statistics)
- CME Group, October 2026: ADV 30M contracts (+15% y/y), released Nov 3 — [CME release](https://www.cmegroup.com/media-room/press-releases/2026/11/03/cme_group_reportsrecordoctoberadvof30millioncontractsup15yearove.html)
- Cboe publishes monthly volume and revenue-per-contract statistics; RPC is a three-month rolling average reported with a one-month lag — [Cboe monthly statistics PDF](https://cdn.cboe.com/resources/investor_relations/revenue_per_contract/September-2026-Monthly-Volume-Statistics-PDF-.pdf)
- OCC publishes monthly cleared-volume reports — [OCC August 2026 example](https://www.theocc.com/newsroom/views/2026/09-02-august-2026-monthly-volume-report)
- FINRA margin statistics (customer debit balances and free credit balances, $M) are monthly, published the third week of the following month, Excel download from 1997, no data feed; October 2026 available — [FINRA](https://www.finra.org/rules-guidance/key-topics/margin-accounts/margin-statistics)

### Inferences

#### Structure
- Brokers: revenue = net interest (balance sheet table: margin loans, segregated cash, securities, bank sweep) + trading (trades x commission, payment for order flow) + asset-based fees + investment banking + principal trading. Investment banks add fee pipeline and comp ratio.
- Exchanges: revenue = transaction and clearing fees by asset class (net of rebates and routing/clearing costs: use "net revenue") + market data + listings + access/capacity + technology/subscriptions; EBITDA remains meaningful for exchanges. Clearing-house margin deposits gross up the balance sheet and should be netted out.

| Metric | Formula | Unit |
|---|---|---|
| ADV | contracts or shares traded / trading days | contracts, shares |
| DARTs | revenue-generating trades / trading days (definitions differ) | trades/day |
| Rate per contract / capture | transaction revenue (net) / volume | $/contract; $ per 100 shares |
| Market share | company volume / market volume | % |
| Core net new assets; organic growth | net client asset inflows excl. large one-offs; annualized / beginning client assets | $; % |
| Total client assets / equity | period end | $ |
| Funded / active accounts | period end | accounts |
| Margin and sweep cash balances | average and period end | $ |
| Net interest margin | annualized net interest revenue / avg interest-earning assets | % |
| Revenue on client assets | annualized revenue / avg client assets | bps |
| Pretax margin (adjusted) | adjusted pretax income / net revenue | % |
| Comp ratio | compensation / net revenue | % |
| Recurring revenue / ARR growth | subscription revenue growth, organic | % |
| ROTE; Tier 1 leverage (bank-owning brokers) | as bank template | % |

- Chain: ADV x trading days x RPC = transaction revenue (by product); recurring revenue x growth; balances x yield = net interest; minus expenses (guided) = operating income; minus interest/tax; / diluted shares (note Up-C structures such as IBKR need public-interest share of earnings).
- Valuation: forward P/E on adjusted EPS; EV/EBITDA for exchanges; P/TBV vs ROTE for capital-intensive brokers and investment banks.
- Consensus: net revenue, adjusted EPS, expenses, pretax margin; ADV and RPC for exchanges; NNA, NII and sweep cash for brokers.
- Machine data: XBRL gives GAAP totals; monthly metrics come from IR releases or PDFs (parse); OCC, FINRA are free downloads.
- Tickers: brokers SCHW, IBKR, HOOD; exchanges CME, ICE, CBOE (investment banks GS, MS if the template is shared).

### Gaps
- No current source for exchange or broker valuation multiples or consensus line items.
- CME per-contract rates (released with a lag), ICE/Nasdaq monthly files, and any SIFMA statistics were not retrieved.
- Broker and exchange XBRL revenue tags vary widely and were not verified.

## 7. Payment networks and fintech lenders

### Takeaway
Use three sub-templates: networks (volume and transactions x yield, less client incentives), processors/wallets (payment volume x take rate, less transaction and loss costs), and lenders (originations -> loan balances -> spread, credit losses, gain on sale). Networks and processors are valued on P/E or free cash flow; balance-sheet lenders on P/E and P/TBV.

### Cited Findings
- Visa FY2026 (Sept year-end): service revenue $19.9B (+14%), data processing $23.4B (+17%), international transaction $15.3B (+8%), other $5.7B (+40%), client incentives $18.3B (+16%), net revenue $45.9B (+15%); payments volume +9% constant dollars; processed transactions 281.3B (+9%); cross-border volume excl. intra-Europe +12%, total +13%; GAAP EPS $12.32, non-GAAP $13.27 — [Visa Q4 FY26 release](https://www.sec.gov/Archives/edgar/data/0001403161/000140316126000126/q42026earningsrelease.htm)
- PayPal: transaction margin dollars = total revenue less transaction expense and transaction and credit losses; take rate = transaction revenue / total payment volume — [FXC Intelligence](https://www.fxcintel.com/research/analysis/ct-paypal-q4-25-earnings) (definitions via search summary); Q3 2026 FY guide about $15.7B TM$, about $14.6B excluding interest on customer balances — [PayPal 3Q26 IR newsletter](https://s205.q4cdn.com/875401827/files/content_files/PYPL-3Q-26-Earnings-IR-Newsletter.pdf)
- Affirm: revenue less transaction costs = GAAP revenue - (loss on loan purchase commitment + provision for credit losses + funding costs + processing and servicing); GMV = total transaction value net of refunds (from FY2021-FY2024 filings) — [Affirm FY24 letter](https://www.sec.gov/Archives/edgar/data/1820953/000182095324000033/afrm-q424shareholderlett.htm)
- SoFi Q2 2026: adjusted net revenue $1.2B (+40%), 2026 guide $4.75-4.85B, tangible book value $9.5B, TBVPS $7.34 — [SoFi release](https://www.businesswire.com/news/home/20260729569583/en/)
- Card issuers file monthly charge-off and delinquency data: Capital One October domestic card net charge-off rate 4.02% (Sept 3.86%) — [Newsquawk](https://www.newsquawk.com/headlines/capital-one-cof-october-domestic-net-charge-offs-at-402-prev-386-mm) (headline lacks a year; it is taken as 2026 because the October 2025 figure was reported as 4.77%)

### Inferences

#### Networks
Revenue build: payments volume x service yield (service fees are typically assessed on prior-quarter volume at Visa) + processed transactions x per-transaction fee + cross-border volume x international yield + value-added/other - client incentives = net revenue; opex; operating margin; below the line; non-GAAP EPS; heavy buyback share roll.

| Metric | Formula | Unit |
|---|---|---|
| Payments / gross dollar volume growth | constant-currency y/y | % |
| Processed (switched) transactions growth | y/y | % |
| Cross-border volume growth (ex intra-Europe) | constant-currency y/y | % |
| Net revenue yield | net revenue / payments volume | bps |
| Incentive ratio | client incentives / gross revenue | % |
| Revenue per transaction | data processing revenue / processed transactions | cents |
| Value-added services growth | y/y | % |
| Adjusted operating margin | adjusted op income / net revenue | % |
| FCF conversion | (CFO - capex) / net income | % |
| Capital return | (buybacks + dividends) / FCF | % |

#### Processors and wallets
| Metric | Formula | Unit |
|---|---|---|
| TPV | total payment volume | $ |
| Take rate | revenue (total or transaction; label which) / TPV | % or bps |
| Transaction expense rate | transaction expense / TPV | % |
| Loss rate | transaction and credit losses / TPV | % |
| Transaction margin (gross profit) dollars | revenue - transaction expense - losses | $ |
| Active accounts, transactions per account | company-defined | count |

#### Lenders
Originations/GMV -> split retained vs sold -> loan roll-forward (begin + originations retained - repayments - charge-offs - sales = end) -> interest income = avg loans x yield; funding cost = avg funding x rate; provision = NCO + change in allowance (or fair value marks for fair-value books); gain on sale = volume sold x margin; servicing and fee revenue; opex; tax; EPS.

| Metric | Formula | Unit |
|---|---|---|
| Originations / GMV | period total | $ |
| RLTC and RLTC margin | revenue - transaction costs; / GMV | $; % |
| NIM / risk-adjusted margin | net interest income [- NCOs] / avg loans or interest-earning assets | % |
| NCO rate | annualized net charge-offs / avg loans | % |
| 30+ day delinquency | balances 30+ days past due / period-end loans | % |
| Allowance coverage | allowance / loans | % |
| Gain-on-sale margin | gain on sale / loans sold | % |
| Funding mix | deposits / total funding | % |
| Adjusted EBITDA margin (non-bank fintechs) | company-defined / adjusted revenue | % |
| ROTCE, TBVPS, CET1 (chartered) | as bank template | %, $ |

- Card issuers (COF, SYF, AXP) fit the bank template plus purchase volume, loan yield, NCO and delinquency rates; AXP also needs discount revenue = billed business x discount rate.
- Valuation: networks forward P/E, FCF yield, EV/EBITDA; processors P/E, EV/gross profit; lenders P/E and P/TBV vs ROTCE; early-stage fintech EV/revenue less transaction costs or EV/adjusted EBITDA.
- Consensus: networks = net revenue, non-GAAP EPS, volume and transaction growth, incentives; processors = TPV, TM$, non-GAAP EPS; lenders = GMV/originations, revenue, RLTC or adjusted net revenue, adjusted EPS, NCO.
- Interim: monthly card 8-Ks and master-trust 10-D filings (free on EDGAR); networks' intra-quarter volume updates in releases/8-Ks; Federal Reserve G.19 consumer credit and Census retail sales as macro proxies.
- Tickers: networks V, MA, AXP; processors PYPL, XYZ (Block), FI (verify current ticker for Fiserv); lenders SOFI, AFRM, UPST.

### Gaps
- The S&P payments KPI page returned 403.
- Visa fiscal 2027 outlook is not in the release read; no source obtained on Mastercard metrics, intra-quarter network disclosures, 10-D content, or fintech valuation multiples.
- October 2026 monthly data for Synchrony and American Express not retrieved.
- Affirm and SoFi data may predate their latest quarters; confirm current definitions.

## 8. REITs

### Takeaway
Replace EPS with FFO and AFFO per share and EBITDA with property NOI; drive revenue from same-store growth, occupancy and rent spreads plus acquisitions, developments and dispositions; value on P/AFFO (or P/FFO) and premium/discount to NAV. Mortgage REITs need a separate spread-and-book-value template.

### Cited Findings
- Nareit FFO = GAAP net income excluding: depreciation and amortization related to real estate; gains and losses from sales of certain real estate assets; gains and losses from change in control; impairment write-downs of certain real estate and of investments in entities where directly attributable to decreases in value of depreciable real estate held by the entity — [Nareit white paper, Dec 2018](https://www.reit.com/sites/default/files/2018-FFO-white-paper-(11-27-18).pdf)
- Same paper: non-real-estate depreciation (software, office improvements, furniture) stays in FFO; REITs may include or exclude gains on incidental assets; taxes tied to excluded gains are also excluded, other taxes stay in; Nareit does not specify whether FFO is attributable to the company or common shareholders; per-share FFO follows ASC 260; there is no consensus definition of AFFO/FAD/CAD, and adjusted measures should reconcile to Nareit FFO and GAAP — [Nareit white paper](https://www.reit.com/sites/default/files/2018-FFO-white-paper-(11-27-18).pdf)
- Glossary: AFFO is a recurring/normalized FFO after capital improvement funding; NAV is market value of assets less liabilities; cap rate = property NOI / price; EBITDAre adds interest, income tax and depreciation and amortization to net income — [Nareit glossary](https://www.reit.com/what-reit/glossary-reit-terms) (EBITDAre has further adjustments in its own [white paper](https://www.reit.com/sites/default/files/EBITDAre_Whitepaper(9-18-17).pdf), not read)
- Valuation: P/AFFO and price/NAV; NAV capitalizes stabilized NOI, so results depend heavily on the cap rate and a NOI-based NAV needs separate treatment of capex — [Financial Edge](https://www.fe.training/free-resources/real-estate/reit-valuation-methods/); [Green Street](https://greenstreet.com/insights/valuation-methodology)
- Nareit Q3 2026: average equity REIT occupancy a record 94.2%; health care 87.4%, self-storage 89.7%, lodging 76.1% — [Nareit blog, 2026-11-17](https://www.reit.com/news/blog/media/new-data-show-strong-noi-and-record-high-occupancy-publicly-traded-reits)
- American Tower Q3 2026: organic tenant billings growth 1.1% (about 4% excluding DISH churn); AFFO/share $2.87; 2026 AFFO/share guide $11.04-11.16 — [Zacks](https://zacks.com/stock/news/3016141/amt-q3-affo-revenues-rise-on-steady-demand-2026-outlook-raised); [release](https://seekingalpha.com/pr/20700812)

### Inferences

#### Structure
(1) Property portfolio schedule (same-store pool, non-same-store, acquisitions, development pipeline, dispositions); (2) rental and other revenue, property opex, NOI; (3) fees, JV share, G&A, EBITDAre; (4) interest and debt maturity ladder; (5) net income -> FFO -> Core FFO -> AFFO bridge; (6) share count including OP units; (7) capital: development spend, equity issuance (ATM/forward), dividends; (8) NAV schedule.

| Metric | Formula | Unit |
|---|---|---|
| NOI (cash and GAAP) | property revenue - property operating expense (cash: remove straight-line rent and lease intangibles) | $ |
| Same-store NOI growth | SS NOI(t) / SS NOI(t-4) - 1, usually excluding termination fees | % |
| Nareit FFO/share | FFO (definition above) / diluted shares and units | $/share |
| Core/normalized FFO | FFO +/- company-defined one-offs | $ |
| AFFO/share | core FFO - recurring capex - leasing costs - straight-line rent +/- amortization items + stock comp (company-defined) / shares | $/share |
| Occupancy / leased rate | occupied (leased) space / available space | % |
| Releasing spread | new rent / expiring rent - 1 (state cash or straight-line) | % |
| WALT | rent-weighted remaining lease term | years |
| Net debt / EBITDAre | (debt - cash) / annualized EBITDAre | x |
| Fixed charge coverage | EBITDAre / (interest + preferred dividends + scheduled amortization) | x |
| Dividend payout | dividends per share / AFFO per share | % |
| Development yield | stabilized NOI / total development cost | % |
| Implied cap rate | forward NOI / (enterprise value - non-income assets) | % |
| NAV/share | (forward cash NOI / cap rate + development and other assets - debt - preferred - other liabilities) / shares and units | $/share |
| P/FFO, P/AFFO, premium to NAV | price / per-share metric; price / NAV - 1 | x; % |

- Chain: SS revenue = prior revenue x (1 + occupancy change effect + contractual escalators + expiring share x spread); less opex = SS NOI; + acquisitions x going-in cap rate + development deliveries x yield - dispositions x cap rate = NOI; - G&A - interest (debt x rate, refinancing at current rates) = FFO; - recurring capex and noncash = AFFO; / shares (equity issued at forecast price); GAAP EPS = FFO bridge reversed (less D&A, plus gains).
- Consensus: FFO (or core FFO) per share, AFFO per share, same-store NOI growth; guidance is usually given on these. GAAP EPS is secondary.

#### Property-type differences

| Type | Extra drivers / KPIs | Valuation note | Tickers |
|---|---|---|---|
| Industrial | releasing spreads, occupancy, development yield, in-place vs market rent | AFFO, NAV | PLD, REXR, FR |
| Multifamily / single-family | effective rent per unit, new vs renewal lease rate, turnover, occupancy, earn-in | P/AFFO, NAV | MAA, INVH, AMH |
| Retail (mall, shopping center) | leasing spreads, tenant sales per sq ft, occupancy cost, signed-not-opened | FFO, NAV | SPG, KIM, REG |
| Net lease | investment volume, cash cap rate, cost of capital spread, rent coverage, WALT, credit loss | P/AFFO, dividend yield | O, NNN, WPC |
| Office | leased vs occupied, net effective rent, concessions and TI/leasing capex, expirations | NAV discount, AFFO sensitive to capex | BXP, VNO, SLG |
| Health care | senior housing operating (RIDEA) occupancy, revenue per occupied room, expense per occupied room; triple-net rent coverage | AFFO, NAV | WELL, VTR, DOC |
| Lodging | occupancy, ADR, RevPAR = ADR x occupancy ($/available room-night), hotel EBITDA margin | EV/EBITDAre more than P/AFFO; per-key NAV | HST, PK, RHP |
| Self-storage | move-in rates, occupancy, realized rent per occupied sq ft | AFFO, NAV | PSA, EXR, CUBE |
| Towers | organic tenant billings growth, churn, colocations, FX | EV/EBITDA, P/AFFO | AMT, CCI, SBAC |
| Data center | bookings, backlog, MW leased, pricing per kW, utilization, capex intensity | EV/EBITDA, P/AFFO | EQIX, DLR, IRM |
| Timber | harvest volume, price per ton/MBF, wood products margin, acres sold | NAV per acre, EV/EBITDA | WY, RYN, PCH (check merger status) |

#### Mortgage REITs
Spread model: assets x yield - repo/funding cost +/- hedges = net interest income; metrics: book (or tangible book) value per share = common equity / shares; earnings available for distribution/share (company-defined); economic return = (change in BVPS + dividends) / beginning BVPS; economic leverage = (debt + TBA exposure) / equity; net interest spread; CECL reserve for commercial lenders. Value on P/BV and dividend yield. Tickers: AGNC, NLY, STWD.

#### Machine data
XBRL (free): rental income, net real estate, GAAP net income, debt. FFO, AFFO, same-store NOI, occupancy, spreads are non-GAAP/operating data in earnings releases and supplemental packages (free, PDF/HTML, parse); FFO tags are usually company extensions that the XBRL aggregate APIs exclude. Interim: monthly or intra-quarter operating updates from some REITs; Nareit T-Tracker quarterly aggregates.

### Gaps
- No source read for a standard same-store NOI or AFFO formula (Nareit states there is none for AFFO).
- Property-type KPI definitions (RevPAR, RIDEA, data center, timber, net lease) are convention; only tower, occupancy and some leasing-spread data were sourced. Whitestone reported 18.2% straight-line leasing spreads in Q4 2025 as an example of the disclosure ([transcript](https://www.fool.com/earnings/call-transcripts/2026/04/21/whitestone-wsr-q4-2025-earnings-transcript/)).
- Mortgage REIT metrics were not researched.
- 2026 mergers may have changed some example tickers; verify the ticker list against current listings.
