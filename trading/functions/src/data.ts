/**
 * Free financial data from public sources, no keys: prices, economic series, implied volatility, futures positioning,
 * company filings and accounts, inflation nowcasts, world indicators and Kalshi's markets. Every table carries its
 * source, its time, and what is wrong with it.
 */

export const DATA_KINDS = ["price", "symbol", "macro", "implied_vol", "positioning", "filings", "accounts", "nowcast", "world", "kalshi"] as const
export type DataKind = (typeof DATA_KINDS)[number]

export interface DataRequest {
  kind: DataKind
  query: string
  /** For accounts: the XBRL tag. For nowcast: cpi, core_cpi, pce or core_pce. */
  item?: string
  days?: number
  interval?: "1d" | "1h" | "5m"
  /** Nothing known only after this moment. */
  asOf?: Date
}

type Cell = string | number | null

export interface DataTable {
  title: string
  source: string
  columns: string[]
  rows: Cell[][]
  fetchedAt: Date
  /** What the reader has to know before trusting a row. */
  notes: string[]
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>
interface Env {
  fetch: Fetch
  now: Date
}

const DAY = 86_400_000
const BAR_MS = { "1d": DAY, "1h": 3_600_000, "5m": 300_000 }
const AGENT = "aryabhata"

export async function readData(request: DataRequest, env: Partial<Env> = {}): Promise<DataTable> {
  const resolved = { fetch: env.fetch ?? fetch, now: env.now ?? new Date() }
  if (!request.query.trim()) throw new Error("say what to read")
  const table = await SOURCES[request.kind]({ ...request, query: request.query.trim() }, resolved)
  if (table.rows.length === 0)
    throw new Error(`${table.source} returned nothing for "${request.query}"${request.asOf ? ` as of ${day(request.asOf)}` : ""}`)
  return { ...table, fetchedAt: resolved.now }
}

type Source = (request: DataRequest, env: Env) => Promise<Omit<DataTable, "fetchedAt">>

const SOURCES: Record<DataKind, Source> = { price, symbol, macro, implied_vol: impliedVol, positioning, filings, accounts, nowcast, world, kalshi }

async function price(request: DataRequest, env: Env) {
  const interval = request.interval ?? "1d"
  const end = request.asOf ?? env.now
  const start = new Date(end.getTime() - (request.days ?? 180) * DAY)
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(request.query)}?period1=${seconds(start)}&period2=${seconds(end)}&interval=${interval}`
  const body = await json<{
    chart: {
      result: {
        meta: { currency?: string; longName?: string; shortName?: string; regularMarketPrice?: number; regularMarketTime?: number; exchangeName?: string; exchangeTimezoneName?: string }
        timestamp?: number[]
        indicators: { quote: Record<"open" | "high" | "low" | "close" | "volume", (number | null)[]>[]; adjclose?: { adjclose: (number | null)[] }[] }
      }[]
    }
  }>(env, url)
  const result = body.chart.result[0]!
  const quote = result.indicators.quote[0]!
  const adjusted = result.indicators.adjclose?.[0]?.adjclose
  const at = (seconds: number) => (interval === "1d" ? new Date(seconds * 1000).toLocaleDateString("en-CA", { timeZone: result.meta.exchangeTimezoneName ?? "UTC" }) : new Date(seconds * 1000).toISOString())
  const rows = (result.timestamp ?? []).flatMap((t, i): Cell[][] =>
    // As of a past moment, a bar still trading then would give away its later close.
    quote.close[i] == null || t * 1000 + (request.asOf ? BAR_MS[interval] : 0) > end.getTime()
      ? []
      : [[at(t), ...(["open", "high", "low", "close"] as const).map((k) => round(quote[k][i])), round(adjusted?.[i] ?? quote.close[i]), quote.volume[i] ?? null]],
  )
  const meta = result.meta
  const closes = rows.map((r) => ({ on: String(r[0]), close: Number(r[4]), adjusted: Number(r[5]) })).filter((r) => r.on < day(end))
  return {
    title: `${meta.longName ?? meta.shortName ?? request.query} (${request.query}), ${meta.exchangeName ?? ""}, ${meta.currency ?? ""}`,
    source: `Yahoo Finance, ${url}`,
    columns: ["time", "open", "high", "low", "close", "adjusted_close", "volume"],
    rows,
    notes: [
      ...(request.asOf || meta.regularMarketPrice === undefined
        ? []
        : [`Last trade ${meta.regularMarketPrice} at ${new Date((meta.regularMarketTime ?? 0) * 1000).toISOString()}; may be delayed.`]),
      "Unofficial feed. The last row can be a day still trading, and a day's row can be missing or carry over the previous volume: drop part days before computing a volatility, and check a settlement that decides a market at the exchange. adjusted_close takes out later dividends and splits: use close for a price on the day.",
      ...(interval === "1d" ? realisedVol(closes) : []),
      ...(request.query.endsWith("=F") ? ["A continuous front-month future: it jumps when the contract rolls. Use one contract (CLF27.NYM, GCG27.CMX) for returns."] : []),
    ],
  }
}

/** Computed here so nobody guesses it from a list of closes. */
function realisedVol(closes: { on: string; close: number; adjusted: number }[]) {
  const returns = closes.slice(1).map((r, i) => Math.log(r.adjusted / closes[i]!.adjusted)).filter(Number.isFinite)
  const windows = [10, 21, 63].flatMap((n) => {
    if (returns.length < n) return []
    const last = returns.slice(-n)
    const mean = last.reduce((a, b) => a + b, 0) / n
    const daily = Math.sqrt(last.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1))
    return [`${n} returns ${(daily * Math.sqrt(252) * 100).toFixed(1)}%`]
  })
  return windows.length ? [`Realised volatility, yearly on 252 days, from finished days to ${closes.at(-1)!.on}: ${windows.join(", ")}.`] : []
}

async function symbol(request: DataRequest, env: Env) {
  const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(request.query)}&quotesCount=10&newsCount=0`
  const body = await json<{ quotes: { symbol: string; longname?: string; shortname?: string; quoteType?: string; exchDisp?: string; exchange?: string }[] }>(env, url)
  return {
    title: `Symbols matching "${request.query}"`,
    source: `Yahoo Finance, ${url}`,
    columns: ["symbol", "name", "type", "exchange"],
    rows: body.quotes.map((q): Cell[] => [q.symbol, q.longname ?? q.shortname ?? null, q.quoteType ?? null, q.exchDisp ?? q.exchange ?? null]),
    notes: [],
  }
}

