# Company model: structure

Status: approved 26 Nov 2026, with the decisions at the end.

**Built:** the company page; the general pack and the capacity and backlog, bank, insurer, property trust,
regulated utility, recurring base, units and price, commodity and pipeline packs, each with four forecast quarters;
the Summary, Drivers, Statements, Schedules, Valuation and Log tabs; versions, undo, locked values and scoring;
chat on the page. In the general, capacity, recurring and units packs, the desk can also record segment revenue
from results releases with its address.
**Checked:** every pack has tests. The nine packs for a type of business were run on real companies' SEC data on
27 Nov 2026 (see "What the packs cannot read yet"), and the bank screen was compared with the approved mockups in
a scratch copy of the app.
**Not built yet:** one pack per segment; checking the chosen pack against the latest results; a balance sheet
forecast for the general pack; sum of the parts and project cash flows in valuation; a drug-by-drug pipeline;
bull and bear overlays; updating without being asked.

**Which pack:** your choice, then the ticker (Oracle and CoreWeave: capacity), then the SEC industry code, then
general. Machinery, aerospace and defence codes (3510 to 3569, 3720 to 3769, 3812; Boeing among them) take the
capacity pack. Life insurers (6311) take the general pack, because their benefits include interest paid to
policyholders.

## The idea

Every company gets the same base model. A **pack** for its type of business replaces the parts that differ:
what drives revenue, which schedules are needed, which metrics matter and how it is valued.
Banks, insurers, REITs and pre-revenue biotech replace whole sections. Adding a few rows is not enough for them.

The AI drafts the model and changes it. It never types a computed number: filed figures are read from a source,
and everything else is calculated by code from formulas and assumptions.

## The table

Rows are line items. Columns are periods, oldest first, with a line between actuals and estimates.

- Quarters and years, switchable. Stored: all the history available, at least five years.
- Shown at first: 5 past quarters and 3 forecast quarters, or 3 past years and 5 forecast years.
- Every cell says what it is: **filed**, **worked out** (calculated from filed figures), **guidance**,
  **estimate** (AI), **yours** (locked until you release it, so the AI cannot change it) or **consensus**.
- Every cell opens to its source or formula, who set it, when, and why.
- GAAP and company-adjusted figures are separate rows. The free Wall Street estimate (Zacks, read from
  Nasdaq) has its own row: its basis can differ from the company's adjusted figure. For Oracle's November
  quarter it was $1.56 against company guidance of $1.85 to $1.93.
- One base forecast. Bull and bear are optional overlays on a few drivers.

## Base model: six tabs

| Tab | Rows |
|---|---|
| **Summary** | Revenue, growth, operating margin, EPS (GAAP and adjusted), free cash flow, net debt, multiples, target value; beside each next-period row: guidance, consensus, ours |
| **Drivers** | The 5 to 10 assumptions that move the model, each with low, base, high, reason and source; the company's own operating metrics with its definitions; revenue and segment build |
| **Statements** | Income statement, GAAP-to-adjusted bridge, balance sheet, cash flow, in the company's own line names |
| **Schedules** | Working capital, property and depreciation, debt and interest, tax, shares and buybacks |
| **Valuation** | The pack's methods, from enterprise value to per share, and a sensitivity table |
| **Log** | Each change with old value, new value, reason and source; check results; past forecasts against actuals |

Each row stores two names: the company's label, and a standard name (revenue, capital spending) where one
applies, so companies can be compared. It also stores its unit, its definition and one formula across all periods.

## Packs

About 40 business types reduce to a few mechanics. The most common is a roll-forward:
opening balance, plus additions, minus removals, equals closing balance.

