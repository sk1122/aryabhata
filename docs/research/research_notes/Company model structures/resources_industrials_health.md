# Company model structures: energy, materials, utilities, industrials, transport, health care (US-listed, as of 26 Nov 2026)

How to read: "Cited Findings" carry a link; most rest on search-result summaries, not full-page reads. "Inferences" hold the model templates: standard analyst practice from model background knowledge, NOT verified against a source unless linked. Treat formulas, XBRL tag names, ticker choices and agency URLs written there as candidates to verify. Template columns are periods; rows run drivers -> revenue -> costs -> EBITDA -> EPS -> cash flow -> valuation.

## Cross-cutting: machine-readable data and template selection

### Takeaway
Consolidated US-GAAP facts are free through SEC APIs, but segment, product and other dimensional facts and company-specific tags (where most sector KPIs sit) are not in those APIs. GICS gives clean template routing but is licensed per company; SIC is free but coarse (it cannot separate pharma from clinical biotech).

### Cited Findings
- data.sec.gov needs no key. Endpoints: `/submissions/CIK##########.json`, `/api/xbrl/companyfacts/CIK##########.json`, `/api/xbrl/companyconcept/CIK##########/us-gaap/{Tag}.json`, `/api/xbrl/frames/us-gaap/{Tag}/USD/CY2019Q1I.json`; bulk `companyfacts.zip` and `submissions.zip` rebuilt nightly about 3 a.m. ET — [SEC API docs](https://www.sec.gov/search-filings/edgar-application-programming-interfaces)
- The XBRL APIs carry only non-custom taxonomies (us-gaap, ifrs-full, dei, srt) and facts that apply to the entire filing entity — [SEC API docs](https://www.sec.gov/search-filings/edgar-application-programming-interfaces)
- Financial Statement and Notes Data Sets give numeric facts from statements and notes with a DIM table of XBRL dimensions (tab-delimited) — [SEC](https://www.sec.gov/data-research/financial-statement-notes-data-sets), [documentation](https://www.sec.gov/dera/data/fsnds.pdf)
- SIC list (titles verbatim from SEC) — [SEC SIC code list](https://www.sec.gov/search-filings/standard-industrial-classification-sic-code-list)
- GICS 8-digit sub-industry codes (methodology file dated 2025-02-20) — [MSCI GICS methodology](https://www.msci.com/indexes/documents/methodology/1_MSCI_Global_Industry_Classification_Standard_GICS_Methodology_20250220.pdf)
- S&P DJI and MSCI opened a GICS structure consultation on 17 Jul 2026, closing 30 Oct 2026, with results due November 2026; headline topics are AI/software/fintech/investment companies and it may end with no change — [S&P press release](https://press.spglobal.com/2026-07-17-S-P-DOW-JONES-INDICES-AND-MSCI-ANNOUNCE-CONSULTATION-ON-POTENTIAL-CHANGES-TO-THE-GLOBAL-INDUSTRY-CLASSIFICATION-STANDARD-GICS-R)

### Inferences
Routing table (SIC titles and GICS codes sourced above; the assignment of codes to templates is my judgement).

| Template | SIC | GICS sub-industry |
|---|---|---|
| E&P | 1311 (1382) | 10102020 |
| Integrated / refining | 2911 | 10102010, 10102030 |
| Midstream | 4610, 4922, 4923 (some file as 1311, 5171) | 10102040 |
| Metals and mining | 1000, 1040, 1090, 1220, 1221, 1400, 3310, 3312, 3317, 3330, 3334, 3341, 3350 | 15104010, 15104020, 15104025, 15104030, 15104040, 15104045, 15104050; coal 10102050 |
| Chemicals | 2800, 2810, 2820, 2821, 2851, 2860, 2870, 2890, 2891 | 15101010, 15101020, 15101030, 15101040, 15101050 |
| Regulated utility | 4911, 4923, 4924, 4931, 4932, 4941 | 55101010, 55102010, 55103010, 55104010 |
| IPP | 4911, 4991 (SIC cannot split from regulated) | 55105010, 55105020 |
| Industrials / machinery | 35xx (not 357x computers), 36xx electrical subset (3612-3629) | 20104010, 20104020, 20105010, 20106010, 20106015, 20106020 |
| Aerospace / defence | 3720, 3721, 3724, 3728, 3760, 3812, 3730 | 20101010 |
| Airlines | 4512, 4522 (4513 is courier) | 20302010 |
| Autos | 3711, 3713, 3714 (dealers 5500 need own template) | 25102010, 25102020, 25101010, 25101020 |
| Homebuilders | 1520, 1531 | 25201030 |
| Large pharma | 2834 (2836) | 35202010 |
| Clinical biotech | 2836, 2834, 8731 | 35201010 |
| Devices / services | 3841-3845, 3851, 8000-8093, 6324, 5047, 5122 | 35101010, 35101020, 35102010, 35102015, 35102020, 35102030, 35103010 (tools 35203010 separate) |

Selection logic for software:
- Prefer a manual per-ticker override, then GICS if licensed, then SIC plus tag heuristics.
- Pharma vs clinical biotech: SIC 2834/2836 and revenue test (product revenue immaterial against R&D -> clinical template). GICS "Biotechnology" includes large commercial names, so revenue test applies there too.
- Utility vs IPP: presence of regulatory asset/liability facts -> regulated; absent -> IPP; mixed companies need both segments (SOTP).

Base three-statement tags common to all (candidates, verify per filer): `RevenueFromContractWithCustomerExcludingAssessedTax` / `Revenues`, `OperatingIncomeLoss`, `InterestExpense`, `IncomeTaxExpenseBenefit`, `NetIncomeLoss`, `EarningsPerShareDiluted`, `WeightedAverageNumberOfDilutedSharesOutstanding`, `NetCashProvidedByUsedInOperatingActivities`, `PaymentsToAcquirePropertyPlantAndEquipment` / `PaymentsToAcquireProductiveAssets`, `DepreciationDepletionAndAmortization`, `CashAndCashEquivalentsAtCarryingValue`, `LongTermDebt`.

Source tiers: (A) XBRL API = consolidated GAAP; (B) FSN data sets = dimensional/segment; (C) 8-K Item 2.02 Exhibit 99.1 = non-GAAP KPIs, free but unstructured HTML, needs parsing; (D) regulator/agency feeds; (E) paid only = consensus (FactSet, LSEG, Visible Alpha, Bloomberg) and most commodity assessments (Platts, Argus, Fastmarkets, LME real time).

### Gaps
- Script calls to sec.gov returned HTTP 403 with a generic User-Agent (no contact details were sent), so per-ticker SIC codes and actual XBRL tag coverage were not checked. A product should declare its own User-Agent and run companyconcept/frames checks on every tag listed here.
- GICS 2026 consultation outcome not found.
- No free consensus source identified for any category. S&P Global's KPI guide page returned 403; Visible Alpha guides are registration-gated.

## 1. Oil and gas exploration and production

### Takeaway
Model volumes by product times benchmark-plus-differential prices (plus hedges), per-BOE costs, and reinvestment; value on EV/EBITDAX, FCF yield and reserve NAV.

### Cited Findings
- SEC reserves use a 12-month average of first-of-month prices, not a year-end spot — [SEC compliance guide](https://www.sec.gov/info/smallbus/secg/oilgasreporting-secg.htm)
- Reg S-K Subpart 1200 replaced Industry Guide 2; definitions come from S-X Rule 4-10(a); Item 1202 permits (does not require) a price sensitivity table — [eCFR 229.1200](https://www.ecfr.gov/current/title-17/chapter-II/part-229/subpart-229.1200), [Item 1202](https://www.ecfr.gov/current/title-17/chapter-II/part-229/subpart-229.1200/section-229.1202)
- EBITDAX = EBITDA + exploration expense (comparability across successful-efforts and full-cost). Multiples: EV/EBITDAX, EV/proved BOE, EV/(BOE/d), EV/net acre. Reserve NAV = PV(production revenue) - PV(opex) - PV(capex) + undeveloped acreage value, run on strip, analyst deck and stress prices. PV-10 discounts proved-reserve net revenue at 10% — [training guide](https://ibinterviewquestions.com/guides/valuation-investment-banking/oil-gas-valuation-reserve-based-nav-pv10-ebitdax). Caveat: that page also equates PV-10 with the standardized measure; normally the standardized measure is after income tax and PV-10 pre-tax.

### Inferences
Revenue build: for oil, NGL, gas: volume (base decline + wells turned-in-line x type curve; or guidance) x (WTI or Henry Hub or % of WTI for NGL, + basin differential) + realized hedge settlements. Differences from base model: volume/price build; DD&A per BOE (unit of production); exploration expense; impairments; derivative mark-to-market excluded from adjusted figures; deferred vs cash tax; reserve roll-forward schedule.

| Metric | Formula | Unit |
|---|---|---|
| Production | (oil bbl + NGL bbl + gas mcf/6) / days | MBOE/d |
| Realized price | product revenue / volume (show pre- and post-hedge) | $/bbl, $/mcf, $/BOE |
| Lease operating expense | LOE / BOE (same for GP&T, cash G&A) | $/BOE |
| Cash netback | realized $/BOE - LOE - GP&T - production tax - cash G&A | $/BOE |
| EBITDAX | NI + interest + tax + DD&A + exploration + impairments +/- noncash hedges | $m |
| F&D cost | (exploration + development cost) / (extensions + discoveries + revisions); FD&A adds acquisitions | $/BOE |
| Reserve replacement | reserve additions / production | % |
| Reserve life | proved reserves / annual production | years |
| Recycle ratio | cash netback / F&D | x |
| Reinvestment rate | capex / operating cash flow before working capital | % |
| FCF and yield | CFO before WC - capex; / market cap | $m, % |
| Leverage | net debt / trailing EBITDAX | x |

Chain: price deck -> realized price -> revenue - cash costs = EBITDAX -> DD&A, exploration, interest, tax -> adjusted EPS; CFO - capex = FCF -> base+variable dividend, buybacks, debt paydown -> share count. Outside inputs: WTI, Brent, Henry Hub, NGL, basis (Waha etc.), futures strip, service cost inflation, rig count.

Valuation: EV/EBITDAX (forward), FCF yield, NAV per share (PDP + undeveloped inventory). Consensus quoted on: CFPS, EBITDAX, adjusted EPS, FCF, production, capex.

Between quarters: EIA Weekly Petroleum Status Report ([page](https://www.eia.gov/petroleum/supply/weekly/); Wednesdays after 10:30 ET, holiday shifts); EIA Weekly Natural Gas Storage Report (Thursdays 10:30 ET per search summary); EIA STEO and drilling data (eia.gov); Baker Hughes rig count (weekly); state production filings (Texas RRC, North Dakota, New Mexico). All free.

Sources by metric: 10-K supplemental oil and gas disclosures (ASC 932: reserves, costs incurred, standardized measure), mostly dimensional -> FSN data sets; volumes, realized prices, unit costs, hedges, guidance -> 8-K release tables and supplements. Candidate tags: `ExplorationExpense`, `OilAndGasPropertySuccessfulEffortMethodNet`, `OilAndGasPropertyFullCostMethodNet`, `AssetRetirementObligation`, `srt:ProvedDevelopedAndUndevelopedReservesNet` (units are volumes, tagged by product axis).
Example of dimensional reserve layout: [filing R-page](https://www.sec.gov/Archives/edgar/data/789933/000078993322000015/R99.htm).

Tickers: EOG, FANG, DVN.

### Gaps
- No sourced definition of recycle ratio, netback or F&D found; formulas above are unverified.
- Exact srt reserve tag names not confirmed.

## 2. Integrated oil and refining

### Takeaway
Refining is throughput times (benchmark crack x capture) less opex; integrateds are a segment sum (upstream, refining/marketing, chemicals, corporate) valued on cash flow and SOTP.

### Cited Findings
- 3-2-1 crack: value of 2 bbl gasoline + 1 bbl diesel minus 3 bbl crude, divided by 3. EIA's crack series use New York Harbor RBOB, ULSD and jet spot prices minus Dated Brent — [EIA Today in Energy, 15 Jul 2026](https://www.eia.gov/todayinenergy/detail.php?id=67865)
- 2026 margins are extreme: US Gulf Coast 3-2-1 averaged about $71/bbl in September and $65/bbl early October (secondary, search summary) — [RBN](https://rbnenergy.com/daily-posts/analyst-insight/usgc-crack-spread-turns-down-volume-after-september-rally). Do not use 2026 as mid-cycle.
- S&P Global names the crack spread as the swing factor in 2026 refiner profit forecasts — [S&P Global, 2 Sep 2026](https://www.spglobal.com/market-intelligence/en/news-insights/research/2026/09/us-refiners-set-for-sharp-2026-profit-growth-as-global-fuel-markets-tighten)

### Inferences
Revenue is large pass-through; model margin, not revenue. Refining by region: throughput x realized margin/bbl - opex - turnaround - D&A; plus midstream, marketing, renewables, chemicals segments. Integrated adds E&P build (section 1) with Brent exposure and equity-affiliate income. Extras: LIFO/inventory effects, RIN costs, turnaround calendar, noncontrolling interests (MPLX-type).

| Metric | Formula | Unit |
|---|---|---|
| Throughput | crude + other feedstock / days | Mb/d |
| Utilization | crude run / nameplate crude capacity | % |
| 3-2-1 benchmark | (2 x gasoline$/gal x 42 + 1 x distillate$/gal x 42 - 3 x crude$/bbl) / 3 | $/bbl |
| Realized refining margin | (refining revenue - cost of crude and feedstock) / throughput | $/bbl |
| Capture rate | realized margin / benchmark indicator margin | % |
| Cash opex | refining opex ex D&A / throughput | $/bbl |
| Refining EBITDA/bbl | segment EBITDA / throughput | $/bbl |
| Upstream production (integrated) | as E&P | MBOE/d |
| ROCE | (NI + after-tax interest) / avg capital employed | % |
| Net debt to capital | net debt / (net debt + equity) | % |
| Cash flow ex WC | CFO - working capital change | $bn |
| Distribution payout | (dividends + buybacks) / CFO | % |

Chain: crude benchmarks, cracks, differentials (WTI-Brent, heavy sour), natural gas, RINs -> segment margins -> adjusted earnings -> EPS; CFO - capex -> dividends/buybacks. Use company-published earnings sensitivities ($ earnings per $1 move) as driver coefficients.

Valuation: refiners EV/EBITDA on mid-cycle margins, FCF yield, SOTP (with midstream stake at market). Integrated: EV/DACF (EV / (CFO ex WC + after-tax interest)), P/CF, dividend yield, SOTP/NAV. Consensus: adjusted EPS, CFPS, EBITDA.

Between quarters: EIA WPSR (inventories, runs, utilization, product supplied) ([page](https://www.eia.gov/petroleum/supply/weekly/)); EIA spot prices to compute cracks; EPA RIN data. Sources: XBRL consolidated (`InventoryLIFOReserve`, `CostOfRevenue` candidates); segments via FSN; operating statistics and indicator margins only in releases/supplements.

Tickers: XOM, CVX (integrated); VLO, MPC, PSX (refining).

### Gaps
- No source for capture-rate definition; each refiner defines its own indicator margin, so store the company's definition with the series.

## 3. Midstream

### Takeaway
Fee-based volume x tariff model; headline is Adjusted EBITDA, then distributable cash flow, coverage and leverage; EV/EBITDA plus yield valuation.

### Cited Findings
- Midstream is mainly valued on EV/EBITDA and DCF given fee-based cash flows — [training guide](https://ibinterviewquestions.com/guides/valuation-investment-banking/oil-gas-valuation-reserve-based-nav-pv10-ebitdax)
- Most names target net debt / adjusted EBITDA of 3x-4x — [VettaFi/ETF Trends](https://www.etftrends.com/energy-infrastructure-content-hub/2025-midstream-mlp-leverage-ratios-signal-flexibility/)
- Enterprise Products Q4 2025: operational DCF $2.16bn, coverage 1.8x; leverage target 3.0x +/-0.25x, actual 3.3x at year-end 2025 — [Yahoo Finance](https://finance.yahoo.com/news/why-enterprise-products-partners-shadow-123517173.html)
- Energy Transfer's DCF described as operating cash flow less maintenance capex (journalist simplification) — [Motley Fool](https://www.fool.com/investing/2026/02/20/time-buy-energy-transfer-growth-projects-stock/)

### Inferences
Revenue: by segment, volume x fee/tariff (take-or-pay minimums, inflation escalators) + commodity-sensitive gross margin (marketing, NGL frac spreads) + equity-method distributions. Project schedule: capex, in-service date, EBITDA contribution. Gross revenue is pass-through heavy; model segment margin. C-corps vs MLPs differ in tax and per-share/unit basis; handle NCI and preferred units.

| Metric | Formula | Unit |
|---|---|---|
| Throughput | pipeline, gathering, processing, frac, export volumes | Bcf/d, MMb/d |
| Adjusted gross margin | revenue - cost of product | $m |
| Adjusted EBITDA | NI + interest + tax + D&A +/- noncash items + JV adjustments | $m |
| DCF | adj. EBITDA - cash interest - cash tax - maintenance capex - preferred distributions | $m |
| DCF per unit/share | DCF / diluted units | $ |
| Coverage | DCF / distributions declared | x |
| Leverage | net debt / LTM adj. EBITDA | x |
| FCF after distributions | CFO - growth and maintenance capex - distributions | $m |
| Build multiple | growth capex / incremental annual EBITDA | x |
| Fee-based share | fee-based margin / total gross margin | % |
| Distribution yield | annualized distribution / price | % |

Chain: producer volumes (basin output, rig count), tariff escalators (FERC oil index), LNG export and power demand, commodity spreads -> EBITDA -> DCF -> distributions, buybacks, debt; EPS secondary.

Valuation: forward EV/adj. EBITDA, DCF yield, distribution yield or DDM, SOTP. Consensus: adj. EBITDA first; DCF/unit, EPS.

Between quarters: EIA weekly petroleum and gas storage, EIA monthly pipeline flows and exports; FERC Form 6 (oil pipeline) and Form 2 (gas pipeline) filings; declared distributions (8-K). Sources: all non-GAAP metrics in release reconciliations; XBRL has only GAAP totals (distribution tags vary: `DistributionMadeToLimitedPartnerDistributionsPaidPerUnit`, `PaymentsOfDividendsCommonStock` candidates).

Tickers: EPD, ET (MLPs); WMB, KMI.

### Gaps
- No primary company non-GAAP definition retrieved; DCF definitions differ by issuer.

## 4. Metals and mining

### Takeaway
Mine-by-mine (or mill-by-mill) volume, grade and cost build against metal prices; miners on P/NAV and EV/EBITDA, steel/aluminium on mid-cycle EV/EBITDA.

### Cited Findings
- S-K 1300 (adopted Oct 2018, replacing Industry Guide 7) requires summary plus material-property disclosure; resources/reserves need a qualified person's technical report summary filed as an exhibit; reserves need at least a pre-feasibility study — [SEC compliance guide](https://www.sec.gov/corpfin/secg-modernization-property-disclosures-mining-registrants)
- WGC AISC/AIC guidance (2013, updated 2018): AISC includes sustaining costs incl. corporate G&A, leases, share-based pay; by-product credits reduce it; non-sustaining growth spend, M&A and certain impairments excluded — [World Gold Council](https://www.gold.org/goldhub/research/guidance-note-non-gaap-metrics-%e2%80%93-all-sustaining-costs-and-all-costs). Income tax, financing charges and most working-capital changes excluded — [WGC press release](https://www.gold.org/news-and-events/press-releases/world-gold-council-publishes-update-its-guidance-note-non-gaap)
- P/NAV = market cap / (NPV of mining assets - net debt) — [Skillings](https://www.skillings.net/p-nav-valuation-secrets-what-it-is-why-it-matters-2026-outlook/) (low-authority; note the denominator is equity NAV)

### Inferences
Revenue: per mine ore milled x grade x recovery x payability = payable metal; x realized price (benchmark + premium - TC/RC, provisional pricing) + by-products. Streams/royalties reduce price. Steel: shipments tons x ASP by product; cost = scrap/ore/coal/energy x usage. Extras: reserve depletion, sustaining vs growth capex, reclamation, NCI/JV attribution.

| Metric | Formula | Unit |
|---|---|---|
| Attributable payable production | as above x ownership | koz, Mlb, kt |
| Head grade / recovery | contained metal / ore; recovered / contained | g/t or %, % |
| C1 cash cost | (mine + process + site G&A + TC/RC + freight - by-product credits) / payable unit | $/lb |
| AISC | cash costs + corporate G&A + sustaining capex and exploration + reclamation accretion + sustaining leases, / oz sold | $/oz |
| AISC margin | realized price - AISC | $/oz |
| EBITDA margin or per ton (steel) | EBITDA / revenue; / tons shipped | %, $/t |
| Metal spread (steel) | ASP/t - scrap or raw material cost/t | $/t |
| Capability utilization | production / capability | % |
| Reserve life | P&P reserves (contained or ore) / annual depletion | years |
| FCF | CFO - capex | $m |
| Leverage | net debt / EBITDA | x |
| P/NAV | see above | x |

Chain: LME/COMEX/LBMA prices, premiums, FX of operating countries, diesel/power, TC/RC, China demand; steel adds HRC and scrap -> revenue - unit cost x volume -> EBITDA -> DD&A (units of production), tax and royalties -> EPS; CFO - capex -> dividends (often formula-linked).

Valuation: P/NAV (sum of mine DCFs over reserve life, long-term price deck, conventionally about 5% real for gold, higher for base metals), EV/EBITDA, FCF yield. Consensus: adj. EPS, EBITDA, production and unit cost vs guidance.

Between quarters (free, mostly unverified pointers): USGS Mineral Industry Surveys and Commodity Summaries; FRED/IMF monthly metal prices; CFTC Commitments of Traders; AISI weekly raw steel output; Census steel imports; warehouse stocks (exchanges, delayed or licensed). Sources: technical report summaries = exhibit 96 PDFs/HTML (free, unstructured; S-K 1300 XBRL not available as far as I know); production/AISC in releases only. Candidate tags: `AssetRetirementObligation`, `InventoryNet`, `DepreciationDepletionAndAmortization`.

Tickers: FCX (copper), NEM (gold), NUE (steel).

### Gaps
- No usable free data-feed findings for USGS/LME/COMEX/TC-RC. P/NAV peer levels found conflict (about 0.6x to 1.2x) and are unreliable.

## 5. Chemicals

### Takeaway
Segment price/volume/mix bridge for specialty and gases; capacity x operating rate x product-minus-feedstock spread for commodity and fertilizer; mid-cycle EV/EBITDA.

### Cited Findings
- Platts US ethane cracker margin hit a two-year low of 8.81 c/lb on 19 Nov 2025; S&P expected about 80% operating rates in H1 2026 (search summary) — [S&P Global special report](https://www.spglobal.com/energy/en/news-research/special-reports/chemicals/chemical-trends-h1-2026/rationalisation/ethylene)
- A March 2026 report said Middle East war disrupted Asian naphtha supply and cracker runs, a current distortion to spreads — [S&P Global factbox](https://www.spglobal.com/energy/en/news-research/latest-news/chemicals/030526-factbox-asias-olefins-prices-rise-as-middle-east-war-disrupts-steam-cracker-operations)

### Inferences
Revenue: prior-year segment sales x (1 + volume + price + FX + portfolio). Commodity: capacity x operating rate x price; COGS = feedstock x yield + energy + fixed. Fertilizer: tons x $/ton, gas cost. Gases: base volume + price + energy pass-through + project backlog start-ups. Extras: turnaround schedule, JV equity income, LIFO.

| Metric | Formula | Unit |
|---|---|---|
| Organic sales growth | reported growth - FX - M&A (- pass-through) | % |
| Price and volume | separate bridge terms | % |
| Operating rate | production / effective capacity | % |
| Cash spread | product price - feedstock cost per unit output - co-product credit adjustment | c/lb, $/t |
| Operating EBITDA margin | adj. EBITDA / sales | % |
| Decremental/incremental margin | change EBITDA / change sales | % |
| Gas cost (nitrogen) | gas $ / MMBtu consumed | $/MMBtu |
| ROIC | NOPAT / avg invested capital | % |
| FCF conversion | (CFO - capex) / EBITDA or net income | % |
| Leverage | net debt / EBITDA | x |
| Project backlog (gases) | contracted capex not yet on stream | $bn |

Chain: ethane, propane, naphtha, natural gas, oil/gas ratio, product contract prices, global capacity additions, PMI/auto/housing/crop demand -> spreads and volume -> EBITDA -> D&A, interest, tax -> adj. EPS; FCF -> dividend.

Valuation: commodity EV/mid-cycle EBITDA, FCF and dividend yield, replacement cost; specialty/gases higher EV/EBITDA and P/E. Consensus: adj. EPS, operating EBITDA (quarterly guide).

Between quarters: EIA ethane/propane/gas prices and inventories (free); Fed G.17 chemical production (free); USDA crop prices and planted acres (fertilizer); ACC weekly indicators; ICIS/Platts prices paid. Sources: bridges and segment EBITDA in releases; XBRL consolidated only.

Tickers: DOW, LYB (commodity), LIN (gases), CF (fertilizer).

### Gaps
- No sourced findings on chemical valuation multiples, ACC releases or free ethylene price series.

## 6. Regulated utilities and independent power producers

### Takeaway
Utilities: EPS = rate base x equity share x earned ROE, less parent drag, over a growing share count; value on forward P/E vs peers. IPPs: hedged generation margin plus capacity and retail; value on EV/EBITDA and FCF per share.

### Cited Findings
- Current rate-base growth plans (Q4 2025 calls): Sempra about $57bn to $97bn by 2030 (about 11% CAGR) — [transcript](https://www.fool.com/earnings/call-transcripts/2026/02/26/sempra-sre-q4-2025-earnings-call-transcript/); PPL 10.3% through 2029, FFO/debt 16-18%, 2026 EPS $1.90-1.98 — [transcript](https://www.fool.com/earnings/call-transcripts/2026/02/20/ppl-ppl-q4-2025-earnings-call-transcript); CMS 10.5% through 2030, 2026 adj. EPS $3.83-3.90, 6-8% growth — [transcript](https://www.fool.com/earnings/call-transcripts/2026/02/05/cms-energy-cms-q4-2025-earnings-call-transcript); Exelon 7.9% through 2029, earned ROE about 9.4% since 2022 — [transcript](https://www.aol.com/articles/exelon-exc-q4-2025-earnings-171855042.html)
- PJM 2028/29 capacity auction cleared at the $325/MW-day cap, about 6.8 GW short of the 20% reserve target — [Utility Dive](https://www.utilitydive.com/news/pjm-capacity-auction-price-cap-reserve-shortfall/825282/); Vistra cleared about 10,924 MW at $325 — [Vistra release](https://www.theglobeandmail.com/investing/markets/stocks/VST/pressreleases/3310514/vistra-secures-pjm-capacity-bolstering-future-revenue-visibility/)
- EIA-930 grid monitor: free, API/CSV/XLSX, hourly demand; generation lags one day — [EIA](https://www.eia.gov/electricity/930-content/about.html)
- FERC Form 1: free; XBRL from 2021, FoxPro/DBF before — [FERC](https://www.ferc.gov/general-information-0/electric-industry-forms/form-1-electric-utility-annual-report); cleaned copies and quality warnings from [PUDL](https://docs.catalyst.coop/pudl/en/latest/data_sources/ferc1.html)

### Inferences
Regulated build: rate base(t) = rate base(t-1) + capex - depreciation - change in deferred tax liability +/- other. Utility NI = avg rate base x equity ratio x earned ROE (+ AFUDC equity). Subtract holdco interest; EPS = NI / shares including equity/ATM issuance. Revenue = O&M + D&A + taxes + return + pass-through fuel; it is an output, not the driver.
IPP build: MWh = MW x capacity factor x hours; energy margin = hedged MWh x hedge margin + open MWh x forward spread; + capacity = cleared MW x $/MW-day x days; + retail margin + contracts (data-center PPAs) + nuclear PTC - O&M - SG&A = adj. EBITDA; - interest, tax, maintenance capex = FCF before growth.

| Metric | Formula | Unit |
|---|---|---|
| Rate base and CAGR | per filings/plan | $bn, % |
| Allowed ROE / equity ratio | per rate order | % |
| Earned ROE | utility NI / avg utility equity | % |
| Regulatory lag | allowed - earned ROE | bp |
| FFO to debt | (CFO - working capital changes) / total debt (agency adjustments vary) | % |
| EPS growth | operating EPS CAGR vs guided range | % |
| Payout / yield | DPS / EPS; DPS / price | % |
| Weather-normal load growth | adjusted GWh change | % |
| Equity needs | planned issuance / market cap | % |
| Spark spread (IPP) | power $/MWh - heat rate (MMBtu/MWh) x gas $/MMBtu (clean: minus carbon cost) | $/MWh |
| Capacity factor / hedge ratio | MWh / (MW x h); hedged MWh / expected MWh | % |
| FCF before growth per share | (adj. FCF pre growth capex) / diluted shares | $ |

Outside inputs: allowed ROE trend, Treasury yields, rate case calendar, load growth; IPP: forward power, gas, capacity auctions.
Valuation: utility forward P/E premium/discount to group, SOTP by subsidiary, DDM; IPP EV/EBITDA, FCF yield, SOTP. Consensus: operating (non-GAAP) EPS for utilities; adj. EBITDA and FCF/share for IPPs.
Between quarters: state PUC dockets (free, per state), FERC eLibrary, EIA-861 (sales/customers), EIA-860/860M and 923 (plants, generation), EIA-930, ISO price and auction data, NOAA degree days. Candidate tags: `RegulatedAndUnregulatedOperatingRevenue`, `RegulatoryAssetsNoncurrent`, `RegulatoryLiabilityNoncurrent`, `PublicUtilitiesAllowanceForFundsUsedDuringConstructionCapitalizedCostOfEquity`. Rate base and allowed ROE are in investor decks and orders, not XBRL.

Tickers: NEE, DUK, SO (regulated; NEE mixed); VST, CEG, NRG, TLN (IPP).

### Gaps
- No free consolidated rate-case database found; no consensus P/E levels; no primary Vistra FCF guidance or spark-spread source; EIA-860/861 pages not retrieved.

## 7. Industrials and machinery

### Takeaway
Orders/backlog and an organic growth bridge drive sales; margins via incrementals and price/cost; forward P/E and EV/EBITDA, on mid-cycle earnings for deep cyclicals.

### Cited Findings
- Census M3 (free): advance durable goods about 18 working days after month end, full report about 23; covers shipments, inventories, orders — [Census M3](https://www.census.gov/manufacturing/m3/index.html)
- Reported growth is bridged to organic by removing FX and acquisitions/divestitures; definitions differ by issuer (medtech example) — [Merit Medical 8-K](https://www.sec.gov/Archives/edgar/data/856982/000085698226000007/mmsi-20260224xex99d2.htm)

### Inferences
Revenue by segment: prior x (1 + volume + price + FX + M&A); check against backlog roll: ending = beginning + orders - sales +/- cancellations, FX. Split original equipment vs aftermarket; dealer inventory change = retail sales vs wholesale shipments. Captive finance (CAT, DE) modelled separately (receivables, spread, provision) and excluded from industrial leverage and FCF.

| Metric | Formula | Unit |
|---|---|---|
| Organic growth | reported - FX - M&A | % |
| Orders growth | organic orders yoy | % |
| Book-to-bill | orders / sales | x |
| Backlog | roll-forward; RPO as GAAP proxy | $bn |
| Segment margin | segment profit / segment sales | % |
| Incremental margin | change in OI / change in sales | % |
| Price/cost | price realization - material, freight, tariff inflation | $m |
| Aftermarket mix | parts and service / sales | % |
| FCF conversion | (CFO - capex) / net income | % |
| ROIC | NOPAT / avg (debt + equity - cash) | % |
| Leverage | industrial net debt / EBITDA | x |
| Dealer inventory change | disclosed | $bn |

Chain: PMI, industrial production, nonresidential construction, capex cycle, farm income, mining and oil capex, steel prices, tariffs, FX -> orders -> sales x margin -> interest, tax, share count -> adj. EPS; FCF -> M&A, buybacks.
Valuation: forward P/E relative to peers/market, EV/EBITDA, FCF yield, SOTP (conglomerates, break-ups), peak/trough EPS. Consensus: adj. EPS, sales, organic growth, segment margin.
Between quarters: Census M3 and construction spending, ISM PMI (headline free, licensed redistribution), Fed G.17, USDA farm income, company dealer retail-sales 8-Ks (Caterpillar monthly series may have changed cadence; verify), AEM tractor sales. Candidate tags: `RevenueRemainingPerformanceObligation` (percentage/timing is dimensional), `ContractWithCustomerLiability`, `InventoryNet`.

Tickers: CAT, DE, PH, ETN.

### Gaps
- No source retrieved for ISM, dealer statistics or machinery valuation practice.

## 8. Aerospace and defence

### Takeaway
Backlog conversion and programme margins (with estimate-at-completion adjustments) for defence; unit delivery rates plus aftermarket for commercial aero; valued heavily on FCF.

### Cited Findings
- L3Harris Q3 2026: backlog $53.2bn (+47%), book-to-bill 3.2; 2028 FCF target cut to $3.0bn from $3.5bn — [call transcript](https://www.webull.com/news/15833194981651456)
- Northrop: five-year average book-to-bill about 1.1x; 2026 FCF guide $3.1-3.5bn — [Yahoo](https://finance.yahoo.com/news/northrop-grumman-noc-q4-2025-160040209.html)
- Boeing publishes monthly orders and deliveries — [Boeing](https://www.boeing.com/commercial/#/orders-deliveries). October 2026 delivery counts conflict: 46 per [CAPA](https://centreforaviation.com/news/boeing-reports-165-commercial-aircraft-orders-and-46-deliveries-for-oct-2026-1379316) (headline), 49 (524 year to date) per [AirDataNews](https://www.airdatanews.com/boeing-delivers-48-aircraft-in-october-as-orders-reach-165/), whose URL slug says 48
- DoD announces contracts of $7.5m and above daily (seen via reposts) — [ClearanceJobs](https://news.clearancejobs.com/2025/03/31/boeing-lands-2-45b-boost-to-c-17-sustainment-contract-total-now-7-6b/)

### Inferences
Defence revenue: backlog x conversion rate + in-year book-and-burn, by segment, constrained by appropriations. Commercial: deliveries by programme x price or ship-set content (suppliers) + aftermarket (flight hours, fleet age). Extras: cumulative catch-up adjustments, loss provisions, FAS/CAS pension adjustment, customer advances, programme inventory and tooling.

| Metric | Formula | Unit |
|---|---|---|
| Total and funded backlog | disclosed | $bn |
| Book-to-bill | orders / sales | x |
| Backlog coverage | backlog / TTM sales | years |
| Organic sales growth | ex M&A/divestiture | % |
| Segment margin | segment OI / sales | % |
| Net EAC adjustments | favorable - unfavorable profit adjustments (also % of segment OI) | $m, % |
| FAS/CAS adjustment | CAS pension recovery - FAS service cost (company-defined) | $m |
| FCF, FCF/share | CFO - capex; / diluted shares | $m, $ |
| FCF conversion | FCF / net income | % |
| Deliveries | units by programme | aircraft |
| Content per aircraft | supplier revenue / OEM deliveries | $m |
| Aftermarket growth | organic aftermarket sales yoy | % |

Chain: defence budget (NDAA, appropriations, continuing resolutions), foreign military sales, OEM build rates, global RPKs -> sales x margin +/- EACs + pension -> EPS; working capital, advances, pension cash, cash taxes (R&D capitalization rules) -> FCF.
Valuation: FCF yield / price-to-FCF, EV/EBITDA, P/E; Boeing and ramp stories on DCF of normalized FCF/share. Consensus: EPS, sales, segment margin, FCF; deliveries.
Between quarters (free): DoD daily contracts (defense.gov), USAspending.gov, DSCA arms-sale notices, DoD budget documents, Boeing and Airbus monthly orders/deliveries, FAA production announcements. Candidate tags: `RevenueRemainingPerformanceObligation`; EAC and segment data dimensional or text.

Tickers: LMT, RTX, GD, NOC, BA.

### Gaps
- defense.gov and Airbus pages not retrieved. L3Harris 3.2 book-to-bill is unusually high; verify against the release.

## 9. Airlines

### Takeaway
Capacity (ASMs) x unit revenue minus unit cost (fuel separate); consensus on adj. EPS; valued on EV/EBITDAR and P/E.

### Cited Findings
- RASM = operating revenue per available seat mile; CASM-X (Southwest) = opex per ASM ex fuel and oil, special items, profit sharing — [Southwest release](https://www.southwestairlinesinvestorrelations.com/news-events/press-releases/detail/1914/)
- Exclusion sets differ: one industry CASM-ex also removes third-party business costs, hedges and mark-to-market — [SWAPA](https://www.swapa.org/globalassets/external-assets/efa/2026.q1-industry-financials.pdf)
- BTS T-100 traffic/capacity data are free, about 10 weeks lag (international about 3 months) — [BTS](https://www.bts.gov/topics/airlines-and-airports/airline-information-download), [TranStats](https://www.transtats.bts.gov/DatabaseInfo.asp?QO_VQ=EEE)
- TSA checkpoint volumes are published daily (next day) — [BTS](https://www.bts.gov/browse-statistical-products-and-data/preliminary-estimates/preliminary-estimates-enplanements-tsa)
- DOT publishes quarterly airline financial reviews — [DOT Q2 2026](https://www.transportation.gov/sites/dot.gov/files/2026-10/2026q2_Quarterly_Financial_Review_Majors.pdf)

### Inferences
Revenue: ASM x load factor = RPM; x yield = passenger revenue; + cargo + loyalty/co-brand + other. Cost: fuel = ASM / (ASM per gallon) x $/gal; non-fuel = ASM x CASM-ex. Leases, air traffic liability and loyalty deferred revenue are key balance sheet items.

| Metric | Formula | Unit |
|---|---|---|
| ASM | seats x miles flown | millions |
| RPM | revenue passengers x miles | millions |
| Load factor | RPM / ASM | % |
| Yield | passenger revenue / RPM | cents |
| PRASM | passenger revenue / ASM | cents |
| TRASM / RASM | total operating revenue / ASM | cents |
| CASM | operating expense / ASM | cents |
| CASM-ex | (opex - fuel - company exclusions) / ASM | cents |
| Fuel price | fuel expense / gallons | $/gal |
| Fuel efficiency | ASM / gallons | ASM/gal |
| Adj. pretax margin | adj. pretax income / revenue | % |
| Leverage | (debt + leases - cash) / EBITDAR, EBITDAR = EBITDA + aircraft rent | x |

Chain: jet fuel (crude + jet crack), industry capacity, demand (GDP, corporate travel), labor contracts, fleet deliveries -> ASM, TRASM, CASM -> pretax -> EPS; CFO - aircraft capex -> debt paydown.
Valuation: EV/EBITDAR, forward P/E; loyalty-program SOTP. Consensus: adj. EPS; guided capacity, TRASM, CASM-ex, fuel.
Between quarters (free): TSA daily, T-100, DOT Air Travel Consumer Report, BTS monthly fuel cost/consumption, EIA jet fuel spot, company monthly/investor-update 8-Ks. Sources: operating statistics only in release tables; Form 41 (BTS) gives carrier-level financials. Candidate tags: `FuelCosts`, `ContractWithCustomerLiabilityCurrent` (air traffic liability often custom).

Tickers: DAL, UAL, LUV.

### Gaps
- Load factor, yield definitions are standard but not separately sourced.

## 10. Autos

### Takeaway
Wholesale units x revenue per unit and an EBIT bridge, with captive finance separate; consensus on adj. EBIT, EPS, automotive FCF and deliveries.

### Cited Findings
- GM raised 2026 guidance in July: EBIT-adjusted $14-16bn, adj. automotive FCF $9.5-11.5bn — [GM Q2 2026 release](https://www.barchart.com/story/news/3378161/gm-releases-2026-second-quarter-results-raises-full-year-2026-guidance-and-declares-quarterly-dividend)
- October 2026 US light-vehicle SAAR 15.5m (September 16.0m); Cox days' supply 82 in September, vs 75 for August — [Mercer Capital, Oct 2026](https://mercercapital.com/insights/blogs/auto-dealer-valuation-insights-blog/2026/october-2026-saar/); the September note gives August as 73 — [Mercer, Sep](https://mercercapital.com/insights/blogs/auto-dealer-valuation-insights-blog/2026/september-2026-saar/)

### Inferences
OEM revenue: industry SAAR x share = retail; retail +/- dealer stock change = wholesales; x revenue per wholesale by region + finance revenue. EBIT bridge rows: volume, mix, price, cost (material, warranty, tariffs, labor), FX, EV losses, regulatory credits. Suppliers: vehicle production x content per vehicle; growth over market. EV makers: deliveries x ASP, auto gross margin ex credits, energy segment.

| Metric | Formula | Unit |
|---|---|---|
| Wholesales / retail deliveries | disclosed | k units |
| Market share | brand retail / industry | % |
| Revenue per unit | automotive revenue / wholesales | $ |
| Adj. EBIT margin (by region) | adj. EBIT / revenue | % |
| Days' supply | dealer inventory / average daily selling rate | days |
| Incentive intensity | incentives / transaction price | % |
| Adj. automotive FCF | auto CFO - capex (company adjustments) | $bn |
| Auto net cash | auto cash and securities - auto debt | $bn |
| Warranty rate | warranty accrual / auto revenue | % |
| Captive pretax / equity | finance segment pretax; leverage | $bn, x |
| Auto gross margin ex credits (EV) | (auto gross profit - credits) / (auto revenue - credits) | % |

Chain: SAAR, rates, affordability, used prices, steel/aluminum/lithium, tariffs, FX, regulation -> units and price/cost -> EBIT -> finance income, tax, shares -> EPS; auto FCF -> dividends, buybacks.
Valuation: P/E, EV(ex captive)/EBITDA, FCF yield, SOTP (captive at book; software/autonomy options). Consensus: adj. EPS, adj. EBIT, FCF; deliveries for EV names.
Between quarters: monthly/quarterly company sales releases, BEA light-vehicle sales (free; pointer unverified), NHTSA recalls API, Fed G.17 vehicle production, FRED SAAR; days' supply (Cox) and J.D. Power forecasts free only as press summaries. Candidate tags: `ProductWarrantyAccrual`; unit data only in releases.

Tickers: GM, F, TSLA.

### Gaps
- BEA, Ford guidance and revenue-per-unit sources not retrieved.

## 11. Homebuilders

### Takeaway
Communities x absorption = orders; backlog conversion plus spec sales = closings; closings x ASP less land-heavy COGS; valued on price to tangible book against ROE, and P/E.

### Cited Findings
- Absorption rate = new homes sold per actively selling community per period (1.0 per week often considered healthy); cancellation rate = share of gross orders later canceled before closing — [Zelman glossary](https://www.zelmanassociates.com/getattachment/71915fd2-3b18-40a5-ac7a-60a263d3e22a/glossary-housing-sector-terms.pdf)
- Cancellation base varies by issuer: Taylor Morrison Q3 2025 was 10.1% of beginning backlog vs 15.4% of gross orders — [transcript](https://www.fool.com/earnings/call-transcripts/2025/10/22/taylor-morrison-tmhc-q3-2025-earnings-transcript/)

### Inferences
Revenue: closings = beginning backlog x conversion (or backlog + intra-quarter spec closings); x ASP; + land sales + mortgage/title segment. Backlog(end) = begin + net orders - closings. Balance sheet is inventory/land: land spend drives CFO; interest capitalized into inventory and expensed through COGS.

| Metric | Formula | Unit |
|---|---|---|
| Net orders | gross - cancellations | homes, $ |
| Average community count | (begin + end)/2 | # |
| Absorption | net orders / avg communities / months | homes/community/month |
| Cancellation rate | cancels / gross orders (state base) | % |
| Closings and ASP | revenue / closings | homes, $k |
| Backlog | units and value | homes, $ |
| Conversion | closings / beginning backlog | % |
| Home sales gross margin | (home revenue - home COGS) / revenue; also ex impairments and interest | % |
| SG&A ratio | SG&A / home revenue | % |
| Lot supply; optioned share | lots controlled / TTM closings; optioned / controlled | years, % |
| Net debt to capital | (debt - cash) / (debt - cash + equity) | % |
| ROE; P/TBV | NI / avg equity; price / tangible BVPS | %, x |

Chain: mortgage rates, employment, existing-home inventory, lumber and labor, land cost, incentives/rate buydowns -> orders and price -> closings x margin -> SG&A, tax, buybacks -> EPS; EPS and book value -> P/TBV.
Valuation: P/TBV vs ROE (primary), forward P/E. Consensus: EPS, orders, closings, ASP, gross margin. Note off-calendar fiscal years (DHI September, LEN November).
Between quarters (free, unverified pointers): Census new residential construction and new home sales (census.gov/construction), Freddie Mac PMMS weekly, NAHB/Wells Fargo HMI, MBA applications (headline), NAR existing sales, PPI lumber. Candidate tags: `InventoryOperativeBuilders`, `InventoryWriteDown`; orders/backlog only in releases.

Tickers: DHI, LEN, PHM, NVR (NVR land-light).

### Gaps
- Census/NAHB/Freddie pages not retrieved.

## 12. Large pharma

### Takeaway
Product-by-product, region-by-region revenue with exclusivity cliffs and US price negotiation, adjusted P&L, and forward P/E cross-checked by SOTP DCF plus pipeline rNPV.

### Cited Findings
- About $400bn of revenue at the 12 largest companies faces loss of exclusivity 2026-2032 — [Oliver Wyman, Jun 2026](https://www.oliverwyman.com/our-expertise/perspectives/health/2026/jun/portfolio-discipline-the-key-to-pharma-growth.html)
- Merck expects Keytruda Medicare negotiated pricing effective January 2028 and US sales decline thereafter — [FiercePharma](https://www.fiercepharma.com/pharma/merck-expects-keytruda-fall-ira-price-cuts-2028)

### Inferences
Revenue per product: either patients x share x compliance x net price, or growth-rate line; US/ex-US split; step-down at IRA price date; LOE erosion curve (small molecules fast, biologics slower; make it a parameter); + alliance revenue, royalties. Extras: profit-share lines, acquired IPR&D charges (generally kept in non-GAAP, lumpy), intangible amortization excluded, litigation.

| Metric | Formula | Unit |
|---|---|---|
| Operational (cc) sales growth | reported - FX | % |
| Product sales | per brand | $m |
| Concentration | top product(s) / total | % |
| LOE exposure | revenue losing exclusivity by year N / total | % |
| Adj. gross margin | (sales - adj. COGS) / sales | % |
| R&D intensity | R&D / sales | % |
| Adj. operating margin | adj. OI / sales | % |
| Adj. EPS | non-GAAP | $ |
| FCF | CFO - capex | $bn |
| Leverage | net debt / adj. EBITDA | x |
| Pipeline value share | risked pipeline NPV / EV | % |

Chain: scripts and patient uptake, net price (rebates, IRA, most-favored-nation policy), exclusivity dates, approvals, FX -> product sales -> margins -> tax rate -> adj. EPS; FCF -> dividend, business development.
Valuation: forward P/E, SOTP (marketed DCF to LOE + rNPV pipeline - net debt), EV/EBITDA, dividend yield. Consensus: non-GAAP EPS, total revenue, individual product sales.
Between quarters (free): FDA Drugs@FDA, Orange Book (small-molecule patents/exclusivity), Purple Book (biologics), openFDA, advisory committee [calendar](https://www.fda.gov/advisory-committees/advisory-committee-calendar), ClinicalTrials.gov, CMS Part D/B spending and negotiation lists. Weekly script data (IQVIA) is paid. Candidate tags: `ResearchAndDevelopmentExpense`, `ResearchAndDevelopmentInProcess`, `AmortizationOfIntangibleAssets`; product revenue is dimensional (ProductOrService axis) -> FSN data sets.

Tickers: LLY, MRK, PFE.

### Gaps
- Orange/Purple Book and CMS pages not retrieved; most-favored-nation policy status not researched; consensus multiples not found.

## 13. Clinical-stage biotech

### Takeaway
No meaningful revenue: model cash runway and dilution, and value each asset by risk-adjusted NPV tied to a dated catalyst list.

### Cited Findings
- BIO/Biomedtracker 2006-2015: Phase I transition 63.2%, Phase II 30.7%, likelihood of approval from Phase I about 10% (oncology about 5%, hematology about 26%); NMEs 6.3% — [BIO report copy](https://cdn.vanderbilt.edu/t2-main/medschool-prd/wp-content/uploads/sites/106/2025/05/BiomedtrackerPDF.pdf), [BIO](https://go.bio.org/ClinicalDevelopment.html)
- Disease-level success rates can deviate from therapeutic-area averages — [Nature Reviews Drug Discovery, 2019](https://media.nature.com/original/magazine-assets/d41573-019-00124-6/d41573-019-00124-6.pdf)
- No official list of PDUFA goal dates exists; sponsors announce them, and extensions move them — [MarketChameleon guide](https://marketchameleon.com/Learn/pdufa-dates)
- ClinicalTrials.gov API v2 (`https://clinicaltrials.gov/api/v2/studies`) is free; classic API retired 2024 — [NLM](https://www.nlm.nih.gov/pubs/techbull/ma24/ma24_clinicaltrials_api.html)

### Inferences
Model: opex (R&D by program, G&A) -> burn -> cash roll with financings/milestones -> share count. Asset sheet per indication: eligible patients x penetration x net price = sales to LOE; - COGS, SG&A, royalties, tax = FCF; multiply each year's cash flow by cumulative probability of reaching it (trial costs risked at lower hurdles); discount. rNPV = sum over t of P(t) x CF(t) / (1+r)^t. Per share = (sum rNPV + net cash - unallocated overhead NPV) / fully diluted shares (options, RSUs, pre-funded warrants, expected raises).

| Metric | Formula | Unit |
|---|---|---|
| Cash and investments | cash + short and long marketable securities | $m |
| Operating burn | -(CFO) - capex per quarter | $m |
| Runway | cash and investments / quarterly burn x 3 | months |
| Enterprise value | market cap (diluted) + debt - cash and investments | $m |
| R&D and G&A | reported | $m |
| Cumulative PoS | product of remaining phase transition rates | % |
| Peak sales (unrisked, risked) | model; x PoS | $m |
| rNPV per share | above | $ |
| Enrollment progress | enrolled / target | % |
| Time to catalyst vs runway | runway - months to readout | months |
| Fully diluted shares | basic + all dilutive instruments | m |

Valuation: rNPV SOTP; EV vs peers by stage; discount rate commonly 8-15%. Consensus: price targets, quarterly loss per share and R&D (low signal); what moves price is trial data and dates.
Between quarters (free): ClinicalTrials.gov, company 8-Ks (EDGAR full-text search for "PDUFA goal date", "topline"), FDA calendar and Drugs@FDA, 13D/G and S-3/424B filings (dilution). Candidate tags (good XBRL coverage): `CashAndCashEquivalentsAtCarryingValue`, `ShortTermInvestments`, `MarketableSecuritiesCurrent`, `MarketableSecuritiesNoncurrent`, `AvailableForSaleSecuritiesDebtSecurities`, `ResearchAndDevelopmentExpense`, `AntidilutiveSecuritiesExcludedFromComputationOfEarningsPerShareAmount`.

Tickers: VKTX, BEAM, KYMR (confirm still pre-commercial before shipping).

### Gaps
- Newer success-rate studies (I believe BIO published a 2011-2020 edition with lower approval odds) not retrieved; cited rates are old. No sourced rNPV methodology or discount-rate reference.

## 14. Medical devices and health services

### Takeaway
Needs four sub-templates: devices (organic growth, margin), hospitals/providers (volume x revenue per unit), insurers (members x premium, medical loss ratio), distributors/labs (volume, thin margins).

### Cited Findings
- Organic growth bridge: reported -> remove FX -> constant currency -> remove acquisitions/divestitures; Stryker Q3 2025: 10.3% reported, 9.5% organic — [Stryker release](https://www.barchart.com/story/news/35806682/stryker-reports-third-quarter-2025-operating-results); definitions vary — [Merit 8-K](https://www.sec.gov/Archives/edgar/data/856982/000085698226000007/mmsi-20260224xex99d2.htm)
- HCA equivalent admissions = inpatient admissions x (gross inpatient + outpatient revenue) / gross inpatient revenue; 3,990,085 in 2024 vs 3,788,434 in 2023 — [HCA 10-K FY2024](https://www.sec.gov/Archives/edgar/data/860730/000095017025020134/hca-20241231.htm)
- openFDA offers free 510(k) and PMA APIs — [510(k)](https://open.fda.gov/apis/device/510k), [PMA](https://open.fda.gov/apis/device/pma)

### Inferences
Revenue builds. Devices: franchise x region, procedures x share x ASP (or installed base x utilization x consumable price), launches, FX. Hospitals: same-facility equivalent admissions x revenue per equivalent admission + acquisitions + supplemental programs. Insurers: average members by product x premium per member per month + services + investment income; medical cost = premium x MLR. Labs: requisitions x revenue per requisition.

| Metric (sub-type) | Formula | Unit |
|---|---|---|
| Organic growth (all) | as above | % |
| Adj. gross and operating margin (devices) | adj. profit / sales | % |
| R&D intensity (devices) | R&D / sales | % |
| FCF conversion | FCF / adj. net income | % |
| Utilization (capital devices) | procedures / avg installed systems | per system |
| Equivalent admissions (hospitals) | formula above | count, % yoy |
| Revenue per equivalent admission | revenue / equivalent admissions | $ |
| Labor ratio | salaries and benefits / revenue | % |
| Adj. EBITDA margin | adj. EBITDA / revenue | % |
| Medical loss ratio (insurers) | medical costs / premium revenue (GAAP; regulatory ACA MLR differs) | % |
| Days claims payable | medical claims liability / (quarter medical costs / days) | days |
| Operating cost ratio (insurers) | operating costs / total revenue | % |
| Membership | ending covered lives by product | m |

Chain: procedure volumes, reimbursement rules (CMS IPPS/OPPS, Medicare Advantage rates, Medicaid policy), cost trend, wages, tariffs, FX -> revenue and margin -> adj. EPS / cash flow.
Valuation: devices EV/EBITDA, forward P/E, EV/sales for high growth; hospitals EV/EBITDA; insurers P/E; distributors P/E and FCF yield. Consensus: devices organic growth, franchise sales, adj. EPS; hospitals adj. EBITDA and volumes; insurers adj. EPS and MLR.
Between quarters (free, CMS pointers unverified): CMS Medicare Advantage monthly enrollment, CMS rate rules, BLS healthcare employment and PPI, openFDA clearances/recalls/adverse events, FDA PMA approvals. Candidate tags: insurers `PremiumsEarnedNet`, `PolicyholderBenefitsAndClaimsIncurredNet`, `LiabilityForClaimsAndClaimsAdjustmentExpense`; hospitals `LaborAndRelatedExpense`; volumes, organic growth and MLR percentage only in releases.

Tickers: devices MDT, SYK, BSX; services HCA, UNH, DGX.

### Gaps
- No insurer MLR source, no CMS source, no device/services valuation source retrieved. HCA 2025-2026 figures not retrieved.