async function macro(request: DataRequest, env: Env) {
  const id = request.query.toUpperCase()
  if (!/^[A-Z0-9_]+$/.test(id)) throw new Error("give a FRED series id, such as PCEPILFE or DGS10")
  const start = day(new Date((request.asOf ?? env.now).getTime() - (request.days ?? 1100) * DAY))
  const url = request.asOf
    ? `https://alfred.stlouisfed.org/graph/alfredgraph.csv?id=${id}&vintage_date=${day(request.asOf)}&cosd=${start}`
    : `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${start}`
  // FRED does not answer a named client, so the runtime's own name is sent here.
  const rows = csv(await text(env, url, {})).slice(1)
  return {
    title: `FRED ${id}`,
    source: `FRED, ${url}`,
    columns: ["date", "value"],
    rows: rows.flatMap((r): Cell[][] => (r[1] && r[1] !== "." && Number.isFinite(Number(r[1])) ? [[r[0]!, Number(r[1])]] : [])),
    notes: [
      request.asOf ? `As published by ${day(request.asOf)}: revisions after it are left out.` : "Latest revised values. The date is the period measured, not when it was published.",
    ],
  }
}

/** Cboe's published volatility indices, and Deribit's for crypto. */
async function impliedVol(request: DataRequest, env: Env) {
  const index = request.query.toUpperCase().replace(/^\^/, "")
  const end = request.asOf ?? env.now
  const start = new Date(end.getTime() - (request.days ?? 180) * DAY)
  if (index === "BTC" || index === "ETH") {
    const url = `https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=${index}&start_timestamp=${start.getTime()}&end_timestamp=${end.getTime()}&resolution=86400`
    const body = await json<{ result: { data: number[][] } }>(env, url)
    return {
      title: `Deribit ${index} implied volatility index (DVOL), 30 days`,
      source: `Deribit, ${url}`,
      columns: ["date", "implied_vol_pct"],
      rows: body.result.data.map((r): Cell[] => [day(new Date(r[0]!)), r[4]!]).filter((r) => known(String(r[0]), request, env)),
      notes: ["Yearly, in percent, over the next 30 days. The last row can be a day still trading."],
    }
  }
  if (!/^[A-Z0-9]+$/.test(index)) throw new Error("give an index such as VIX, OVX, GVZ, BTC")
  const url = `https://cdn.cboe.com/api/global/us_indices/daily_prices/${index}_History.csv`
  const rows = csv(await text(env, url)).slice(1)
  return {
    title: `Cboe ${index} implied volatility index`,
    source: `Cboe, ${url}`,
    columns: ["date", "implied_vol_pct"],
    rows: rows.flatMap((r): Cell[][] => {
      const [month, date, year] = (r[0] ?? "").split("/")
      const value = Number(r.at(-1))
      if (!year || !Number.isFinite(value)) return []
      const on = `${year}-${month}-${date}`
      return on >= day(start) && known(on, request, env) ? [[on, value]] : []
    }),
    notes: ["Daily closes, yearly, in percent, over the next 30 days: not the volatility to another date or at another strike. OVX and GVZ come from options on the USO and GLD funds, not on the futures."],
  }
}