| Family | Companies | Revenue or earnings come from | Replaces or adds | Usual valuation |
|---|---|---|---|---|
| General (default) | Anything unmatched | Segment growth, margins | Nothing | EV/EBITDA, P/E, cash flows |
| Recurring base | Software, media, telecom, asset managers | Customers or assets rolled forward × price | Base roll-forward, churn | EV/revenue, free cash flow |
| Capacity and backlog | Cloud and data centres, industrials, defence | Backlog and capacity turned into revenue | Backlog, capacity, funding | Sum of parts, project cash flows |
| Units × price | Chips, hardware, autos, retail, consumer goods | Units or stores × price | Unit and store build | P/E, EV/EBITDA |
| Commodity | Oil and gas, mining, chemicals, refiners | Volume × (benchmark price − costs) | Production, reserves, price deck | EV/EBITDAX, asset value |
| Regulated | Utilities | Rate base × allowed return | Rate base | P/E, sum of parts |
| Bank and lender | Banks, card and fintech lenders, brokers | Balances × yield − funding cost − losses | Average balance sheet, loans, loss reserve, capital | Price/tangible book |
| Insurer | Property, life, health | Premiums × margin + investment income | Premiums, claims, reserves | Price/book, P/E |
| Property trust | REITs | Property income | Properties, funds from operations | P/AFFO, asset value |
| Pipeline | Biotech, large drug makers | Each drug × chance of approval | Pipeline, cash runway | Risk-adjusted value |

A company with very different businesses takes one pack per segment.

**Choosing a pack:** a per-company override first, then the SEC industry code, then a check against the metrics
in its latest results. You can always change it. Codes mislead: Oracle is filed as packaged software.

The formulas and metric lists per pack are mostly standard practice that the research did not source.
Each pack is checked against a real company's filings before it ships.

## Oracle example (capacity and backlog pack)

$ billions except per share. Fiscal quarters ending in the month shown.

| Row | Aug 25 | Nov 25 | Feb 26 | May 26 | Aug 26 | Nov 26 |
|---|---|---|---|---|---|---|
| Backlog (remaining obligations) | 455.3 | 523.3 | 552.6 | 638.0 | 664.0 | estimate |
| Cloud infrastructure revenue | | | | | 7.39 † | estimate |
| Cloud applications revenue | | | | | 4.22 † | estimate |
| Revenue | 14.93 | 16.06 | 17.19 | 19.18 * | 19.35 | estimate |
| Operating margin | 28.7% | 29.5% | 31.8% | 32.0% * | 34.8% | estimate |
| EPS, GAAP diluted | 1.01 | 2.10 | 1.27 | 1.45 * | 1.56 | estimate |
| EPS, adjusted consensus ‡ | | | | | | 1.56 |
| Operating cash flow | 8.14 | 2.07 * | 7.15 * | 14.62 * | 23.10 | estimate |
| Capital spending | 8.50 | 12.03 * | 18.64 * | 16.49 * | 28.50 | estimate |
| Free cash flow | −0.36 | −9.97 * | −11.48 * | −1.87 * | −5.40 | estimate |
| Property and equipment | 53.2 | 67.9 | 83.6 | 100.0 | 127.8 | estimate |

Operating margin and free cash flow are calculated here; other unmarked figures were read from SEC data.
`*` worked out from year-to-date or full-year filings.
`†` from the company's results release as read by the research; not rechecked, and older quarters not loaded.
`‡` Nasdaq's estimate for the quarter. The blank cells are not loaded yet.

Drivers for this pack: backlog added, share converted to revenue, capacity brought live, revenue per unit of
capacity, margin on it, capital spending, new debt and shares, interest rate.

## Chatting with the model

- **Ask:** "Why did next year's EPS change?" The answer points to cells and splits the change by driver.
- **Change:** "Assume cloud grows 90%." The AI changes the driver, the formulas move the statements, and you
  see every affected row. Your values are locked.
- **Test:** "What if the new capacity slips two quarters?" Runs as an overlay without changing the base.
- **Challenge:** the skeptic argues against the assumptions that matter most.

## Updating over time

