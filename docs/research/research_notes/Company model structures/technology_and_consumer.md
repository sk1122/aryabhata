# Company model structures: technology, internet, communications and consumer (US-listed, as of 26 November 2026)

## How should software pick a template, and what can it fetch free by machine?

### Takeaway
Use ticker override first, then SIC code (free from SEC) refined by which KPIs the filings contain; GICS is cleaner but is a proprietary classification. SEC's XBRL APIs give consolidated standard-taxonomy facts only, so most sector KPIs (segment revenue, ARR, comps, churn, MW) must be parsed from filing text or 8-K exhibit 99.

### Cited Findings
- SEC's XBRL APIs (companyconcept, companyfacts, frames) aggregate only facts that use a non-custom taxonomy (us-gaap, ifrs-full, dei, srt) and apply to the entire filing entity — [SEC EDGAR API docs](https://www.sec.gov/search-filings/edgar-application-programming-interfaces)
- Example endpoint that works with a simple User-Agent: Oracle RPO returned $137.8bn (31 May 2025), $455.3bn, $523.3bn, $552.6bn, $638.0bn, $664.0bn (31 Aug 2026) — [SEC companyconcept](https://data.sec.gov/api/xbrl/companyconcept/CIK0001341439/us-gaap/RevenueRemainingPerformanceObligation.json)
- SIC codes as returned by SEC submissions JSON on 26 Nov 2026 (URL pattern `https://data.sec.gov/submissions/CIK##########.json`, e.g. [Oracle](https://data.sec.gov/submissions/CIK0001341439.json)):

| SIC | SEC description | Example tickers checked |
|---|---|---|
| 7372 | Prepackaged software | MSFT, CRM, NOW, ADBE, DDOG, SNOW, ORCL, CRWV |
| 7370 | Computer programming, data processing | GOOGL, META, PINS |
| 7374 | Computer processing and data preparation | RDDT |
| 7389 | Business services NEC | EBAY, ETSY, UBER, DASH |
| 7340 | Services to dwellings | ABNB |
| 4700 | Transportation services | BKNG |
| 6798 | REIT | DLR, EQIX |
| 3674 | Semiconductors | NVDA, AMD, AVGO, MU, TXN, INTC, AMAT |
| 3571 / 3570 | Electronic computers / office equipment | AAPL, DELL, SMCI / HPQ |
| 3576 | Computer communications equipment | ANET |
| 7841 | Video tape rental | NFLX |
| 4832 | Radio broadcasting | SPOT, SIRI |
| 7990 | Amusement and recreation | DIS |
| 2711 | Newspapers | NYT |
| 4812 / 4813 | Radiotelephone / telephone | TMUS / VZ, T |
| 4841 | Cable and pay TV | CMCSA, CHTR |
| 5331 | Variety stores | WMT, COST, TGT |
| 5211 | Lumber and building materials | HD |
| 5411 | Grocery | KR |
| 5961 | Catalog and mail order | AMZN, CHWY, W |
| 5812 / 5810 | Eating places / eating and drinking | MCD, CMG, YUM / SBUX |
| 5140 | Wholesale groceries | DPZ |
| 2000 / 2030 / 2040 / 2080 | Food / canned and preserved / grain mill / beverages | MDLZ / KHC / GIS / KO, PEP |
| 2840 / 2844 | Soap and detergents / cosmetics | PG / CL |

- GICS sub-industry codes — [Wikipedia GICS table](https://en.wikipedia.org/wiki/Global_Industry_Classification_Standard) (secondary; primary change document: [MSCI 2022](https://www.msci.com/documents/1296102/29559863/GICS_Structure_Change_Doc_31_March_2022.pdf)):
  - Software 45103010 Application, 45103020 Systems; 45102030 Internet Services & Infrastructure; 45102010 IT Consulting
  - Semis 45301010 Materials & Equipment, 45301020 Semiconductors
  - Hardware 45201020 Communications Equipment, 45202030 Technology Hardware, Storage & Peripherals, 45203010/15/20/30 instruments, components, EMS, distributors; 25201010 Consumer Electronics
  - Internet 50203010 Interactive Media & Services; 25503030 Broadline Retail; 50201010 Advertising
  - Media 50202010 Movies & Entertainment, 50202020 Interactive Home Entertainment, 50201020 Broadcasting, 50201040 Publishing
  - Telecom/cable 50101010 Alternative Carriers, 50101020 Integrated Telecom, 50102010 Wireless, 50201030 Cable & Satellite
  - Retail 25501010 Distributors, 25503030, 25504010-25504060 specialty (Apparel, Computer & Electronics, Home Improvement, Other, Automotive, Homefurnishing), 30101010 Drug, 30101030 Food Retail, 30101040 Consumer Staples Merchandise Retail
  - Restaurants 25301040
  - CPG 30201010 Brewers, 30201020 Distillers, 30201030 Soft Drinks, 30202030 Packaged Foods & Meats, 30203010 Tobacco, 30301010 Household Products, 30302010 Personal Care
  - Data centre REITs 60108050
- Broadline Retail (25503030) was created in the March 2023 revision, which discontinued Internet & Direct Marketing Retail — [MSCI change document](https://www.msci.com/documents/1296102/29559863/GICS_Structure_Change_Doc_31_March_2022.pdf)
- Researcher's own scan of companyfacts for 62 example tickers (facts filed since 1 Sep 2025 with period end from 30 Jun 2025), e.g. [companyfacts](https://data.sec.gov/api/xbrl/companyfacts/CIK0001341439.json):
  - Revenue is split between `RevenueFromContractWithCustomerExcludingAssessedTax` (38 tickers) and `Revenues` (25); capex between `PaymentsToAcquirePropertyPlantAndEquipment` (48) and `PaymentsToAcquireProductiveAssets` (11, incl. AMZN, EQIX, NVDA, T, HD, PEP). Templates need ordered fallback lists.
  - `ShareBasedCompensation` 57; `PropertyPlantAndEquipmentNet` 45; `InventoryNet` 36; `AdvertisingExpense` 39; `SellingAndMarketingExpense` 26; `ResearchAndDevelopmentExpense` 37; `ContractWithCustomerLiabilityCurrent` 38; `UnrecordedUnconditionalPurchaseObligationBalanceSheetAmount` 21; `ConstructionInProgressGross` 9.
  - `RevenueRemainingPerformanceObligation`: MSFT, CRM, NOW, ADBE, DDOG, SNOW, ORCL, GOOGL, CRWV, EQIX, NVDA, AMD, AVGO, MU, DELL, HPQ, SMCI, RDDT, DIS, NYT, T, HD, DPZ. `RevenueRemainingPerformanceObligationPercentage` appeared in companyfacts only for ADBE.
  - `NumberOfStores` only COST, YUM; `NumberOfRestaurants` only MCD, CMG. Inventory split (raw/WIP/finished) only a few filers (AMD, PEP, MDLZ).
  - SPOT reports `ifrs-full` tags, not us-gaap.
  - ROKU and WBD were not found in SEC's [company_tickers.json](https://www.sec.gov/files/company_tickers.json); do not use them as examples (reason not researched).

### Inferences
- Selection precedence: (1) per-ticker override; (2) SIC to default template; (3) re-rank by KPI strings in latest 8-K ex-99 (for example "remaining performance obligations" plus "gigawatt" suggests cloud infrastructure; "comparable restaurant sales" suggests restaurants); (4) allow multiple segment templates for conglomerates (AMZN = e-commerce + cloud + ads; GOOGL, MSFT similar; CMCSA = cable + media; DIS = media + parks).
- SIC traps: ORCL and CRWV (7372) need the cloud-infrastructure template; NFLX (7841), SPOT/SIRI (4832) need subscription media; AMZN (5961) needs a segmented model; BKNG (4700), ABNB (7340), UBER/DASH/ETSY/EBAY (7389) need marketplace; DPZ (5140) needs restaurants.
- Suggested default map: 7372 software; 6798 plus data-centre keyword cloud; 3674 and semi-equipment codes semis; 357x hardware; 737x/7389 internet; 4832/4833/7841/78xx media; 48xx telecom/cable; 52xx-59xx retail; 581x restaurants; 20xx, 21xx, 284x CPG.
- Machine-access tiers to tag on each model row: A = companyfacts JSON (free, structured); B = free EDGAR documents (10-Q/10-K inline XBRL including dimensional and company-extension facts; 8-K ex-99 text) requiring parsing; C = IR website decks and transcripts (free, unstructured, terms vary); D = paid (consensus, IDC/TrendForce/Circana detail).
- Shared base chain for every template: drivers -> segment revenue -> COGS and gross profit -> opex -> EBIT; EBIT - net interest +/- other, x (1 - tax rate) = net income; less preferred dividends; / diluted shares = EPS. OCF = net income + D&A + SBC +/- working capital; FCF = OCF - capex (check each company's definition: finance-lease principal, capitalised software, content). Non-GAAP EPS = GAAP EPS + after-tax (SBC, acquired intangibles amortisation, restructuring) where the company excludes them.

### Gaps
- Per-company GICS assignments (for example whether ORCL is 45103010 or 45103020; UBER's sector) were not verified; there is no free official lookup in the sources opened.
- SIC codes for semiconductor equipment, communications equipment (other than ANET) and other sub-groups beyond those in the table were not checked.
- Several between-quarter and industry facts below come from search-result summaries of the linked pages rather than full-page reads (SIA, SEMI, IDC, Census, Circana, Black Box, Nielsen, IAB, TrendForce, Bessemer, valuation multiples). Verify before hard-coding numbers. The same applies to the Netflix engagement/subscriber notes, T-Mobile guidance, BNEF, the Oracle June coverage and the Q1 consensus figure.

## Software and SaaS (CRM, NOW, DDOG)

### Takeaway
Revenue is a recurring-base roll-forward (ARR and retention, or consumption usage) reconciled to deferred revenue and cRPO; the valuation anchor is EV/forward revenue or EV/FCF against Rule of 40.

### Cited Findings
- NRR = (beginning ARR + expansion - churn) / beginning ARR in [ICONIQ's definition](https://www.iconiqcapital.com/growth/updates/iconiq-growth-enterprise-five-2022); Bessemer's CARR-based version also subtracts downsell ([TechCrunch 2020](https://techcrunch.com/2020/04/24/the-good-better-and-best-of-cloud-and-saas-growth))
- Net magic number = current-quarter net new ARR / prior-quarter S&M opex; Rule of 40 (ICONIQ) = YoY ARR growth + FCF margin — [ICONIQ](https://www.iconiqcapital.com/growth/updates/iconiq-growth-enterprise-five-2022)
- Rule of 40 = revenue growth % + profit margin % (EBITDA or FCF); mixing margin bases across peers is not comparable — [ChartMogul](https://chartmogul.com/saas-metrics/rule-of-40/)
- CAC payback (Bessemer) = prior-period S&M / (net new MRR x gross margin) — [TechCrunch 2020 summary of Bessemer](https://techcrunch.com/2020/04/24/the-good-better-and-best-of-cloud-and-saas-growth)
- Cash Conversion Score = current ARR / (total equity and debt raised - cash) — [Bessemer](https://www.bvp.com/atlas/cash-conversion-score)
- Salesforce Q2 FY27 (26 Aug 2026 8-K): revenue $11.3bn (+11%), cRPO $33.5bn (+14%), FCF $1.1bn; FCF = GAAP OCF less capex; FY27 guide includes cRPO growth ~14% for the quarter ahead, FCF growth ~4-5% and capex ~1.5% of revenue — [CRM release](https://www.sec.gov/Archives/edgar/data/1108524/000110852426000187/crm-q2fy27xexhibit991.htm)
- Datadog Q3 2026: revenue +35%, OCF $290m, FCF $251m, about 4,860 customers with ARR of $100k+ (4,060 a year earlier); ARR measured in the last month of the quarter; FCF deducts capex and capitalised software — [DDOG release](https://www.sec.gov/Archives/edgar/data/1561550/000162828026069792/ex-991x20260930x8k.htm)
- Visible Alpha publishes application-software KPI consensus (contents not accessed) — [Visible Alpha](https://visiblealpha.com/industry-kpi-forecasts/)
- Software is typically screened on EV/Sales — [Siblis](https://siblisresearch.com/valuation-multiples-by-industry/); Damodaran's January 2026 data puts system and application software near 24.5x EV/EBITDA — [Damodaran](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/vebitda.html)

### Inferences
Difference from base model: revenue split into subscription (ratable), usage, licence (point in time), services; balance sheet driven by deferred revenue and capitalised commissions; large SBC and share-count line.

Template rows and chain:
- Seat/contract model: ARR_end = ARR_begin x NRR + new-logo ARR; subscription revenue = average ARR x recognition factor. Consumption model: revenue = customers by cohort x usage per customer.
- Billings = revenue + change in deferred revenue (drives OCF). cRPO_t helps predict next-12-month subscription revenue (track revenue_next4Q / cRPO).
- Gross margin by stream -> S&M, R&D, G&A as % of revenue -> non-GAAP op margin -> less SBC = GAAP -> interest income -> tax -> diluted shares (grants minus buybacks) -> EPS. FCF = OCF - capex - capitalised software.

| Metric | Formula | Unit | Source / tier |
|---|---|---|---|
| ARR | annualised recurring revenue run-rate (company definition) | $ | release/deck, B-C |
| NRR | (begin ARR + expansion - contraction - churn) / begin ARR, same cohort | % | release/call, B-C |
| Gross retention | (begin ARR - contraction - churn) / begin ARR | % | deck, C |
| RPO / cRPO | contracted unrecognised revenue / next-12-month part | $ | `RevenueRemainingPerformanceObligation` A; cRPO B |
| cRPO growth (cc) | cRPO_t / cRPO_t-4 - 1 at constant FX | % | release, B |
| Calculated billings | revenue + (deferred_t - deferred_t-1) | $ | `ContractWithCustomerLiability(Current)` A |
| Subscription revenue growth | y/y | % | filing dimensional, B |
| Subscription gross margin | (sub rev - sub COGS) / sub rev | % | B |
| Operating margin (non-GAAP) | non-GAAP EBIT / revenue | % | release, B |
| FCF margin | (OCF - capex - cap. software) / revenue | % | A |
| SBC intensity | SBC / revenue | % | `ShareBasedCompensation` A |
| Rule of 40 | growth % + FCF (or EBITDA) margin % | points | derived |
| Magic number | net new ARR_q / S&M_q-1 | x | derived; S&M A |
| CAC payback | S&M_q-1 / (net new ARR_q x GM%) x 12 | months | derived |
| Large customers | count above ARR threshold | # | release, B |

- Valuation: EV / NTM revenue (growth stage, regressed on growth or Rule of 40), EV / NTM FCF and P/E on non-GAAP EPS (mature), DCF cross-check; deduct SBC or use diluted shares.
- Consensus usually quoted on: revenue, non-GAAP EPS, cRPO (or billings/ARR), operating margin, FCF.
- Between-quarter data: limited; competitors' reports, hyperscaler results, job-posting/web-traffic/app data (paid), monthly company filings are rare.

### Gaps
- No current public median benchmarks for NRR, Rule of 40 or EV/revenue were gathered.
- a16z definitions not retrieved.

## Cloud and data-centre infrastructure (ORCL, CRWV, EQIX; also segments of MSFT, AMZN, GOOGL)

### Takeaway
Revenue is capacity-driven (energised MW x revenue per MW), gated by a contracted backlog and financed by capex, prepayments, vendor financing, leases, debt and equity; the model needs a capacity schedule, RPO waterfall, PP&E/depreciation roll and funding waterfall that all tie. Oracle's 28 Oct 2026 Investor Day gives explicit 1 GW unit economics.

### Cited Findings
Oracle Q1 FY27 (quarter ended 31 Aug 2026; fiscal year ends 31 May) — [press release](https://s23.q4cdn.com/440135859/files/content_files/1q27-pressrelease-September_FINAL.pdf):
- Revenue $19,345m (+30%): cloud $11,607m (+62%), software $5,550m (-3%; licence $655m, support $4,895m), hardware $774m (+15%), services $1,414m (+5%).
- Cloud infrastructure (IaaS) $7,388m (+121%); cloud applications (SaaS) $4,219m (+10%).
- Quarterly history, IaaS: FY26 Q1 3,347, Q2 4,079, Q3 4,888, Q4 5,787 (FY 18,101); apps: 3,839, 3,898, 4,026, 4,126 (FY 15,888). Total revenue FY26: 14,926, 16,058, 17,190, 19,184 (FY 67,357).
- GAAP operating income $6,728m (35%); non-GAAP $8,151m (42%). Interest expense $1,428m (vs $923m). Non-GAAP tax rate 16.9%. GAAP diluted EPS $1.56, non-GAAP $1.92; diluted shares 3,000m; preferred dividends $81m. SBC $1,127m.
- Balance sheet: cash $36,369m, marketable securities $708m; PP&E net $127,845m (vs $99,957m at 31 May); borrowings $7,625m current + $117,712m non-current; deferred revenue current $14,686m; equity $67,196m.
- Cash flow: OCF $23,103m, including $11,363m increase in deferred revenue from customer prepayments with a significant financing component; depreciation $3,156m (vs $1,351m); capex $28,499m; FCF -$5,396m (FY26: OCF $31,977m, capex $55,663m, FCF -$23,686m).
- Company-defined net cash capex = capex - short-term financing cash flow related to capex - customer prepayments (significant financing component): $17,966m in Q1 FY27; $47,726m in FY26.
- $20bn at-the-market common equity sale completed. Quarterly dividend $0.50.
- 850MW of data-centre capacity delivered in the quarter; more than 300,000 GPUs delivered since end of Q4; over $30bn of new AI cloud contracts.
- Q2 FY27 guide: total revenue +30-34%; cloud +65-71% USD; non-GAAP EPS $1.85-1.93. FY27: revenue at least $90bn, non-GAAP EPS $8.10.

Oracle 10-Q (filed 11 Sep 2026) — [10-Q](https://www.sec.gov/Archives/edgar/data/1341439/000119312526389274/orcl-20260831.htm):
- RPO $664bn (vs $455bn a year earlier): ~13% to be recognised in next 12 months, 37% in months 13-36, 34% in months 37-60, remainder later.
- $288bn of additional lease commitments, substantially all data centres, not yet on balance sheet; commence between Q2 FY27 and FY29; terms 15-19 years.
- Unconditional purchase and other obligations $34,150m (remainder FY27 5,449; FY28 6,176; FY29 3,863; FY30 4,318; FY31 6,768; FY32 954; later 6,622), mainly components and data-centre power.
- PP&E: computer/network/machinery $77,755m (servers and networking mainly 6-year life); buildings $25,539m; construction in progress $48,546m (vs $39,973m); gross $153,596m; accumulated depreciation $25,751m.
- Deferred revenue total $30,789m (noncurrent $16,103m). Restricted cash $2.6bn.
- ATM issued 141m shares for $19.9bn net. 6.50% Series D mandatory convertible preferred outstanding.
- Cloud-and-software segment: revenue $17,157m; segment margin $9,358m, 55% vs 60% a year earlier (direct costs only), driven down by infrastructure expense.
- Lease maturity table shows total lease liabilities of $34,621m and $9,185m in its two columns (read as operating and finance).
- Inline XBRL tags found in this filing: `us-gaap:RevenueRemainingPerformanceObligation`, `...RemainingPerformanceObligationPercentage`, `us-gaap:PaymentsToAcquirePropertyPlantAndEquipment`, `us-gaap:ConstructionInProgressGross`, `us-gaap:ContractWithCustomerLiabilityCurrent/Noncurrent`, `us-gaap:UnrecordedUnconditionalPurchaseObligation*` (by year), custom `orcl:LesseeOperatingLeaseLeaseNotYetCommencedLeaseCommitments`, custom `orcl:IncreaseDecreaseInDeferredRevenuesFromCustomerPrepaymentsWithSignificantFinancingComponent`; revenue split uses `RevenueFromContractWithCustomerExcludingAssessedTax` with axis `srt:ProductOrServiceAxis` members `orcl:CloudInfrastructureMember`, `orcl:CloudApplicationsMember`, `orcl:CloudRevenuesMember` (dimensional/custom, so not served by companyfacts).

Oracle Q1 call, 10 Sep 2026 — [Motley Fool transcript](https://www.fool.com/earnings/call-transcripts/2026/09/11/oracle-orcl-q1-2027-earnings-call-transcript/):
- FY27 capex $90-95bn, net cash capex no more than $70bn, not linear by quarter.
- Most new contracts were prepay, bring-your-own-hardware or similar; the new RPO does not affect capex or revenue until FY28 or later; about half of RPO expected to convert within 36 months.
- GPU utilisation 97.9%; renewals/resales of GPUs (mostly 4+ years old) at a 20% premium; Abilene 618MW (6 of 8 buildings) delivered; gross margin stepping down during ramp, expected to flatten.
- Transcript states "more than 3 thousand GPUs" for the 850MW, which conflicts with the release's 300,000+ since Q4; treat the release as authoritative.

Oracle Investor Day, 28 Oct 2026 — [8-K release](https://www.sec.gov/Archives/edgar/data/0001341439/000119312526435853/d75538dex991.htm):
- FY30: revenue $225bn+ (35%+ CAGR from FY26), non-GAAP operating margin 40%+, non-GAAP EPS $21+.
- Capex peaks FY27-FY28; FCF positive in 2H FY28; FCF $30bn+ in FY29; self-funded from FY29.
- Additional capital raises through FY30 limited to $20bn ($10bn equity, $10bn gross debt), excluding refinancing, on top of the $20bn ATM.
- Net debt / adjusted EBITDA below 3.5x in FY29; net debt = borrowings + vendor financing + operating and finance lease liabilities - cash and securities; adjusted EBITDA adds back depreciation and operating lease expense to non-GAAP results.
- FY27 revenue (at least $90bn) and EPS $8.10 reaffirmed.

Investor Day CFO session — [transcript](https://stockanalysis.com/stocks/orcl/transcripts/780561-investor-day-2026/):
- RPO more than 90% infrastructure; about 7GW incremental capacity, roughly 10GW portfolio by end FY28; five large sites total ~5GW; targets assume up to a couple of quarters' delay per large site.
- Illustrative 1GW (leased shell): capex ~$37bn (a bit under 50% of contract value), mostly in first two years if self-funded; revenue ~$16bn a year ramped (prior year's figure ~$10bn); gross margin ~35%; project operating margin ~34%; cash conversion ~100% of after-tax operating profit plus depreciation; ROI previously cited high-20s.
- Vendor financing at an illustrative 70% of cost over five years cuts upfront capex to ~$18bn; bring-your-own-hardware cuts Oracle capital to ~$6bn or less and lowers revenue.

Earlier context:
- June 2026: FY26 capex $55.7bn (vs $21.2bn); FY27 plan ~$70bn net plus $20-25bn customer prepayments/timing; ~$40bn debt and equity in FY27 incl. $20bn equity. The article also cites $455bn RPO including a reported $300bn tied to OpenAI; $455bn is the Aug 2025 level, not the May 2026 level — [The Register](https://theregister.com/paas-and-iaas/2026/06/11/oracles-ai-datacenter-splurge-gives-investors-the-capex-jitters/5254035)
- Consensus items watched: FY27 capex consensus $67.66bn (LSEG) — [Reuters via The Star](https://www.thestar.com.my/tech/tech-news/2026/06/11/oracle-beats-fourth-quarter-revenue-estimates-amid-ai-spending-worries); Q1 RPO consensus ~$630.6bn (StreetAccount) — [CNBC](https://www.cnbc.com/2026/09/10/oracle-orcl-q1-earnings-report-2027.html)

Peers:
- CoreWeave Q3 2026: revenue backlog ~$132.5bn (RPO plus other committed amounts); active power over 1.7GW (guide >1.85GW year end); contracted power over 4.6GW; adjusted EBITDA $2,256m, 62% margin; net interest expense $846m (Q4 guide $1.05-1.15bn); FY26 capex $37-39bn — [CRWV release](https://www.sec.gov/Archives/edgar/data/1769628/000176962826000461/coreweave3q26earningspress.htm)
- Equinix Q3 2026: AFFO $1.156bn, $11.64/share; FY26 revenue guide $10.325-10.365bn, adjusted EBITDA $5.290-5.330bn (~51%); revenue split into recurring and non-recurring; AFFO = FFO adjusted for non-real-estate D&A, SBC, straight-line rent, financing-cost amortisation and other items — [EQIX release](https://www.sec.gov/Archives/edgar/data/1101239/000110123926000178/a991eqix-q326xpr.htm)
- BloombergNEF: 2026 capex of the 14 largest public data-centre operators near $750bn (vs under $450bn), over 23GW IT capacity under construction; neocloud leases signed by hyperscalers exceed $100bn, mostly ~5-year terms, shorter than asset lives — [BNEF](https://about.bnef.com/insights/data-centers/ai-data-center-build-advances-at-full-speed-five-things-to-know/)

### Inferences
Worked Oracle template (quarterly, fiscal calendar):

1. Revenue block
   - IaaS = average revenue-generating MW x annualised revenue per MW / 4 (anchor $16m/MW/yr illustrative, AI capacity only; keep a separate non-AI OCI/database line). Phase in new MW with a lag.
   - SaaS = prior-year quarter x (1 + growth) (~10%). Software support = slow decline (~-1%). Licence = seasonal (Q4 peak). Hardware, services = growth rate.
   - Check: RPO x 13% = ~$86bn next-12-month contracted revenue; 13%+37% = 50% over 36 months (matches call). Buckets in $bn: 0-12m ~86, 13-36m ~246, 37-60m ~226, later ~106.
2. RPO waterfall: RPO_end = RPO_begin + bookings - revenue recognised from RPO +/- adjustments. Rough implied gross bookings Q1 = 26 + 19.3 = ~$45bn (upper-bound style, since not all revenue was in RPO). RPO / trailing-4Q revenue ($71.8bn) = ~9.3x. Add a haircut input per large customer (concentration, delay).
3. Capacity: MW_end = MW_begin + MW_delivered. Disclosed: +850MW Q1; ~7GW incremental to ~10GW by end FY28 (implies ~3GW base, derived). 10GW x $16m = ~$160bn, near the $166bn FY30 OCI target set in October 2025 ([Morningstar](https://global.morningstar.com/en-gb/stocks/oracle-another-oci-revenue-outlook-raise-shows-ability-capture-ai-momentum), search summary), a consistency check only.
4. Capex and funding mode (per MW cohort): self-funded $37m/MW; vendor financed (upfront ~$18m, debt-like liability); BYOH (~$6m or less, lower revenue); customer prepaid (deferred revenue inflow + imputed interest expense).
   - Net cash capex = gross capex - short-term capex financing flow - SFC prepayments. Q1: 28,499 - (-830) - 11,363 = 17,966.
   - FY27 remaining after Q1: gross $61.5-66.5bn; net at most ~$52bn.
5. PP&E roll: CIP_end = CIP_begin + capex - placed in service; in-service servers depreciate straight-line over 6 years from energisation; depreciation = existing run-rate + new in-service/6 (buildings separate).
6. Cost lines: AI gross margin ~35% once ramped; add ramp drag (lease/power cost before revenue; the $288bn leases start FY27-29 and become operating expense/liabilities). Blend with software/SaaS margins; opex ex-SBC; target non-GAAP op margin 40%+ FY30, "not significantly below that" at FY28-29 peak (transcript).
7. Debt and equity: debt_end = begin + new issuance + vendor financing - repayments; interest = average debt x rate + SFC interest - interest income. Equity: ATM shares (141m for $19.9bn in Q1), remaining $10bn equity; mandatory convertible in diluted count and preferred dividends. Leverage test (Oracle definition) vs 3.5x in FY29. Rough Q1 balance-sheet items: borrowings $125.3bn, cash+securities $37.1bn, plus lease liabilities and vendor financing; verify whether finance leases already sit inside borrowings before summing.
8. EPS and FCF: non-GAAP EPS = (non-GAAP EBIT - interest + other) x (1 - ~17%) - preferred dividends, / diluted shares. FCF = OCF - gross capex; show a second line excluding prepayments (Q1: -5,396 - 11,363 = -16,759, derived).

| Metric | Formula | Unit | Source / tier |
|---|---|---|---|
| RPO | contracted unrecognised revenue | $bn | XBRL A |
| RPO next-12m | RPO x % within 12m | $bn | 10-Q B |
| Backlog coverage | RPO / TTM revenue | x | derived |
| IaaS growth | y/y | % | release table / dimensional XBRL, B |
| SaaS growth | y/y | % | same |
| Active / contracted power | energised / signed | MW, GW | release, call, deck B-C |
| Revenue per MW | annualised infra revenue / avg active MW | $m/MW/yr | derived or investor day C |
| Capex per MW | capex / MW added (lagged) | $m/MW | derived; C |
| Utilisation | used / available GPUs or cabinets | % | call C |
| Capex intensity | capex / revenue | % | A |
| Net cash capex | formula above | $ | release B |
| Net debt / adj. EBITDA | company definition | x | A + B |
| ROIC | after-tax operating profit / (net PP&E incl. leases + working capital) | % | derived |
| Interest coverage | EBITDA / interest | x | derived |
| Uncommenced leases and purchase obligations | disclosed amounts | $bn | 10-Q B (obligations A) |
| REIT: AFFO/share; MRR per cabinet; churn | company definitions | $, % | release B |

- Valuation: sum of parts (software/SaaS on EV/FCF or P/E; infrastructure on EV/EBITDA, EV per MW or project DCF/NPV); with negative near-term FCF, value an outer year (FY29-FY30 EPS x multiple, discounted) or long DCF. Colocation REITs: P/AFFO, EV/EBITDA, NAV. GPU clouds: EV/EBITDA must be read with EV/EBIT because depreciation is the main economic cost.
- Consensus quoted on: total revenue, cloud/IaaS growth (cc), non-GAAP EPS, RPO, capex, operating margin; for GPU clouds revenue, adj. operating income, backlog, MW, capex; REITs AFFO/share.
- Between-quarter data: customer funding rounds and large contract announcements; GPU vendor results (NVDA); hyperscaler capex guides; power/permit filings; bond and CDS spreads; GPU rental price indices (paid/unverified); data-centre vacancy reports (CBRE, JLL).

### Gaps
- Oracle's own total active MW today, revenue per MW actuals, depreciation guidance, payback/IRR, and vendor-financing balance were not found.
- Investor Day slides were not opened; transcript targets come from a third-party transcription.
- No sourced data on cloud valuation multiples or GPU rental prices. MSFT/AWS/Google Cloud segment disclosures were not researched.

## Semiconductors (NVDA, MU, AMAT or TXN)

### Takeaway
Model units x ASP (or end-market revenue lines) with gross margin tied to mix, utilisation and inventory; it is cyclical, so value on through-cycle earnings and watch inventory days and memory pricing.

### Cited Findings
- NVIDIA Q3 FY27 (ended 25 Oct 2026): revenue $115.8bn (+103%); data-centre revenue $107.6bn; gross margin 74.8% GAAP; Q4 outlook revenue $130.0bn +/-3%, gross margin 71-72%, opex ~$11.0bn; DSO 64 days; inventory $39.7bn — [NVDA release](https://www.sec.gov/Archives/edgar/data/1045810/000104581026000088/q3fy27pr.htm), [CFO commentary](https://www.sec.gov/Archives/edgar/data/1045810/000104581026000088/q3fy27cfocommentary.htm)
- Micron FQ4-26: gross margin 86.8% (vs 44.7% a year earlier); inventory $10.37bn; quarterly net capex $10.77bn; adjusted FCF $33.2bn (FY $62.3bn); FQ1-27 revenue guide $61.5bn +/-$1.5bn — [MU release](https://www.sec.gov/Archives/edgar/data/723125/000072312526000018/a2026q4ex991-pressrelease.htm)
- SIA/WSTS: September 2026 sales $172.6bn (three-month moving average), +146.8% y/y, +7.9% m/m; Q3 $517.7bn, +24.1% q/q — [SIA](https://www.semiconductors.org/global-semiconductor-sales-increase-24-1-from-q2-2026-to-q3-2026/)
- A WSTS-related August 2026 calculation put 2026 sales at $1.655tn (spring forecast $1.51tn) — [XenoSpectrum](https://xenospectrum.com/en/semiconductor-sales-q3-2026-wsts-forecast/)
- SEMI: Q2 2026 equipment billings $40.53bn (+23% y/y, +11% q/q); 2026 forecast $165.9bn — [SEMI](https://www.semi.org/en/semi-press-release/global-semiconductor-equipment-billings-increased-23-percent-year-over-year-in-q2-2026-semi-reports)
- TrendForce (11 Nov 2026, secondhand): Q4 PC DRAM contract price +13-18% q/q, slowing; spot trading weakening — [FourWeekMBA](https://fourweekmba.com/ai-has-memory-peaked-spot-prices-slip-as-micron-rallies-24/)
- Memory P/E looks lowest near cycle peaks when quarterly profits are annualised — [Gate](https://www.gate.com/blog/ai-memory-stocks-low-pe-valuation); BofA (secondhand) puts memory 2027-28E P/E at ~2-3x vs 4-7x in earlier up-cycles — [TechFlow](https://techflowpost.com/en-US/article/34718)

### Inferences
Difference from base: sub-types need different revenue builds. Fabless: end-market or product lines, units x ASP, supply constraint. Memory: bit shipments x ASP/bit by DRAM/NAND/HBM, cost/bit. Foundry/IDM: wafer capacity x utilisation x ASP/wafer, heavy capex and depreciation. Equipment: systems (WFE share x market) + installed-base services; orders/backlog. Analog: channel inventory and end-market cycle.

Chain: revenue = sum(units x ASP); COGS = units x unit cost + underutilisation charges + inventory write-downs; GM% -> opex (R&D heavy) -> EBIT -> tax -> shares -> EPS. Working capital via DIO, DSO, DPO; capex (gross less government grants/partner contributions) -> D&A; supply prepayments and purchase obligations; FCF.

| Metric | Formula | Unit | Tier |
|---|---|---|---|
| Segment/end-market revenue growth | y/y and q/q | % | release B |
| Bit shipment growth; ASP change | q/q | % | MU release/call B-C |
| Gross margin; incremental GM | GP/rev; dGP/dRev | % | A |
| Days of inventory | avg inventory / COGS x 91 | days | `InventoryNet`, COGS A |
| DSO | receivables / revenue x 91 | days | A |
| Utilisation | wafer starts / capacity | % | call C |
| Book-to-bill; backlog | orders / revenue | x, $ | call B-C |
| Purchase/supply commitments | disclosed | $ | `UnrecordedUnconditionalPurchaseObligation...` A |
| Inventory write-downs | charge | $ | `InventoryWriteDown` A (NVDA, AMD, MU, ANET, SMCI) |
| Capex intensity | capex / revenue | % | A |
| R&D intensity | R&D / revenue | % | A |
| Opex | non-GAAP opex | $ | release B |
| FCF margin | FCF / revenue | % | A/B |
| Customer concentration | revenue share of >10% customers | % | 10-Q B |

- Valuation: NTM P/E (non-GAAP) against own history; through-cycle (mid-cycle) EPS x multiple; EV/EBITDA; P/B for memory at troughs; DCF with explicit cycle.
- Consensus quoted on: next-quarter revenue and gross margin guide, data-centre revenue (AI names), non-GAAP EPS.
- Between-quarter data: SIA monthly (about 5 weeks lag), SEMI quarterly billings, TrendForce contract/spot prices (headline free, detail paid), Taiwan monthly company revenue (TSMC and ODMs), Korea export data, customer capex guides.

### Gaps
- No current industry days-of-inventory or book-to-bill series retrieved. WSTS autumn 2027 forecast not found (not yet found as of search).

## Hardware and devices (AAPL, DELL, ANET)

### Takeaway
Units x ASP by product line plus a higher-margin services/support stream; margins swing with component costs (memory in 2026) and the cash story is working capital.

### Cited Findings
- Apple FQ4-26 (ended 26 Sep 2026): revenue $114.5bn (+12%), gross margin 47.9% (about 1pt from tariff refunds), diluted EPS $2.10; FY26 revenue $479bn; Services $31.6bn in the quarter ($123.3bn FY) — [AAPL release](https://www.sec.gov/Archives/edgar/data/320193/000032019326000024/a8-kex991q4202609262026.htm)
- Arista Q3 2026: deferred revenue $5.10bn current + $1.74bn non-current; non-GAAP gross margin 64.0%; Q4 guide revenue $3.9-4.0bn, non-GAAP operating margin 48-49%, EPS $1.26-1.30 — [ANET release](https://www.sec.gov/Archives/edgar/data/1596532/000159653226000252/ex991q326-earningsrelease.htm)
- IDC preliminary Q3 2026: PC shipments 62.7m units, -20.1% y/y — [IDC PC tracker](https://idc.com/resource-center/press-releases/idc-pc-tracker-3q26)
- IDC preliminary Q3 2026: smartphones 255.3m, -22.0% y/y, attributed to memory costs up about 350% — [IDC phone tracker](https://www.idc.com/resource-center/press-releases/smartphone-shipments-decline-3q26/)

### Inferences
Chain: product revenue = units (TAM x share) x ASP (many firms, Apple included, disclose revenue by product but not units, so units come from trackers); services = installed base x monetisation or growth rate; backlog/deferred revenue for enterprise gear and AI servers. COGS = BOM (memory, silicon) + tariffs + warranty; blended GM = product/service mix -> opex -> EBIT -> tax -> buyback-driven share count -> EPS. FCF = OCF - capex, heavily cash conversion cycle.

| Metric | Formula | Unit | Tier |
|---|---|---|---|
| Revenue by product line | reported | $ | release B |
| Units, market share | shipments; units / market | m, % | IDC/Counterpoint C-D |
| ASP | segment revenue / units | $ | derived |
| Product and services gross margin | GP/rev per stream | % | release B |
| Services mix | services / revenue | % | B |
| DIO, DSO, DPO | balance / flow x days | days | A |
| Cash conversion cycle | DIO + DSO - DPO | days | derived |
| Deferred revenue / backlog / orders | reported | $ | A/B |
| R&D and opex intensity | / revenue | % | A |
| Warranty accrual | reserve / revenue | % | `ProductWarrantyAccrual` (HPQ, NVDA, AMD) A |
| Installed base | active devices | # | call C |
| FCF conversion; capital return | FCF / net income; buybacks + dividends | %, $ | A |

- Valuation: forward P/E and EV/EBITDA; FCF yield; SOTP for hardware vs services; EV/sales for hyper-growth networking.
- Consensus quoted on: revenue, EPS, gross margin, key product lines (iPhone, Services; AI server orders/backlog for DELL).
- Between-quarter data: IDC/Counterpoint/Gartner quarterly units (early in the following month), China CAICT handset shipments, Taiwan ODM monthly sales, component contract prices.

### Gaps
- Dell's latest AI server orders/backlog and Counterpoint data were not retrieved.

## Internet advertising and marketplaces (META, UBER, ETSY; also GOOGL, PINS, BKNG, ABNB, DASH)

### Takeaway
Ads: users x ARPU, or impressions x price. Marketplaces: users x frequency x basket = gross bookings/GMV, times take rate = revenue; margins are often quoted as a percentage of gross bookings.

### Cited Findings
- Meta Q3 2026: family daily active people 3.64bn (+3%, September average); ad impressions +10%; average price per ad +14%; capex incl. finance-lease principal $34.91bn; OCF $32.79bn; FCF -$2.12bn; FY26 capex $135-145bn; FY26 total expenses $175-179bn; Q4 revenue $73-76bn; quarter includes a $9.89bn legal charge. FCF deducts both PP&E purchases and finance-lease principal — [META release](https://www.sec.gov/Archives/edgar/data/1326801/000162828026066700/meta-09302026xexhibit991.htm)
- Uber Q3 2026: trips 4,061m (+16%), MAPCs 215m (+14%), gross bookings $59,819m (+20%), revenue $14,766m; adjusted EBITDA $3.0bn = 5.0% of bookings; non-GAAP operating margin 3.9% of bookings; FCF = OCF - capex; Q4 guide bookings $63.25-65.25bn, non-GAAP EPS $0.95-0.99, adjusted EBITDA $3.13-3.23bn. MAPC = unique monthly consumers completing a ride or delivery, averaged over the quarter's months; Trips = completed rides and delivery orders — [UBER release](https://www.sec.gov/Archives/edgar/data/1543151/000154315126000039/uberq326earningspressrelea.htm)
- Etsy Q3 2026: revenue $692.5m (+10.9%), take rate (revenue / GMS) 26.2% (+50bps), marketplace and services revenue split; Depop held as discontinued operations — [ETSY letter](https://www.sec.gov/Archives/edgar/data/1370637/000137063726000090/q326shareholderletter.htm)
- IAB/PwC: 2025 US internet ad revenue $294.6bn (+13.9%) — [IAB](https://www.iab.com/news/digital-ad-revenue-climbs-to-nearly-300b-as-iab-celebrates-30-year-anniversary/); September 2026 IAB outlook raised 2026 US ad-spend growth to +12.3% — [IAB](https://www.iab.com/news/iab-raises-2026-u-s-ad-spend-forecast/)

### Inferences
Chain (ads): revenue = avg DAU/MAU x ARPU by region, or impressions growth x price growth; subtract traffic acquisition cost and revenue share; infrastructure depreciation (now capex heavy) -> EBIT -> tax -> shares -> EPS; FCF = OCF - capex - finance-lease principal.
Chain (marketplace): GB = active consumers x orders per consumer x average order value; revenue = GB x take rate; less cost of revenue (payments, insurance, hosting), incentives, S&M -> contribution -> adj. EBITDA (% of GB) -> D&A, SBC -> EPS; FCF includes float and insurance-reserve working capital.

| Metric | Formula | Unit | Tier |
|---|---|---|---|
| DAU / MAU / DAP | company definition | m | release B |
| ARPU / ARPP | revenue / average users | $ per quarter | release or deck B-C |
| Ad impressions growth; price per ad growth | y/y | % | release B |
| Revenue ex-TAC | revenue - traffic acquisition cost | $ | release B |
| GMV / GMS / gross bookings | value of transactions | $ | release B |
| Take rate | revenue / GB | % | derived |
| Active buyers / consumers | company definition | m | release B |
| Frequency | orders / active consumer | # | derived/release |
| AOV | GB / orders | $ | derived |
| Adj. EBITDA margin on GB | adj. EBITDA / GB | % | release B |
| Incremental margin | dEBIT / dRevenue | % | derived |
| S&M intensity | S&M / revenue | % | `SellingAndMarketingExpense` A |
| Capex intensity | (capex + finance lease principal) / revenue | % | A |
| SBC-adjusted FCF per share | (FCF - SBC) / diluted shares | $ | A |

- Uber revenue/gross bookings computed: 24.7% in Q3 2026 vs 27.1% in Q3 2025 (from release figures).
- Valuation: P/E (GAAP or non-GAAP) and EV/EBITDA for scaled ads; EV/EBITDA and EV/FCF for marketplaces; EV/gross profit or EV/revenue early stage; SOTP for conglomerates; reverse DCF.
- Consensus quoted on: revenue (and next-quarter revenue guide), EPS, expense and capex guides, DAU; marketplaces gross bookings/GMV and adj. EBITDA.
- Between-quarter data: web/app traffic and card-panel data (paid), ad-agency spend trackers (paid), Census quarterly e-commerce sales, TSA checkpoint counts (travel).

### Gaps
- Meta regional ARPP, Alphabet TAC, and travel (room nights) definitions were not pulled. First-half 2026 US IAB revenue report not found.

## Subscription media and streaming (NFLX, SPOT, SIRI or DIS)

### Takeaway
Revenue is paid members x average revenue per member plus advertising, and the economics turn on content cash spend versus amortisation; Netflix no longer discloses subscribers, so its template must run on revenue, margin and engagement.

### Cited Findings
- Netflix stopped reporting quarterly subscriber counts in 2025 — [TechCentral](https://techcentral.co.za/netflix-to-stop-quarterly-subscribers/243198/)
- Netflix reported over 97bn view hours for 1H 2026 and will publish the engagement report annually from 2027 — [Tubefilter](https://www.tubefilter.com/2026/07/19/netflix-watch-hours-reports-once-a-year-q2-2026-earnings/amp/)
- Netflix Q3 2026: revenue $12.9bn (+12%), operating margin 34.6%; FCF $2.9bn; FY26 forecast revenue $51.1bn, margin 31.5%, FCF ~$12.0bn, cash content spend / amortisation ~1.1x; Q4 forecast revenue $13.44bn, margin 26.0%; net content assets $34.6bn; drivers cited are memberships, pricing, ads; primary metrics are revenue and operating margin — [NFLX letter](https://www.sec.gov/Archives/edgar/data/1065280/000106528026000290/ex991_q326.htm)
- Nielsen The Gauge, August 2026: streaming 49.6% of US TV time, YouTube 15.8%; September and October editions to be published together later — [Nielsen](https://www.nielsen.com/data-center/the-gauge/)

### Inferences
Chain: subscription revenue = average paid subs x ARM x months (by region, FX); sub_end = begin x (1 - churn x months) + gross adds; ad revenue = ad-tier users x ad ARPU or impressions x CPM. Cost of revenue = content amortisation + other (delivery, royalties as % of revenue for music) -> marketing, tech, G&A -> EBIT -> interest, FX -> tax -> shares -> EPS. Content asset_end = begin + cash content additions - amortisation; FCF ~ net income + amortisation - cash content payments - capex +/- working capital.

| Metric | Formula | Unit | Tier |
|---|---|---|---|
| Paid subscribers; net adds | end - begin | m | release B (not NFLX) |
| ARM / ARPU | sub revenue / avg subs / months | $/month | release B |
| Churn | disconnects / avg subs / months | %/month | release or Antenna (D) |
| MAU (freemium) | company definition | m | release B |
| Premium gross margin | GP / revenue by tier | % | release B |
| Ad revenue growth | y/y | % | B-C |
| Content amortisation | expense | $ | filing B |
| Cash-to-amortisation ratio | cash content spend / amortisation | x | derived |
| Net content assets | balance | $ | filing B |
| Engagement | view hours; share of TV time | hours, % | report C; Nielsen |
| Operating margin | EBIT / revenue | % | A |
| FCF; FCF conversion | OCF - capex; / net income | $, % | A |
| Net debt / EBITDA | | x | derived |

- Valuation: P/E and EV/FCF for profitable streamers; EV/subscriber and EV/revenue for early stage; SOTP for diversified media (linear, studios, parks, DTC).
- Consensus quoted on: revenue, operating income/margin, EPS, FCF; subscribers and ARPU where disclosed.
- Between-quarter data: Nielsen Gauge monthly, Antenna churn/sign-up panels, app-download data, box office (Box Office Mojo and similar), weekly Netflix Top 10.
- My guessed us-gaap content-asset tag names (`ContentAssets`, `LicensedContentAssets`) matched nothing; map content tags from the filing itself.

### Gaps
- Spotify, SiriusXM and Disney current KPI releases were not retrieved; Spotify is IFRS.

## Telecom and cable (TMUS, VZ, CHTR; also T, CMCSA)

### Takeaway
Connections x ARPU/ARPA with churn-driven roll-forwards; value is EV/EBITDA and FCF after heavy capex, with leverage central.

### Cited Findings
- T-Mobile Q3 2026: postpaid ARPA $155.73 (+4%); postpaid account net adds 274k; 35.0m accounts; account churn 1.09%; core adjusted EBITDA $9.6bn (+11%); total debt ex-tower $86.0bn, net $80.3bn. Adjusted FCF = OCF less cash purchases of PP&E including capitalised interest — [TMUS release](https://www.sec.gov/Archives/edgar/data/1283699/000128369926000128/tmus09302026ex991.htm)
- T-Mobile no longer breaks out phone net adds; FY26 guide ~1m postpaid account adds and ~3.5% ARPA growth — [T-Mobile](https://www.t-mobile.com/news/business/t-mobile-q3-2026-earnings)
- Charter Q3 2026: Cox transaction closed 19 Aug 2026 (use pro forma); 34.3m internet customers (-233k); 13.5m mobile lines (+508k); monthly residential revenue per residential customer $117.85 (-1.6%); estimated passings ~70.7m; pro forma capex $3.2bn; FCF $674m. FCF = OCF - capex and changes in accrued capex; adjusted EBITDA excludes interest, tax, D&A, stock compensation and other items — [CHTR release](https://www.sec.gov/Archives/edgar/data/1091667/000109166726000072/chtrex991earningsrelease93.htm)
- Damodaran (Jan 2026): telecom services ~6.5x EV/EBITDA, wireless ~9.8x — [Damodaran](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/vebitda.html)

### Inferences
Chain: subs_end = begin + gross adds - churn x avg subs x 3; service revenue = avg accounts (or lines) x ARPA x 3; equipment revenue = upgrades x price (low/negative margin); cable adds broadband, video, mobile, SMB, advertising. EBITDA = service rev - network/programming/SG&A - equipment subsidy -> D&A -> interest (large) -> tax (cash taxes differ) -> shares (buybacks) -> EPS. FCF = EBITDA - cash interest - cash tax - capex +/- working capital (device financing, securitisation).

| Metric | Formula | Unit | Tier |
|---|---|---|---|
| Net adds (accounts, phone, broadband, lines) | end - begin (adj. for M&A) | 000s | release B |
| Churn | disconnects / avg base / months | %/month | release B |
| ARPA / ARPU | service revenue / avg accounts or users / 3 | $/month | release B |
| Service revenue growth | y/y | % | B |
| Core adj. EBITDA | company definition | $ | release B |
| Service EBITDA margin | EBITDA / service revenue | % | derived |
| Passings; penetration | customers / passings | m, % | release B |
| Capex intensity | capex / service or total revenue | % | A |
| FCF; FCF per share | company definition | $ | release B / A |
| EBITDA - capex | | $ | derived |
| Net debt / LTM EBITDA | | x | release B |
| Dividend payout | dividends / FCF | % | A |
| Contract cost asset | capitalised acquisition cost | $ | `CapitalizedContractCostNet` A (TMUS, VZ, CMCSA, CHTR) |

- Valuation: EV/EBITDA; FCF yield and per-share FCF; dividend yield; DCF; SOTP incl. towers/fibre JVs/spectrum.
- Consensus quoted on: net adds, service revenue, core EBITDA, FCF, EPS, capex.
- Between-quarter data: FCC auction/broadband data, intra-quarter investor-conference updates, app/panel porting data (paid), CTIA annual survey.

### Gaps
- Verizon and AT&T Q3 2026 metrics and definitions were not retrieved.

## Retail and e-commerce (WMT, COST, HD; AMZN segmented)

### Takeaway
Revenue = comparable sales on the existing base plus non-comp stores and e-commerce; margin and inventory turns drive EPS and cash; membership and advertising are separate high-margin lines.

### Cited Findings
- Comparable sales cover stores open a year or more and decompose into traffic and ticket; inclusion of online sales is inconsistent across retailers — [Umbrex](https://umbrex.com/resources/industry-analyses/how-to-analyze-a-retail-company/comparable-store-sales-analysis/)
- Walmart Q3 FY27 (release 19 Nov 2026): Walmart US comp ex fuel 2.9% (4.5% prior year) = transactions 1.5% + ticket 1.4%; global e-commerce +17%; advertising +25%; membership fee revenue +17%; inventory $70.6bn (+8.1%); ROI 15.4%; FY27 guide net sales +4.9-5.2%, adjusted operating income +8.0-8.6% (cc). Comps include stores open 12 months incl. remodels and relocations. ROI = (operating income + interest income + D&A + rent, TTM) / average invested capital. FCF = OCF - PP&E payments — [WMT release](https://www.sec.gov/Archives/edgar/data/104169/000010416926000168/earningsreleasefy27q3.htm)
- Costco FQ4-26: net sales $93.9bn (+11.2%); comp +9.4% (adjusted for gas and FX +6.7%); traffic +3.3%; adjusted ticket +3.3%; digitally-enabled comp +19.5%; membership fees $1.85bn; deferred membership fees $3.0bn — [COST release](https://www.sec.gov/Archives/edgar/data/909832/000090983226000084/costex9918-k92426.htm)
- Census advance estimate: October 2026 retail and food services $748.2bn, +0.2% m/m (+/-0.4); Aug-Oct +6.4% y/y — [Census releases](https://www.census.gov/retail/sales.html), [summary](https://stockanalysis.com/news/us-retail-sales-rise-october-2026/)

### Inferences
Chain: sales = prior comp base x (1 + comp) + new/closed store contribution + e-commerce outside comp + FX; stores_end = begin + openings - closures; GM = sales x GM% (price, mix, shrink, freight, tariffs); SG&A (leverage point vs comp) + D&A + pre-opening -> EBIT + membership/ad income -> interest -> tax -> shares -> EPS. Inventory = COGS / turns; payables ratio; FCF = OCF - capex (new stores, remodels, fulfilment). E-commerce: GMV, 1P vs 3P, seller services, ads, subscriptions, fulfilment and shipping cost per unit.

| Metric | Formula | Unit | Tier |
|---|---|---|---|
| Comparable sales | sales growth of comp base | % | release B |
| Traffic, ticket | (1+traffic)(1+ticket) - 1 = comp | % | release B |
| Store count, square footage | reported | #, m sq ft | release/10-K B (`NumberOfStores` rarely A) |
| Sales per sq ft | TTM store sales / avg selling sq ft | $ | derived |
| E-commerce growth / penetration | y/y; e-com / sales | % | B |
| Gross margin | GP / net sales | % | A |
| SG&A rate | SG&A / net sales | % | A |
| Operating margin | EBIT / sales | % | A |
| Inventory turns | COGS TTM / avg inventory | x | A |
| GMROI | gross margin $ / avg inventory at cost | x | derived |
| Inventory vs sales growth | difference | pts | A |
| Payables ratio | AP / inventory | % | A |
| ROIC | company definition | % | release B |
| Membership fee / ad revenue | reported | $, % | B |
| Lease-adjusted leverage | (debt + lease liabilities) / EBITDAR | x | A + B |

- Valuation: forward P/E and EV/EBITDA (EBITDAR for lease-heavy); FCF yield; for AMZN SOTP or EV/operating cash flow.
- Consensus quoted on: comparable sales, EPS, revenue, gross/operating margin, annual guide.
- Between-quarter data: Census monthly advance retail sales; Costco and a few others publish monthly sales releases (not verified this session); [NRF/CNBC Retail Monitor](https://nrf.com/media-center/press-releases/cnbc-nrf-retail-monitor-shows-another-month-of-sales-growth-in-october) monthly; card and foot-traffic panels (paid).

### Gaps
- Amazon, Home Depot release data, and sales-per-square-foot definitions by company were not retrieved.

## Restaurants (MCD, CMG, DPZ; also SBUX, YUM)

### Takeaway
Two economics must be separate: company-operated (AUV x units, four-wall margin) and franchised (systemwide sales x royalty/rent rate); unit growth plus comps drive systemwide sales.

### Cited Findings
- McDonald's Q3 2026: global comps +1.5% (US -0.2%, IOM +1.4%, IDL +4.2%); systemwide sales +4% to over $38bn; franchised margins $3,800m; company-operated margins $392m; operating margin 47.6%; net unit expansion ~2.5% contribution to 2026 systemwide growth; FY26 FCF conversion low-to-mid 80%. Comps cover franchised and company restaurants open at least 13 months, constant currency; systemwide sales include franchisee sales that are not revenue; franchised margin = franchised revenue less franchised occupancy costs; FCF = OCF - capex — [MCD release](https://www.sec.gov/Archives/edgar/data/63908/000006390826000080/exhibit991-9302026.htm)
- Chipotle Q3 2026: revenue $3.3bn (+9.6%); comps +2.1% (transactions +0.8%, average check +1.3%); restaurant-level margin 23.3% (24.5%); operating margin 13.7%; digital 38.8% of food and beverage revenue; average restaurant sales about $3.1m; FY26 guide low-single-digit comps, 350-370 openings. Average restaurant sales = trailing-12-month food and beverage revenue for company restaurants open 12+ full months; restaurant-level margin = revenue less direct restaurant operating costs, % of revenue; comp base 13 full months — [CMG release](https://www.sec.gov/Archives/edgar/data/1058090/000105809026000103/cmg-20261028xex991.htm)
- Black Box Intelligence (reported Nov 2026): chains have lost 21% of comparable traffic since 2018; growth mostly from check — [Vinetur](https://www.vinetur.com/en/20261114111060/restaurant-chains-have-lost-21-of-comparable-traffic-since-2018.html); monthly reviews at [Black Box](https://blackboxintelligence.com/blog/restaurant-industry-in-review-trends-from-october-2025/)

### Inferences
Chain: company sales = avg company units x AUV (rolled by comp) ; franchise revenue = franchised systemwide sales x (royalty % + rent %) + fees; advertising fund revenue and matching expense; supply-chain revenue (DPZ). Restaurant costs: food/beverage/packaging, labour, occupancy, other, each % of company sales -> G&A, D&A, pre-opening -> EBIT -> interest (large for refranchised, negative-equity firms) -> tax -> shares -> EPS. FCF = OCF - (new unit capex x openings + maintenance/remodel); refranchising proceeds separate.

| Metric | Formula | Unit | Tier |
|---|---|---|---|
| Same-store sales | comp base growth | % | release B |
| Traffic, check | decomposition | % | release B |
| Systemwide sales | company + franchisee sales | $ | release B |
| Unit count; net unit growth | (end - begin) / begin | #, % | release B (`NumberOfRestaurants` MCD, CMG A) |
| Franchise mix | franchised units / total | % | B |
| AUV | TTM sales / avg mature units | $m | release/FDD B-C |
| Restaurant-level margin | (company sales - restaurant costs) / company sales | % | release B |
| Food and labour cost ratios | cost / company sales | % | B |
| Effective royalty rate | franchise royalties / franchised sales | % | derived |
| New-unit cash-on-cash return | year-2 four-wall EBITDA / net build cost | % | deck C |
| G&A / systemwide sales | | % | derived |
| Operating margin; FCF conversion | EBIT/revenue; FCF/net income | % | A/B |
| Lease-adjusted leverage | (debt + leases) / EBITDAR | x | derived |

- Valuation: EV/EBITDA (franchisors trade on higher multiples for asset-light cash flow), P/E, FCF yield; unit-growth DCF for growth chains.
- Consensus quoted on: same-store sales (by segment), EPS, restaurant-level margin, unit openings.
- Between-quarter data: Census food-services-and-drinking-places line (monthly), Black Box/Technomic comps (mostly paid), BLS food and labour CPI, USDA commodity prices, foot-traffic panels (paid).

### Gaps
- Domino's, Starbucks and Yum current releases not retrieved; no sourced restaurant multiple benchmark used.

## Consumer packaged goods (PG, KO, PEP; also CL, GIS, MDLZ, KHC)

### Takeaway
Revenue is an organic-growth bridge (volume + price + mix) plus FX and M&A by segment; margin bridge (commodities, pricing, productivity, advertising) drives core EPS; scanner data gives intra-quarter reads.

### Cited Findings
- P&G fiscal Q1 2027 (ended Sep 2026): net sales $23.3bn (+4%), organic +4% = volume +2, mix +1, price minor; organic excludes FX and acquisitions/divestitures; core EPS $2.00; FCF productivity 93% = (OCF - capex) / net earnings; FY guide 85-90%; over $10bn dividends and ~$5bn buybacks — [PG release](https://www.sec.gov/Archives/edgar/data/80424/000008042426000250/fy2627q1jas8-kexhibit991.htm)
- Coca-Cola Q3 2026: organic revenue +7% = concentrate sales +7 and price/mix +1 (rounded components); unit case volume +5%; concentrate shipments ran 2 points ahead of case volume; EPS $0.93, comparable $0.91; FY26 FCF at least $13.0bn. "Concentrate sales" measures concentrate sold to bottlers in unit-case equivalents — [KO release](https://www.sec.gov/Archives/edgar/data/21344/000162828026067403/a2026q3earningsreleaseex-9.htm)
- Circana delivers weekly retailer POS data (16 retailers, 1,000+ market areas) on Mondays (paid) — [Circana](https://www.circana.com/post/circana-launches-day-1-delivery-last-week-s-retailer-pos-data-every-monday)

### Inferences
Chain: segment sales_t = prior-year x (1 + volume + price + mix) x (1 + FX) +/- M&A; GM% bridge = prior GM + pricing + productivity - commodity/tariff inflation +/- mix and FX; SG&A split advertising vs overhead -> core operating profit -> interest, equity-method income (large for KO, PEP bottlers) -> tax -> noncontrolling interest -> shares -> core EPS. FCF = OCF - capex; working capital typically negative cycle.

| Metric | Formula | Unit | Tier |
|---|---|---|---|
| Organic sales growth | reported - FX - M&A | % | release B |
| Volume, price, mix | bridge components | % pts | release B |
| Unit case / pound volume | physical units growth | % | release B |
| Market share (value, volume) | brand sales / category | %, bps change | scanner D; commentary C |
| Gross margin and bps change | GP / sales | %, bps | A |
| Advertising intensity | ad expense / sales | % | `AdvertisingExpense` A (mostly annual) |
| SG&A rate | SG&A / sales | % | A |
| Core/comparable operating margin | non-GAAP | % | release B |
| Core EPS growth, currency-neutral | company definition | % | release B |
| FCF productivity | (OCF - capex) / net earnings | % | A |
| Cash conversion cycle | DIO + DSO - DPO | days | A |
| Net debt / EBITDA | | x | derived |
| ROIC | NOPAT / invested capital | % | derived |
| Cash returned | dividends + buybacks | $ | A |

- Valuation: forward P/E (core EPS) and EV/EBITDA relative to staples peers and history; dividend yield; DCF.
- Consensus quoted on: organic sales growth (with price vs volume split), gross margin, core EPS.
- Between-quarter data: Circana and NielsenIQ scanner data (paid; weekly or four-week), CPI food-at-home and household categories (BLS), commodity prices, Census retail sales, TTB/brewer shipment data for alcohol.

### Gaps
- PepsiCo and other food company releases not retrieved; NielsenIQ cadence and a CPG valuation benchmark were not sourced.

## Which valuation and consensus conventions apply across categories?

### Takeaway
Multiples follow the economics: revenue/FCF for growth software, through-cycle earnings for semis, EV/EBITDA for capital-heavy telecom, P/E and EV/EBITDA for consumer. Evidence gathered for these conventions is thin, so treat them as configurable defaults.

### Cited Findings
- Siblis lists EV/Sales as the key multiple for software and biotechnology and EV/EBITDA for most other industries — [Siblis](https://siblisresearch.com/valuation-multiples-by-industry/)
- Damodaran publishes free industry EV/EBITDA datasets (January 2026 vintage) usable as machine-readable reference points — [Damodaran](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/vebitda.html)
- Visible Alpha (S&P Global) offers broker-level KPI consensus across industries; access is commercial — [Visible Alpha](https://visiblealpha.com/industry-kpi-forecasts/)

### Inferences
- A free-by-machine tool will not have sell-side consensus; it can store company guidance (8-K ex-99, tier B) as the comparison column, and leave consensus as a pluggable paid input.
- Each template should carry: default valuation method, headline consensus fields (listed per category), a guidance block, and a between-quarter indicator block with source, frequency, lag and licence tier.
- Always store the company's own metric definition with the value: FCF, churn, comps, take rate and RPO/backlog differ between the filers quoted above.

### Gaps
- No bank training-provider model guides (Wall Street Prep and similar) were retrieved; modelling chains, most formulas and per-category valuation/consensus conventions above are the researcher's domain synthesis, marked as inferences.
- No free consensus source was identified or tested.
