/**
 * One company's page: what it is, its price, the dates ahead, its filings, news and reported figures.
 * Each part is read on its own, so one source being down leaves the others; what failed is said.
 */

import { companyOf, type Env, json, text } from "./data"
import { packLines } from "./packs"
import { type Reported, type Statements, statements } from "./statements"

export interface Company {
  ticker: string
  cik: string
  name: string
  /** The name without "Corp", "Inc." and the like, as headlines and markets write it. */
  shortName: string
  otherTickers: string[]
  exchange?: string
  industry?: string
  /** The SEC's industry code, which picks a model pack when no pack is chosen. */
  sic?: number
  /** Month and day the fiscal year ends, such as "31 May". */
  fiscalYearEnd?: string
  price?: { last: number; change: number; on: string; low: number; high: number; month: number[]; monthChange: number }
  dates: { on: string; what: string; note?: string }[]
  /**
   * Wall Street's quarterly earnings per share, as Zacks gathers it (read from Nasdaq). Its basis can differ
   * from both GAAP and the company's adjusted figure. `quarter` is "2026-11".
   */
  consensus: { quarter: string; eps: number; analysts: number }[]
  /** Newest first. */
  filings: { filed: string; form: string; what: string; url: string }[]
  news: { on: string; title: string; source: string; url: string }[]
  statements: Statements
  /** What the reader has to know: a source that failed, or figures that are behind. */
  notes: string[]
  readAt: string
}

const DAY = 86_400_000
const FIVE_MINUTES = 5 * 60_000

const kept = new Map<string, { at: number; company: Promise<Company> }>()

export function readCompany(query: string, env: Partial<Env> = {}): Promise<Company> {
  const resolved = { fetch: env.fetch ?? fetch, now: env.now ?? new Date() }
  const key = query.trim().toUpperCase()
  if (!key) return Promise.reject(new Error("give a US ticker, such as ORCL"))
  if (env.fetch) return build(key, resolved)
  const known = kept.get(key)
  if (known && resolved.now.getTime() - known.at < FIVE_MINUTES) return known.company
  const company = build(key, resolved)
  kept.set(key, { at: resolved.now.getTime(), company })
  company.catch(() => kept.delete(key))
  return company
}

interface Submissions {
  name: string
  tickers: string[]
  exchanges: string[]
  sic?: string
  sicDescription?: string
  fiscalYearEnd?: string
  filings: { recent: Record<"filingDate" | "reportDate" | "form" | "items" | "accessionNumber" | "primaryDocument", string[]> }
}

async function build(query: string, env: Env): Promise<Company> {
  const found = await companyOf(query, env)
  const submissions = await json<Submissions>(env, `https://data.sec.gov/submissions/CIK${found.cik}.json`)
  const ticker = submissions.tickers.includes(query) ? query : (submissions.tickers[0] ?? query)
  const notes: string[] = []
  const part = async <T>(what: string, read: Promise<T>) => {
    const outcome = await read.then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    )
    if ("value" in outcome) return outcome.value
    notes.push(`Could not read ${what}: ${outcome.error instanceof Error ? outcome.error.message : String(outcome.error)}`)
    return undefined
  }
  const shortName = shorten(submissions.name)
  const [facts, price, consensus, results, news] = await Promise.all([
    part("the reported figures", json<{ facts: Record<string, Reported> }>(env, `https://data.sec.gov/api/xbrl/companyfacts/CIK${found.cik}.json`)),
    part("the share price", priceOf(ticker, env)),
    part("Wall Street's estimates", consensusOf(ticker, env)),
    part("the results date", resultsDate(ticker, env)),
    part("the news", newsOf(ticker, shortName, env)),
  ])
  const reported = facts?.facts["us-gaap"]
  if (facts && !reported) notes.push("This company reports under international rules; its figures are not read yet.")
  const read = reported ? statements(reported, undefined, packLines()) : { quarters: [], years: [] }
  const filings = filingsOf(found.cik, submissions)
  const behind = behindNote(read, submissions)
  if (behind) notes.push(behind)
  const fiscalYearEnd = submissions.fiscalYearEnd
  return {
    ticker,
    cik: found.cik,
    name: submissions.name,
    shortName,
    otherTickers: submissions.tickers.filter((t) => t !== ticker),
    exchange: submissions.exchanges[submissions.tickers.indexOf(ticker)] || undefined,
    industry: submissions.sicDescription?.replace(/^Services-/, ""),
    sic: submissions.sic ? Number(submissions.sic) : undefined,
    fiscalYearEnd: fiscalYearEnd ? dayAndMonth(`2001-${fiscalYearEnd.slice(0, 2)}-${fiscalYearEnd.slice(2)}`) : undefined,
    price,
    dates: [
      ...quarterEnd(fiscalYearEnd, env.now),
      ...(results && results >= isoDay(env.now) ? [{ on: results, what: "Results", note: "expected, per Nasdaq" }] : []),
    ].toSorted((a, b) => a.on.localeCompare(b.on)),
    consensus: consensus ?? [],
    filings,
    news: news ?? [],
    statements: read,
    notes,
    readAt: env.now.toISOString(),
  }
}