| Trigger | What happens |
|---|---|
| Daily | Price and multiples |
| Results release | Current version and consensus frozen; estimates become preliminary actuals; surprise table |
| 10-Q or 10-K | Preliminary figures confirmed; restated figures kept as new versions |
| New guidance, deal, major news, monthly data | Affected drivers changed, with the source |
| Each reported quarter | Our forecast scored against the actual, against consensus, and against consensus raised by a fixed percentage |

Actual figures and assumptions both update by themselves. The AI applies each change as a new version and logs
the old value, new value, reason and source. Any change, or a whole version, can be undone. Your locked values
are never changed: the AI notes its view beside them. A version that fails a blocking check is not applied.

## Checks that block a version

Balance sheet balances. Cash ties to the cash flow. Segments add to the total. Quarters add to years.
Units and signs are consistent. Share counts and per-share figures are never derived by subtraction without a mark.
Implausible results are flagged, such as a surge in borrowing or margins far outside history.

## What free data can fill

| Need | Source | State |
|---|---|---|
| Statements, whole company | SEC data service | Works. Line names differ by company, so each needs fallbacks |
| Recent quarters | SEC data service | Behind for some: Duke Energy and Prologis stop at March despite two later quarterly reports |
| Company history | SEC company number | Can change: Exxon Mobil now files under a new number |
| Segments, notes, most operating metrics | Filing documents and results releases | The desk's web fetch reads them; the app does not parse them. The SEC refused a plain script without a contact |
| Estimates | Nasdaq (Zacks) | Quarterly EPS with revisions. Unofficial, and not on the companies' adjusted basis. No free revenue estimates found |
| Bank figures | FDIC | Works. Covers the insured bank, not the listed parent |
| Prices | Already in the app | Works |

## What the packs cannot read yet

A missing figure stays blank. Seen on 27 Nov 2026:

| Pack | Gap | Example |
|---|---|---|
| Any | SEC data stops at March 2026, and the page says so | Duke, Southern, NextEra, Prologis |
| Any | A new SEC company number leaves four quarters, so growth on a year earlier is blank, with a warning | Exxon Mobil |
| Any | SEC data can trail the latest results, so estimates start with a quarter already reported | Nvidia |
| Bank | Capital ratios and loans by type are not read. Missing other intangibles count as none; missing preferred stock uses the last filed figure | JPMorgan |
| Insurer | Reserve development and catastrophe losses are not read | |
| Property trust | No gains on property sales filed, so no FFO history; no maintenance spending, so no AFFO or payout history. FFO is approximate. EBITDA is worked from pretax income when operating income is not filed | Simon, Prologis; Realty Income |
| Regulated | Capital spending under the company's own tag is not read. Allowed return and equity share are the desk's to set. Revenue is blank unless growth is given | NextEra |
| Recurring base | No customer counts. Billings need both parts of deferred revenue | Salesforce |
| Units and price | No unit volumes. 12 and 16 week quarters distort inventory days and working-capital cash. No cost of sales tagged means no gross margin or inventory history | Costco, GM |
| Commodity | Production, realised prices and reserves are not read; volume and price changes are assumptions | |
| Pipeline | No drug-by-drug build: the pipeline value is one entered figure. Operating income can be missing | Eli Lilly |
| Capacity | Capacity brought live and revenue per unit of capacity are not modelled | |

## Build order

1. Base model, table and chat, on the general pack, from SEC data.
2. Capacity and backlog pack on Oracle, with segments read from filings.
3. Updates on filings, the log and scoring.
4. Bank, property insurer, property trust and clinical biotech packs. These break the most assumptions.
5. The remaining packs, as companies need them.

## Decisions (26 Nov 2026)

1. **The AI applies forecast changes**, logged and undoable.
2. **SEC contact email:** a placeholder for now. A made-up address is not sent to the SEC. The app's own code
   reads only the SEC data service. The desk's web fetch, which was already in the app, does get filing
   documents: it identifies itself as OpenCode, with no contact address.
3. **Packs after Oracle:** bank, then property insurer.