async function positioning(request: DataRequest, env: Env) {
  const end = request.asOf ?? env.now
  const words = request.query.toUpperCase().replace(/[^A-Z0-9 .&/-]/g, "").trim()
  if (!words) throw new Error("give a contract name such as GOLD, or its CFTC code")
  const since = day(new Date(end.getTime() - (request.days ?? 365) * DAY))
  // Positions are as of a Tuesday and published on the Friday, so a backtest can't see the last three days' report.
  const until = day(new Date(end.getTime() - 3 * DAY))
  const where = `(cftc_contract_market_code='${words}' OR upper(market_and_exchange_names) like '%${words}%') AND report_date_as_yyyy_mm_dd >= '${since}' AND report_date_as_yyyy_mm_dd <= '${until}'`
  const url = `https://publicreporting.cftc.gov/resource/6dca-aqww.json?$limit=5000&$where=${encodeURIComponent(where)}&$order=${encodeURIComponent("report_date_as_yyyy_mm_dd")}`
  const body = await json<Record<string, string>[]>(env, url)
  const open = (r: Record<string, string>) => Number(r.open_interest_all ?? 0)
  // The name matches many small contracts; the one meant is nearly always the biggest.
  const latest = body.filter((r) => r.report_date_as_yyyy_mm_dd === body.at(-1)?.report_date_as_yyyy_mm_dd).toSorted((a, b) => open(b) - open(a))
  const code = latest[0]?.cftc_contract_market_code
  return {
    title: `CFTC futures positions: ${latest[0]?.market_and_exchange_names ?? request.query} (code ${code})`,
    source: `CFTC commitments of traders, ${url}`,
    columns: ["date", "open_interest", "speculators_long", "speculators_short", "speculators_net", "commercials_long", "commercials_short"],
    rows: body
      .filter((r) => r.cftc_contract_market_code === code)
      .map((r): Cell[] => {
        const n = (key: string) => Number(r[key] ?? 0)
        return [r.report_date_as_yyyy_mm_dd!.slice(0, 10), open(r), n("noncomm_positions_long_all"), n("noncomm_positions_short_all"), n("noncomm_positions_long_all") - n("noncomm_positions_short_all"), n("comm_positions_long_all"), n("comm_positions_short_all")]
      }),
    notes: [
      "Futures only, as of each Tuesday, published that Friday.",
      ...(latest.length > 1 ? [`Other contracts matching: ${latest.slice(1, 6).map((r) => `${r.market_and_exchange_names} (${r.cftc_contract_market_code})`).join("; ")}.`] : []),
    ],
  }
}

async function filings(request: DataRequest, env: Env) {
  const company = await companyOf(request.query, env)
  const { rows, url } = await filed(company.cik, request, env)
  return {
    title: `SEC filings: ${company.name}`,
    source: `SEC EDGAR, ${url}`,
    columns: ["filed", "form", "period", "items", "document"],
    rows: rows.filter((r) => !request.item || r[1] === request.item.toUpperCase()),
    notes: [...newestEvent(rows), "Companies that file with the SEC only; the last thousand or so filings. Oldest first."],
  }
}