const SUFFIX = /[ ,]+(&|corp(oration)?|inc|incorporated|co|company|ltd|limited|plc|holdings?|group|n\.?v\.?|s\.?a\.?|\/[a-z]{2,3}\/?)\.?$/i

export function shorten(name: string): string {
  const cut = name.replace(SUFFIX, "")
  if (cut !== name) return shorten(cut)
  // The SEC writes many names in capitals.
  return name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[ -])\w/g, (c) => c.toUpperCase()) : name
}

/** The filings an investor reads. Insider and holder forms, which outnumber them, are left out. */
const FORMS: [RegExp, string][] = [
  [/^10-K/, "Annual report"],
  [/^10-Q/, "Quarterly report"],
  [/^(20-F|40-F)/, "Annual report, foreign company"],
  [/^6-K/, "Report from a foreign company"],
  [/^DEF 14A/, "Shareholder meeting and pay"],
  [/^424B/, "Prospectus for a securities sale"],
  [/^S-[13]/, "Registration of securities to sell"],
  [/^8-K/, "Event report"],
]

const EVENTS: Record<string, string> = {
  "1.01": "Agreement signed",
  "1.03": "Bankruptcy",
  "2.01": "Acquisition or sale completed",
  "2.02": "Results",
  "2.03": "New debt or obligation",
  "4.01": "Auditor changed",
  "4.02": "Past accounts not to be relied on",
  "5.02": "Directors or officers changed",
  "5.07": "Shareholder vote results",
  "7.01": "Investor materials made public",
  "8.01": "Other event",
}

function filingsOf(cik: string, submissions: Submissions) {
  const recent = submissions.filings.recent
  return recent.form
    .flatMap((form, i) => {
      const kind = FORMS.find(([match]) => match.test(form))?.[1]
      if (!kind) return []
      // An event report says what it is about; results say more than the exhibits filed with them.
      const items = (recent.items[i] ?? "").split(",").flatMap((item) => EVENTS[item] ?? [])
      return [
        {
          filed: recent.filingDate[i]!,
          form,
          what: items[0] ?? kind,
          url: `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${recent.accessionNumber[i]!.replaceAll("-", "")}/${recent.primaryDocument[i]}`,
        },
      ]
    })
    .toSorted((a, b) => b.filed.localeCompare(a.filed))
    .slice(0, 60)
}

/** The SEC's figures service runs months behind its filings for some companies: say so, or the newest quarter looks current. */
function behindNote(read: Statements, submissions: Submissions) {
  const recent = submissions.filings.recent
  const filed = recent.form
    .flatMap((form, i) => (/^10-[QK]/.test(form) ? [recent.reportDate[i]!] : []))
    .toSorted()
    .at(-1)
  const have = read.quarters.at(-1)?.end
  if (!filed || !have || (Date.parse(filed) - Date.parse(have)) / DAY < 20) return undefined
  return `The SEC's figures stop at ${have}, though the company has filed for the period to ${filed}. Newer numbers are in that filing.`
}

