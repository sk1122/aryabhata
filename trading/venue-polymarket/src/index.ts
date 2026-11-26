import {
  type Account,
  type Book,
  type BookLevel,
  type Candle,
  type Capabilities,
  type Fetch,
  type Fill,
  type Instrument,
  type Interval,
  NotFoundError,
  type Position,
  type Quote,
  type Range,
  type Resolution,
  type SearchOptions,
  type Venue,
  type VenueEvent,
} from "@aryabhata/venue-sdk"

/**
 * Polymarket adapter, read-only.
 *   Gamma     search, market metadata, resolution rules and outcomes
 *   CLOB      order books (which also give quotes) and price history
 *   Data API  v2 positions and trades by wallet address, no key needed
 *
 * Mapping: each market is an Event (id = its condition id) whose price is the
 * market's probability; each outcome token is an Instrument (id = token id).
 */
export const POLYMARKET = {
  gamma: "https://gamma-api.polymarket.com",
  clob: "https://clob.polymarket.com",
  data: "https://data-api.polymarket.com/v2",
} as const

/** Polygon, where Polymarket's collateral lives: pUSD (6 decimals, backed by USDC) and public RPCs. */
export const POLYGON = {
  /** Public RPCs, tried in order. */
  rpcs: ["https://polygon-bor-rpc.publicnode.com", "https://polygon.drpc.org"],
  pusd: "0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB",
} as const

const VENUE = "polymarket"
const instrumentId = (tokenId: string) => `${VENUE}:${tokenId}`
const eventId = (conditionId: string) => `${VENUE}:${conditionId}`
const native = (id: string) => (id.startsWith(`${VENUE}:`) ? id.slice(VENUE.length + 1) : id)

/** Minutes per point for each interval, as the CLOB's `fidelity` parameter. */
const FIDELITY: Record<Interval, number> = { "1m": 1, "5m": 5, "1h": 60, "6h": 360, "1d": 1440 }
const PAGE = 500
const MAX_WINDOW_MS = 14 * 86_400_000

export class PolymarketVenue implements Venue {
  readonly id = VENUE
  readonly name = "Polymarket"
  readonly capabilities: Capabilities = {
    search: true,
    events: true,
    book: true,
    history: true,
    positions: true,
    fills: true,
    resolution: true,
    stream: false,
    trade: false,
  }

  private readonly fetch: Fetch

  constructor(fetch: Fetch = globalThis.fetch) {
    this.fetch = retrying(fetch)
  }

  /**
   * Gamma matches words, not meaning, so "fed december" puts a $70k dissent market beside the $50M
   * rate decision. Events are ranked by money traded, which is what a trader means by "the market".
   * `limit` counts events (groups), not instruments.
   */
  async search(query: string, opts?: SearchOptions) {
    const active = opts?.activeOnly ?? !opts?.includeClosed
    const wanted = (opts?.tags ?? []).map(tagKey)
    const url = new URL(`${POLYMARKET.gamma}/public-search`)
    url.searchParams.set("q", query)
    // A tag filter drops events after the search, so ask for more to filter from.
    url.searchParams.set("limit_per_type", String(Math.max(opts?.limit ?? 10, wanted.length ? 50 : 20)))
    if (active) url.searchParams.set("events_status", "active")
    const found = await this.get<{ events?: GammaEvent[] }>(url)
    return (found.events ?? [])
      .filter((event) => !active || event.closed !== true)
      .filter((event) => !wanted.length || (event.tags ?? []).some((tag) => wanted.includes(tagKey(tag.slug ?? tag.label)) || wanted.includes(tagKey(tag.label))))
      .sort((a, b) => activity(b) - activity(a))
      .slice(0, opts?.limit ?? 10)
      .flatMap((event) => (event.markets ?? []).flatMap((market) => instruments(market, event)))
      .filter((i) => !active || i.active)
  }