async function filed(cik: string, request: DataRequest, env: Env) {
  const url = `https://data.sec.gov/submissions/CIK${cik}.json`
  const recent = (await json<{ filings: { recent: Record<"filingDate" | "acceptanceDateTime" | "reportDate" | "form" | "items" | "accessionNumber" | "primaryDocument", string[]> } }>(env, url)).filings.recent
  const end = request.asOf ?? env.now
  const start = day(new Date(end.getTime() - (request.days ?? 365) * DAY))
  const rows = recent.form
    .flatMap((form, i): Cell[][] => {
      if (recent.filingDate[i]! < start || new Date(recent.acceptanceDateTime[i]!).getTime() > end.getTime()) return []
      const items = (recent.items[i] ?? "").split(",").filter(Boolean).map((item) => (ITEMS[item] ? `${item} ${ITEMS[item]}` : item)).join(", ")
      return [[recent.acceptanceDateTime[i]!, form, recent.reportDate[i] || null, items || null, `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${recent.accessionNumber[i]!.replaceAll("-", "")}/${recent.primaryDocument[i]}`]]
    })
    .toSorted((a, b) => String(a[0]).localeCompare(String(b[0])))
  return { rows, url }
}

/** The newest event overrides older ones, and older ones are what the news found by a search is about. */
function newestEvent(rows: Cell[][]) {
  const newest = rows.findLast((r) => String(r[1]).startsWith("8-K") || String(r[1]).startsWith("6-K"))
  return newest
    ? [`Newest event report: ${newest[1]} filed ${newest[0]}${newest[3] ? ` (${newest[3]})` : ""}. Read it before saying how things stand now: it may reverse what earlier filings and news say. ${newest[4]}`]
    : []
}

/** What an 8-K says it is about. */
const ITEMS: Record<string, string> = {
  "1.01": "agreement signed",
  "1.03": "bankruptcy",
  "2.01": "acquisition or sale completed",
  "2.02": "results",
  "4.01": "auditor changed",
  "4.02": "past accounts not to be relied on",
  "5.02": "directors or officers leave, join or return",
  "7.01": "statement",
  "8.01": "other event",
}

async function accounts(request: DataRequest, env: Env) {
  if (!request.item || !/^[A-Za-z0-9]+$/.test(request.item)) throw new Error("item is the XBRL tag: Revenues, RevenueFromContractWithCustomerExcludingAssessedTax, NetIncomeLoss, EarningsPerShareDiluted, NetCashProvidedByUsedInOperatingActivities, Assets…")
  const company = await companyOf(request.query, env)
  const url = `https://data.sec.gov/api/xbrl/companyconcept/CIK${company.cik}/us-gaap/${request.item}.json`
  const body = await json<{ label?: string; units: Record<string, { start?: string; end: string; val: number; form: string; filed: string; fy?: number; fp?: string }[]> }>(env, url)
  const start = day(new Date((request.asOf ?? env.now).getTime() - (request.days ?? 1500) * DAY))
  const events = await filed(company.cik, { ...request, days: 365 }, env).then((f) => newestEvent(f.rows))
  const [unit, facts] = Object.entries(body.units)[0] ?? ["", []]
  if (!facts.some((f) => f.end >= start)) throw new Error(`${company.name} has not used ${request.item} since ${facts.at(-1)?.end ?? "ever"}: companies change tags. ${events.join(" ")} For revenue try Revenues, RevenueFromContractWithCustomerExcludingAssessedTax or SalesRevenueNet`)
  return {
    title: `${company.name}: ${body.label ?? request.item} (${unit})`,
    source: `SEC EDGAR, ${url}`,
    columns: ["from", "to", "value", "form", "filed", "fiscal_year", "fiscal_period"],
    rows: facts.filter((f) => f.end >= start && known(f.filed, request, env)).map((f): Cell[] => [f.start ?? null, f.end, f.val, f.form, f.filed, f.fy ?? null, f.fp ?? null]),
    notes: [...events, "As reported in each filing: a period appears once per filing that shows it, and quarters, year-to-date and full years are mixed. Check from and to before comparing; fiscal_year is the filing's, not the period's."],
  }
}

async function companyOf(query: string, env: Env) {
  if (/^\d{1,10}$/.test(query)) return { cik: query.padStart(10, "0"), name: `CIK ${query}` }
  const body = await json<{ hits: { hits: { _id: string; _source: { entity: string; tickers?: string } }[] } }>(env, `https://efts.sec.gov/LATEST/search-index?keysTyped=${encodeURIComponent(query)}`)
  const hits = body.hits.hits
  const found = hits.find((h) => h._source.tickers?.split(/,\s*/).includes(query.toUpperCase())) ?? (hits.length === 1 ? hits[0] : undefined)
  if (!found) throw new Error(hits.length ? `which company: ${hits.slice(0, 5).map((h) => h._source.entity).join("; ")}? Give its ticker` : `the SEC has no company "${query}"`)
  return { cik: found._id.padStart(10, "0"), name: found._source.entity }
}