async function priceOf(ticker: string, env: Env): Promise<Company["price"]> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=1y&interval=1d`
  const result = (await json<{ chart: { result: { meta: { regularMarketPrice: number; regularMarketTime: number; fiftyTwoWeekLow: number; fiftyTwoWeekHigh: number }; indicators: { quote: { close: (number | null)[] }[] } }[] } }>(env, url)).chart.result[0]!
  const closes = result.indicators.quote[0]!.close.flatMap((c) => (c === null ? [] : [Math.round(c * 100) / 100]))
  const month = closes.slice(-22)
  const last = result.meta.regularMarketPrice
  return {
    last,
    change: last / closes.at(-2)! - 1,
    on: isoDay(new Date(result.meta.regularMarketTime * 1000)),
    low: result.meta.fiftyTwoWeekLow,
    high: result.meta.fiftyTwoWeekHigh,
    month,
    monthChange: last / month[0]! - 1,
  }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

async function consensusOf(ticker: string, env: Env) {
  const url = `https://api.nasdaq.com/api/analyst/${encodeURIComponent(ticker)}/earnings-forecast`
  const body = await json<{ data: { quarterlyForecast?: { rows: { fiscalEnd: string; consensusEPSForecast: number; noOfEstimates: number }[] } } | null }>(env, url)
  return (body.data?.quarterlyForecast?.rows ?? []).flatMap((row) => {
    const [month, year] = row.fiscalEnd.split(" ")
    const at = MONTHS.indexOf(month!)
    return at < 0 ? [] : [{ quarter: `${year}-${String(at + 1).padStart(2, "0")}`, eps: row.consensusEPSForecast, analysts: row.noOfEstimates }]
  })
}

async function resultsDate(ticker: string, env: Env) {
  const url = `https://api.nasdaq.com/api/analyst/${encodeURIComponent(ticker)}/earnings-date`
  const said = (await json<{ data: { announcement?: string } | null }>(env, url)).data?.announcement
  const date = said ? /:\s*([A-Z][a-z]{2}) (\d{1,2}), (\d{4})/.exec(said) : null
  return date ? `${date[3]}-${String(MONTHS.indexOf(date[1]!) + 1).padStart(2, "0")}-${date[2]!.padStart(2, "0")}` : undefined
}

/** The next fiscal quarter end: the month ends three months apart from the fiscal year's. */
function quarterEnd(fiscalYearEnd: string | undefined, now: Date) {
  if (!fiscalYearEnd) return []
  const month = Number(fiscalYearEnd.slice(0, 2))
  const next = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i + 1, 0))).find(
    (end) => (end.getUTCMonth() + 1 - month + 12) % 3 === 0 && isoDay(end) >= isoDay(now),
  )
  return next ? [{ on: isoDay(next), what: "Quarter ends" }] : []
}

async function newsOf(ticker: string, name: string, env: Env) {
  const url = `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(ticker)}&region=US&lang=en-US`
  const feed = await text(env, url)
  const first = name.split(" ")[0]!.toLowerCase()
  const tag = (item: string, tag: string) => plain(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(item)?.[1] ?? "")
  return [...feed.matchAll(/<item>([\s\S]*?)<\/item>/g)]
    .flatMap(([, item]) => {
      const title = tag(item!, "title")
      const link = URL.parse(tag(item!, "link"))
      const on = new Date(tag(item!, "pubDate"))
      // The feed mixes in stories about other companies: keep the ones whose headline names this one.
      const about = title.toLowerCase().includes(first) || new RegExp(`\\b${ticker}\\b`).test(title)
      return about && link && /^https?:$/.test(link.protocol) && !Number.isNaN(on.getTime())
        ? [{ on: on.toISOString(), title, source: link.hostname.replace(/^www\./, ""), url: link.href }]
        : []
    })
    .toSorted((a, b) => b.on.localeCompare(a.on))
}

/** A feed's text as plain words: entities decoded, and no control characters to reach a terminal. */
const plain = (value: string) =>
  value
    .replace(/^<!\[CDATA\[|\]\]>$/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, n) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[n as "amp"])
    .replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ")
    .trim()

const isoDay = (date: Date) => date.toISOString().slice(0, 10)
const dayAndMonth = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`