  /** The busiest open events of the day, their open markets ranked by how far the price moved in a day. */
  async movers(limit: number) {
    const url = new URL(`${POLYMARKET.gamma}/events`)
    for (const [key, value] of Object.entries({ active: "true", closed: "false", order: "volume24hr", ascending: "false", limit: "150" }))
      url.searchParams.set(key, value)
    const events = await this.get<GammaEvent[]>(url)
    // Games and daily price ladders swing on the score or the tape, not on news worth researching.
    const skip = new Set(["sports", "esports", "games", "recurring"])
    return events
      .filter((event) => !(event.tags ?? []).some((tag) => tag.slug && skip.has(tag.slug)))
      .flatMap((event) =>
        (event.markets ?? [])
          // Games and other markets ending within two days swing on the score, not on news: leave them out.
          .filter((market) => market.closed !== true && typeof market.oneDayPriceChange === "number")
          .filter((market) => !market.endDate || Date.parse(market.endDate) > Date.now() + 2 * 24 * 60 * 60 * 1000)
          .map((market) => ({ instrument: instruments(market, event)[0], change24h: market.oneDayPriceChange as number })),
      )
      .filter((m): m is { instrument: Instrument; change24h: number } => m.instrument !== undefined)
      .sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h))
      .slice(0, limit)
  }

  async instrument(id: string) {
    const market = await this.marketBy("clob_token_ids", native(id))
    const found = instruments(market, market.events?.[0]).find((i) => i.id === id)
    if (!found) throw new NotFoundError(VENUE, id)
    return found
  }

  async event(id: string): Promise<VenueEvent> {
    const market = await this.marketBy("condition_ids", native(id))
    return toEvent(market, market.events?.[0])
  }

  async quotes(ids: string[]) {
    const books = await this.books(ids)
    return books.map(
      (book): Quote => ({
        instrumentId: book.instrumentId,
        bid: book.bids[0]?.price,
        ask: book.asks[0]?.price,
        mid: book.bids[0] && book.asks[0] ? round((book.bids[0].price + book.asks[0].price) / 2) : undefined,
        // The book's last_trade_price is not reliably this outcome's (it can be the complementary
        // token's), so it is not reported as a quote.
        asOf: book.asOf,
        source: "polymarket:clob/books",
      }),
    )
  }

  async book(id: string, depth?: number): Promise<Book> {
    const [book] = await this.books([id])
    if (!book) throw new NotFoundError(VENUE, id)
    return {
      instrumentId: book.instrumentId,
      bids: depth ? book.bids.slice(0, depth) : book.bids,
      asks: depth ? book.asks.slice(0, depth) : book.asks,
      asOf: book.asOf,
      source: "polymarket:clob/book",
    }
  }

  async history(id: string, range: Range, interval: Interval): Promise<Candle[]> {
    const url = new URL(`${POLYMARKET.clob}/prices-history`)
    url.searchParams.set("market", native(id))
    // The CLOB rejects explicit windows longer than about 15 days, so longer ranges ask for the
    // whole history at the requested spacing and keep the points inside the range.
    const long = range.to.getTime() - range.from.getTime() > MAX_WINDOW_MS
    if (long) url.searchParams.set("interval", "max")
    else {
      url.searchParams.set("startTs", String(Math.floor(range.from.getTime() / 1000)))
      url.searchParams.set("endTs", String(Math.floor(range.to.getTime() / 1000)))
    }
    url.searchParams.set("fidelity", String(FIDELITY[interval]))
    const body = await this.get<{ history: { t: number; p: number }[] }>(url)
    const from = range.from.getTime() / 1000
    const to = range.to.getTime() / 1000
    // The CLOB returns one price per point, not OHLC, so each candle is flat.
    return body.history.filter((point) => point.t >= from && point.t <= to).map((point) => ({
      time: new Date(point.t * 1000),
      open: point.p,
      high: point.p,
      low: point.p,
      close: point.p,
    }))
  }

  async positions(account: Account): Promise<Position[]> {
    const rows = await this.pages<DataPosition>("positions", { user: account.ref })
    const asOf = new Date()
    return rows.map((row) => ({
      account,
      instrumentId: instrumentId(row.token_id),
      size: row.current_size,
      avgEntry: row.avg_price,
      mark: row.current_price,
      valueUsd: row.current_value,
      unrealizedPnlUsd: row.unrealized_pnl,
      status: row.redeemable || row.status.startsWith("REDEEMABLE") ? ("resolved" as const) : ("open" as const),
      asOf,
      source: "polymarket:data/positions",
    }))
  }

  /** The account's pUSD on Polygon, the collateral Polymarket trades with. Public, no key. */
  async cash(account: Account) {
    const call = { to: POLYGON.pusd, data: `0x70a08231${account.ref.slice(2).toLowerCase().padStart(64, "0")}` }
    const errors: string[] = []
    for (const rpc of POLYGON.rpcs) {
      const response = await this.fetch(rpc, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [call, "latest"] }),
      }).catch((error: unknown) => error as Error)
      if (response instanceof Error || !response.ok) {
        errors.push(`${rpc}: ${response instanceof Error ? response.message : response.status}`)
        continue
      }
      const body = (await response.json()) as { result?: string; error?: { message: string } }
      if (body.result) return Number(BigInt(body.result)) / 1e6
      errors.push(`${rpc}: ${body.error?.message ?? "no result"}`)
    }
    throw new Error(`could not read the pUSD balance: ${errors.join("; ")}`)
  }

  async fills(account: Account, since?: Date): Promise<Fill[]> {
    const rows = await this.pages<DataTrade>("trades", {
      user: account.ref,
      taker_only: "false",
      start: String(since ? Math.floor(since.getTime() / 1000) : 1),
    })
    const asOf = new Date()
    return rows.map((row) => ({
      account,
      instrumentId: instrumentId(row.token_id),
      side: row.side === "SELL" ? "sell" : "buy",
      size: row.size,
      price: row.price,
      time: new Date(row.timestamp * 1000),
      venueFillId: `${row.transaction_hash}:${row.token_id}:${row.side}:${row.size}`,
      asOf,
      source: "polymarket:data/trades",
    }))
  }

  async resolution(id: string): Promise<Resolution | null> {
    const market = await this.marketBy("clob_token_ids", native(id))
    if (!market.closed || market.umaResolutionStatus !== "resolved") return null
    const outcomes = parseList(market.outcomes)
    const prices = parseList(market.outcomePrices).map(Number)
    const winner = prices.findIndex((p) => p === 1)
    if (winner < 0) return null
    const tokenIndex = parseList(market.clobTokenIds).indexOf(native(id))
    return {
      instrumentId: id,
      outcome: outcomes[winner]!,
      payout: prices[tokenIndex] ?? 0,
      resolvedAt: new Date(market.closedTime ?? market.updatedAt ?? Date.now()),
      asOf: new Date(),
      source: "polymarket:gamma/markets",
    }
  }

  private async books(ids: string[]) {
    const response = await this.fetch(`${POLYMARKET.clob}/books`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(ids.map((id) => ({ token_id: native(id) }))),
    })
    if (!response.ok) throw new Error(`polymarket clob/books ${response.status}: ${await response.text()}`)
    const books = (await response.json()) as ClobBook[]
    return books.map((book) => ({
      instrumentId: instrumentId(book.asset_id),
      // The CLOB lists both sides worst-first; the common type wants best-first.
      bids: levels(book.bids).sort((a, b) => b.price - a.price),
      asks: levels(book.asks).sort((a, b) => a.price - b.price),
      asOf: new Date(Number(book.timestamp)),
    }))
  }

  /** Gamma's /markets leaves out closed markets unless asked, so look in open markets, then closed. */
  private async marketBy(param: "clob_token_ids" | "condition_ids", value: string) {
    for (const closed of [undefined, "true"]) {
      const url = new URL(`${POLYMARKET.gamma}/markets`)
      url.searchParams.set(param, value)
      if (closed) url.searchParams.set("closed", closed)
      const [market] = await this.get<GammaMarket[]>(url)
      if (market) return market
    }
    throw new NotFoundError(VENUE, value)
  }

  /** Follows Data API v2 cursors until the last page. */
  private async pages<T>(path: string, params: Record<string, string>) {
    const rows: T[] = []
    let cursor: string | null = null
    do {
      const url = new URL(`${POLYMARKET.data}/${path}`)
      Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value))
      if (cursor) url.searchParams.set("cursor", cursor)
      else url.searchParams.set("limit", String(PAGE))
      const page: { data: T[] | null; pagination?: { next_cursor: string | null } } = await this.get(url)
      rows.push(...(page.data ?? []))
      cursor = page.pagination?.next_cursor ?? null
    } while (cursor)
    return rows
  }

  private async get<T>(url: URL): Promise<T> {
    const response = await this.fetch(url)
    if (!response.ok) throw new Error(`polymarket ${url.pathname} ${response.status}: ${await response.text()}`)
    return (await response.json()) as T
  }
}