const NOWCASTS = { cpi: "CPI Inflation", core_cpi: "Core CPI Inflation", pce: "PCE Inflation", core_pce: "Core PCE Inflation" } as const

/** The Cleveland Fed's daily estimate of one month's inflation, and what it turned out to be. */
async function nowcast(request: DataRequest, env: Env) {
  const name = NOWCASTS[(request.item ?? "core_pce") as keyof typeof NOWCASTS]
  if (!name) throw new Error("item is cpi, core_cpi, pce or core_pce")
  const month = /^(\d{4})-(\d{1,2})$/.exec(request.query)
  if (!month) throw new Error("query is the month measured, such as 2026-10")
  const url = "https://www.clevelandfed.org/-/media/files/webcharts/inflationnowcasting/nowcast_month.json"
  const charts = await json<{ chart: { subcaption: string }; dataset: { seriesname: string; data: { value?: string; tooltext?: string }[] }[] }[]>(env, url)
  const chart = charts.find((c) => c.chart.subcaption === `${Number(month[1])}-${Number(month[2])}`)
  const points = (series: string) =>
    (chart?.dataset.find((d) => d.seriesname === series)?.data ?? []).flatMap((p): [string, number][] => {
      const on = /\{br\}(\d{2})\/(\d{2})\{br\}/.exec(p.tooltext ?? "")
      if (!p.value || !on) return []
      // The chart gives no year: an estimate for December is dated in the months after it.
      const date = `${Number(month[1]) + (Number(on[1]) < Number(month[2]) ? 1 : 0)}-${on[1]}-${on[2]}`
      return known(date, request, env) ? [[date, Number(p.value)]] : []
    })
  const actual = points(`Actual ${name}`)[0]
  return {
    title: `Cleveland Fed nowcast: ${name}, month on month percent, for ${request.query}`,
    source: `Cleveland Fed, ${url}`,
    columns: ["estimated_on", "percent"],
    rows: points(name),
    notes: [actual ? `Published ${actual[0]}: ${actual[1]}.` : "Not published yet as of these rows.", "An estimate, with its own error: compare past months' last estimates with what was published."],
  }
}

async function world(request: DataRequest, env: Env) {
  const [country, indicator] = request.query.split(/[\s/:]+/)
  if (!country || !indicator || !/^[A-Za-z0-9]{2,3}$/.test(country) || !/^[A-Za-z0-9._]+$/.test(indicator)) throw new Error("query is a country and a World Bank indicator, such as IN FP.CPI.TOTL.ZG")
  if (request.asOf) throw new Error("the World Bank keeps no record of what was known on a past date")
  const url = `https://api.worldbank.org/v2/country/${country}/indicator/${indicator}?format=json&per_page=80`
  const body = await json<[unknown, { date: string; value: number | null; indicator: { value: string }; country: { value: string } }[] | null]>(env, url)
  const points = body[1] ?? []
  return {
    title: `${points[0]?.country.value ?? country}: ${points[0]?.indicator.value ?? indicator}`,
    source: `World Bank, ${url}`,
    columns: ["year", "value"],
    rows: points.flatMap((p): Cell[][] => (p.value === null ? [] : [[p.date, p.value]])).toReversed(),
    notes: ["Yearly, revised, and often a year or more behind."],
  }
}