function instruments(market: GammaMarket, event?: GammaEvent): Instrument[] {
  const outcomes = parseList(market.outcomes)
  const tokens = parseList(market.clobTokenIds)
  return tokens.map((token, index) => ({
    id: instrumentId(token),
    venue: VENUE,
    type: "outcome" as const,
    symbol: token,
    name: `${market.question} — ${outcomes[index] ?? `Outcome ${index + 1}`}`,
    quoteCurrency: "USD",
    eventId: eventId(market.conditionId),
    outcome: outcomes[index],
    terms: terms(market, event),
    active: trading(market),
    group: event
      ? {
          id: `${VENUE}:group:${event.id}`,
          title: event.title,
          label: market.groupItemTitle || undefined,
          exclusive: event.negRisk === true,
          volume: number(event.volume),
          volume24h: number(event.volume24hr),
        }
      : undefined,
  }))
}

/** Recent money first, then all-time money: a live market beats an old famous one. */
const activity = (event: GammaEvent) => (number(event.volume24hr) ?? 0) * 30 + (number(event.volume) ?? 0)

const number = (value: unknown) => {
  const n = typeof value === "string" ? Number(value) : value
  return typeof n === "number" && Number.isFinite(n) ? n : undefined
}

function toEvent(market: GammaMarket, event?: GammaEvent): VenueEvent {
  return {
    id: eventId(market.conditionId),
    venue: VENUE,
    title: market.question,
    resolutionRule: market.description ?? "",
    resolveBy: market.endDate ? new Date(market.endDate) : undefined,
    category: categoryOf(event),
    instrumentIds: parseList(market.clobTokenIds).map(instrumentId),
  }
}

function terms(market: GammaMarket, event?: GammaEvent) {
  return {
    marketId: market.id,
    conditionId: market.conditionId,
    slug: market.slug,
    // The market's page on the venue's site; this address redirects to its place under the event.
    url: `https://polymarket.com/market/${market.slug}`,
    question: market.question,
    groupItemTitle: market.groupItemTitle,
    eventTitle: event?.title,
    eventSlug: event?.slug,
    category: categoryOf(event),
    tags: tagsOf(event),
    endDate: market.endDate,
    resolutionSource: market.resolutionSource,
    description: market.description,
    negRisk: market.negRisk,
    tickSize: market.orderPriceMinTickSize,
    minOrderSize: market.orderMinSize,
    feesEnabled: market.feesEnabled,
    feeSchedule: market.feeSchedule,
    // A market nobody has traded comes with no volume at all.
    tradedUsd: number(market.volumeNum ?? market.volume) ?? 0,
    listedAt: market.startDate,
    makerRewardUsd: market.clobRewards
      ?.filter((r) => Date.parse(r.startDate) <= Date.now() && Date.parse(r.endDate) >= Date.now())
      .reduce((sum, r) => sum + r.rewardsDailyRate, 0),
  }
}

/**
 * Whether a market still trades. Polymarket marks a touched or settled rung closed only once resolution
 * starts, and stops accepting orders first; one past its end date is waiting to settle.
 */