/** Kalshi's open markets: by series ticker, or the series whose title has the words. */
async function kalshi(request: DataRequest, env: Env) {
  if (request.asOf) throw new Error("only Kalshi's current markets can be read")
  const api = "https://api.elections.kalshi.com/trade-api/v2"
  if (!/^KX[A-Z0-9]+$/.test(request.query.toUpperCase())) {
    const words = request.query.toLowerCase().split(/\s+/)
    const { series } = await json<{ series: { ticker: string; title: string; category: string; frequency?: string }[] }>(env, `${api}/series`)
    return {
      title: `Kalshi series matching "${request.query}"`,
      source: `Kalshi, ${api}/series`,
      columns: ["series", "title", "category", "frequency"],
      rows: series.filter((s) => words.every((w) => `${s.title} ${s.ticker}`.toLowerCase().includes(w))).slice(0, 25).map((s): Cell[] => [s.ticker, s.title, s.category, s.frequency ?? null]),
      notes: ["Read one by its series ticker for its markets and prices."],
    }
  }
  const url = `${api}/markets?series_ticker=${request.query.toUpperCase()}&status=open&limit=200`
  const { markets } = await json<{ markets: Record<string, string>[] }>(env, url)
  const n = (v?: string) => (v === undefined || v === "" ? null : Number(v))
  return {
    title: `Kalshi open markets in ${request.query.toUpperCase()}`,
    source: `Kalshi, ${url}`,
    columns: ["ticker", "question", "strike", "yes_bid", "yes_ask", "last", "volume", "open_interest", "closes"],
    rows: markets.map((m): Cell[] => [m.ticker!, m.title!, m.yes_sub_title ?? null, n(m.yes_bid_dollars), n(m.yes_ask_dollars), n(m.last_price_dollars), n(m.volume_fp), n(m.open_interest_fp), m.close_time ?? null]),
    notes: [...(markets[0]?.rules_primary ? [`Rule of ${markets[0].ticker}: ${markets[0].rules_primary}`] : []), "Another venue's prices, not facts. Its rule often differs from Polymarket's: read both before comparing. A wide or empty book is not a price."],
  }
}

/** The table as the agents read it: its last rows, its source, and where the rest is. */
export function dataText(table: DataTable, file?: string, shown = 25) {
  const rows = table.rows.slice(-shown)
  return [
    `${table.title}. Read ${table.fetchedAt.toISOString().slice(0, 16).replace("T", " ")} UTC from ${table.source}.`,
    ...table.notes,
    `${table.rows.length} rows${rows.length < table.rows.length ? `, the last ${rows.length} shown` : ""}${file ? `. All of them, as CSV, for the analyst: ${file}` : ""}`,
    table.columns.join(" | "),
    ...rows.map((row) => row.map((cell) => (cell === null ? "" : String(cell))).join(" | ")),
  ].join("\n")
}

export function dataCsv(table: DataTable) {
  const cell = (value: Cell) => (value === null ? "" : /[",\n]/.test(String(value)) ? `"${String(value).replaceAll('"', '""')}"` : String(value))
  return [table.columns, ...table.rows].map((row) => row.map(cell).join(",")).join("\n") + "\n"
}

const seconds = (date: Date) => Math.floor(date.getTime() / 1000)
const day = (date: Date) => date.toISOString().slice(0, 10)
/** A day's value is known by the next day: as of a past date, that date's own close and releases are left out. */
const known = (date: string, request: DataRequest, env: Env) => (request.asOf ? date < day(request.asOf) : date <= day(env.now))
const round = (n: number | null | undefined) => (n == null ? null : Math.round(n * 1e6) / 1e6)
const csv = (body: string) => body.trim().split(/\r?\n/).map((line) => line.split(","))

const answers = new Map<string, { at: number; body: Promise<string> }>()
const KEEP_MS = 60_000

/** One request per address a minute, however many agents ask: the free sources limit how often they are read. */
function text(env: Env, url: string, headers: Record<string, string> = { "user-agent": AGENT }) {
  if (env.fetch !== fetch) return get(env, url, headers)
  const now = Date.now()
  for (const [key, answer] of answers) if (now - answer.at >= KEEP_MS) answers.delete(key)
  const kept = answers.get(url)
  if (kept) return kept.body
  const body = get(env, url, headers)
  answers.set(url, { at: now, body })
  body.catch(() => answers.delete(url))
  return body
}

async function get(env: Env, url: string, headers: Record<string, string>) {
  const response = await env.fetch(url, { headers, signal: AbortSignal.timeout(30_000) })
  const body = await response.text()
  if (response.status === 404) throw new Error(`${new URL(url).host} has nothing there: check the id or symbol`)
  if (response.status === 429) throw new Error(`${new URL(url).host} is limiting requests; wait a minute before reading it again`)
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`)
  if (/^\s*<(!doctype|html)/i.test(body)) throw new Error(`${new URL(url).host} sent a web page, not data`)
  return body
}

async function json<T>(env: Env, url: string) {
  return JSON.parse(await text(env, url)) as T
}