export function trading(market: Pick<GammaMarket, "active" | "closed" | "acceptingOrders" | "endDate">) {
  if (market.active !== true || market.closed === true || market.acceptingOrders === false) return false
  return !market.endDate || Date.parse(market.endDate) > Date.now()
}

/** An event's topic tags, without Polymarket's display flags. */
function tagsOf(event?: GammaEvent) {
  return (event?.tags ?? []).map((tag) => tag.label).filter((label) => !/rewards|deprec|hide from/i.test(label))
}

const tagKey = (text: string) => text.trim().toLowerCase().replace(/[\s_]+/g, "-")

/** The first tag that names a topic rather than a promotion. */
function categoryOf(event?: GammaEvent) {
  return event?.category ?? event?.tags?.find((tag) => !/rewards|deprec/i.test(tag.label))?.label
}

/** Gamma encodes outcome lists as JSON strings. */
function parseList(value: string | string[] | undefined): string[] {
  if (!value) return []
  return Array.isArray(value) ? value : (JSON.parse(value) as string[])
}

function levels(raw: { price: string; size: string }[]): BookLevel[] {
  return raw.map((level) => ({ price: Number(level.price), size: Number(level.size) }))
}

const round = (n: number) => Math.round(n * 1e6) / 1e6

interface GammaMarket {
  id: string
  question: string
  conditionId: string
  slug: string
  description?: string
  endDate?: string
  outcomes?: string
  outcomePrices?: string
  clobTokenIds?: string
  active?: boolean
  closed?: boolean
  acceptingOrders?: boolean
  closedTime?: string
  updatedAt?: string
  umaResolutionStatus?: string
  resolutionSource?: string
  groupItemTitle?: string
  negRisk?: boolean
  orderPriceMinTickSize?: number
  orderMinSize?: number
  feesEnabled?: boolean
  feeSchedule?: unknown
  events?: GammaEvent[]
  oneDayPriceChange?: number
  volume?: number | string
  volumeNum?: number
  startDate?: string
  clobRewards?: { rewardsDailyRate: number; startDate: string; endDate: string }[]
}

interface GammaEvent {
  id: string
  title: string
  slug: string
  category?: string
  tags?: { label: string; slug?: string }[]
  markets?: GammaMarket[]
  negRisk?: boolean
  closed?: boolean
  volume?: number | string
  volume24hr?: number | string
}

interface ClobBook {
  asset_id: string
  bids: { price: string; size: string }[]
  asks: { price: string; size: string }[]
  timestamp: string
}

interface DataPosition {
  token_id: string
  status: string
  redeemable: boolean
  current_size: number
  avg_price: number
  current_price: number
  current_value: number
  unrealized_pnl: number
}

interface DataTrade {
  token_id: string
  side: "BUY" | "SELL"
  size: number
  price: number
  timestamp: number
  transaction_hash: string
}

/**
 * Retries a request twice when the connection drops, Polymarket rate-limits (429) or a server
 * fails (5xx), waiting 300 ms then 1 s. Other responses are returned as they are.
 */
function retrying(fetch: Fetch): Fetch {
  const waits = [300, 1000]
  return async (input, init) => {
    for (const wait of waits) {
      const response = await fetch(input, init).catch((cause: unknown) => cause as Error)
      if (response instanceof Response && response.status !== 429 && response.status < 500) return response
      await Bun.sleep(wait)
    }
    return fetch(input, init)
  }
}
