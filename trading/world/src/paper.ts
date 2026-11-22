import type { Database } from "bun:sqlite"
import type { BookLevel } from "@aryabhata/venue-sdk"
import type { World } from "./world"

/**
 * Paper trading: fake money against real order books. An order fills the way a market order would
 * right now, level by level through the live book, paying the venue's taker fee, so paper results
 * are what the trader would really have got. Cash, positions and P&L are all derived from the
 * append-only order list and stored resolutions; a reset starts a new epoch and leaves the old
 * orders in place.
 *
 * Risk limits are checked on every buy. A breach does not stop the order by itself: the trader sees
 * it on the order card and places the order only by overriding it.
 */

export type Side = "buy" | "sell"

export const DEFAULT_CASH = 10_000

/** Limits as fractions of equity, except `above_forecast` (1 = on). */
export const DEFAULT_LIMITS = {
  /** Value at risk in one event (all its markets together). */
  event: 0.25,
  /** Value at risk in markets the causal map links together. */
  cluster: 0.5,
  /** No new buys once equity is this far below where the day started. */
  day_loss: 0.05,
  /** No buying above your own latest forecast. */
  above_forecast: 1,
} as const

export type Rule = keyof typeof DEFAULT_LIMITS

export interface Breach {
  rule: Rule
  message: string
}

export interface OrderPreview {
  instrumentId: string
  ticker: string
  name: string
  side: Side
  shares: number
  avgPrice: number
  /** Shares × average price. */
  notional: number
  fee: number
  /** What leaves cash on a buy (notional + fee), or arrives on a sell (notional − fee). */
  cash: number
  mid?: number
  /** Average price minus mid on a buy, mid minus average on a sell: what crossing the book costs per share. */
  slippage?: number
  bookAsOf: Date
  /** On a buy: the most it can lose (everything paid). */
  maxLoss?: number
  cashAfter: number
  thesisId?: string
  breaches: Breach[]
}

export interface PaperPosition {
  instrumentId: string
  ticker: string
  name: string
  shares: number
  avgCost: number
  mark?: number
  value?: number
  pnl?: number
  /** Settled: the market resolved and the payout is in cash. */
  settled?: { payout: number; value: number }
  thesisIds: string[]
}

export interface PaperBook {
  startCash: number
  cash: number
  equity: number
  /** Equity minus start cash. */
  pnl: number
  positions: PaperPosition[]
  dayStartEquity: number
  asOf: Date
}

export class Paper {
  constructor(
    private readonly world: World,
    private readonly db: Database,
    private readonly now: () => Date,
  ) {}

  /** Starts a new paper account with this much cash. Old orders stay, in a closed epoch. */
  reset(cash = DEFAULT_CASH) {
    if (!(cash > 0)) throw new Error("starting cash must be positive")
    const epoch = (this.account()?.epoch ?? 0) + 1
    this.db
      .query("insert or replace into paper_account (id, start_cash, epoch, day, day_start_equity) values (1, ?, ?, null, null)")
      .run(cash, epoch)
  }

  /** Prices an order against the live book without placing it, and checks the risk limits. */
  async preview(input: { instrumentId: string; side: Side; shares?: number; usd?: number; thesisId?: string }): Promise<OrderPreview> {
    const instrument = await this.world.instrument(input.instrumentId)
    const book = await this.world.book(input.instrumentId)
    const levels = input.side === "buy" ? book.asks : book.bids
    const position = (await this.positions()).find((p) => p.instrumentId === input.instrumentId && !p.settled)
    if (input.side === "sell" && !position) throw new Error(`you hold no paper shares of ${instrument.ticker}`)
    if (input.side === "buy" && input.shares === undefined && input.usd === undefined) throw new Error("say how many shares or dollars")
    // A sell with no size sells the whole position.
    const wanted = input.side === "sell" && input.shares === undefined && input.usd === undefined ? position!.shares : input.shares
    const fill = walk(levels, wanted, input.usd)
    if (fill.shares <= 0) throw new Error(`no ${input.side === "buy" ? "sellers" : "buyers"} in the book for ${instrument.ticker}`)
    if (input.usd !== undefined && fill.notional + 0.01 < input.usd)
      throw new Error(`the book only has ${usd(fill.notional)} on that side for ${instrument.ticker}`)
    if (wanted !== undefined && fill.shares + 1e-9 < wanted)
      throw new Error(`the book only has ${round(fill.shares)} shares on that side for ${instrument.ticker}`)
    if (input.side === "sell" && position!.shares + 1e-9 < fill.shares)
      throw new Error(`you hold ${round(position!.shares)} paper shares of ${instrument.ticker}`)
    const avgPrice = fill.notional / fill.shares
    const fee = takerFee(instrument.terms, avgPrice, fill.shares)
    const mid = book.bids[0] && book.asks[0] ? (book.bids[0].price + book.asks[0].price) / 2 : undefined
    const cash = input.side === "buy" ? fill.notional + fee : fill.notional - fee
    const summary = await this.book()
    if (input.side === "buy" && cash > summary.cash + 1e-9)
      throw new Error(`that costs ${usd(cash)} and you have ${usd(summary.cash)} of paper cash`)
    const thesisId = input.thesisId ?? this.thesisFor(input.instrumentId)
    const preview: OrderPreview = {
      instrumentId: input.instrumentId,
      ticker: instrument.ticker,
      name: instrument.name,
      side: input.side,
      shares: fill.shares,
      avgPrice,
      notional: fill.notional,
      fee,
      cash,
      mid,
      slippage: mid === undefined ? undefined : input.side === "buy" ? avgPrice - mid : mid - avgPrice,
      bookAsOf: book.asOf,
      maxLoss: input.side === "buy" ? cash : undefined,
      cashAfter: summary.cash + (input.side === "buy" ? -cash : cash),
      thesisId,
      breaches: [],
    }
    preview.breaches = input.side === "buy" ? await this.check(preview, summary) : []
    return preview
  }

  /**
   * Places an order at the prices of a fresh preview. An order that breaches a limit is refused
   * unless `override` is set: the trader saw the breach and chose to go ahead.
   */
  async place(input: { instrumentId: string; side: Side; shares?: number; usd?: number; thesisId?: string; override?: boolean; by: string }) {
    const preview = await this.preview(input)
    if (preview.breaches.length && !input.override)
      throw new Error(`blocked by your limits: ${preview.breaches.map((b) => b.message).join("; ")}`)
    const account = this.ensure()
    this.db
      .query(
        `insert into paper_order (epoch, instrument_id, side, shares, avg_price, fee, mid, book_as_of, thesis_id, breaches, placed_by, created_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        account.epoch,
        preview.instrumentId,
        preview.side,
        preview.shares,
        preview.avgPrice,
        preview.fee,
        preview.mid ?? null,
        preview.bookAsOf.getTime(),
        preview.thesisId ?? null,
        preview.breaches.length ? JSON.stringify(preview.breaches) : null,
        input.by,
        this.now().getTime(),
      )
    return preview
  }

  /** Cash, equity and positions now. Markets that resolved are settled into cash. */
  async book(): Promise<PaperBook> {
    const account = this.ensure()
    const positions = await this.positions()
    const orders = this.orders()
    const traded = orders.reduce((sum, o) => sum + (o.side === "buy" ? -(o.shares * o.avg_price + o.fee) : o.shares * o.avg_price - o.fee), 0)
    const settled = positions.reduce((sum, p) => sum + (p.settled?.value ?? 0), 0)
    const cash = account.start_cash + traded + settled
    const equity = cash + positions.reduce((sum, p) => sum + (p.settled ? 0 : (p.value ?? p.shares * p.avgCost)), 0)
    const today = this.now().toISOString().slice(0, 10)
    if (account.day !== today) {
      this.db.query("update paper_account set day = ?, day_start_equity = ? where id = 1").run(today, equity)
      account.day_start_equity = equity
    }
    return {
      startCash: account.start_cash,
      cash,
      equity,
      pnl: equity - account.start_cash,
      positions,
      dayStartEquity: account.day_start_equity ?? equity,
      asOf: this.now(),
    }
  }

  /** What is held and at what average cost, from the orders alone (no prices, no settlement). */
  held() {
    const byInstrument = Map.groupBy(this.orders(), (o) => o.instrument_id)
    return [...byInstrument.entries()].flatMap(([instrumentId, orders]) => {
      // Average cost of what is still held: buys add at their price, sells remove at the running average.
      const state = orders.reduce(
        (acc, o) => {
          if (o.side === "buy") return { shares: acc.shares + o.shares, cost: acc.cost + o.shares * o.avg_price + o.fee }
          const avg = acc.shares ? acc.cost / acc.shares : 0
          return { shares: acc.shares - o.shares, cost: acc.cost - avg * o.shares }
        },
        { shares: 0, cost: 0 },
      )
      return state.shares > 1e-9
        ? [{ instrumentId, shares: state.shares, avgCost: state.cost / state.shares, thesisIds: [...new Set(orders.flatMap((o) => o.thesis_id ?? []))] }]
        : []
    })
  }

  async positions(): Promise<PaperPosition[]> {
    const held = this.held()
    if (held.length === 0) return []
    const quotes = await this.world.quotes(held.map((p) => p.instrumentId)).catch(() => [])
    return Promise.all(
      held.map(async (p): Promise<PaperPosition> => {
        const instrument = await this.world.instrument(p.instrumentId)
        // Only a market past its end date can have resolved; asking the venue sooner is wasted calls.
        const ended = typeof instrument.terms.endDate === "string" && Date.parse(instrument.terms.endDate) <= this.now().getTime()
        const resolution = ended ? await this.world.resolution(p.instrumentId).catch(() => null) : null
        const quote = quotes.find((q) => q.instrumentId === p.instrumentId)
        const mark = resolution ? resolution.payout : (quote?.mid ?? quote?.bid)
        const value = mark === undefined ? undefined : p.shares * mark
        return {
          ...p,
          ticker: instrument.ticker,
          name: instrument.name,
          mark,
          value,
          pnl: value === undefined ? undefined : value - p.shares * p.avgCost,
          settled: resolution ? { payout: resolution.payout, value: p.shares * resolution.payout } : undefined,
        }
      }),
    )
  }

  /** This epoch's orders, oldest first. */
  orders() {
    const account = this.ensure()
    return this.db
      .query<OrderRow, [number]>("select * from paper_order where epoch = ? order by id")
      .all(account.epoch)
  }

  // ----- risk -----

  limits(): Record<Rule, number> {
    const stored = this.db.query<{ rule: string; value: number }, []>("select * from risk_limit").all()
    return { ...DEFAULT_LIMITS, ...Object.fromEntries(stored.map((r) => [r.rule, r.value])) }
  }

  setLimit(rule: Rule, value: number) {
    if (!(rule in DEFAULT_LIMITS)) throw new Error(`no limit called ${rule}; limits are ${Object.keys(DEFAULT_LIMITS).join(", ")}`)
    if (!(value >= 0) || (rule !== "above_forecast" && value > 1)) throw new Error("give a share of equity between 0 and 100%")
    this.db.query("insert or replace into risk_limit (rule, value) values (?, ?)").run(rule, value)
  }

  /** Value at risk per event and per cluster of linked markets, open positions only. */
  async exposure(book?: PaperBook) {
    const summary = book ?? (await this.book())
    const open = summary.positions.filter((p) => !p.settled)
    const rows = open.map((p) => ({ position: p, event: this.eventOf(p.instrumentId), cluster: this.clusterOf(p.instrumentId), value: p.value ?? p.shares * p.avgCost }))
    const sum = (key: "event" | "cluster") =>
      [...Map.groupBy(rows, (r) => r[key]).entries()]
        .map(([id, group]) => ({ id, value: group.reduce((s, r) => s + r.value, 0), tickers: group.map((r) => r.position.ticker) }))
        .sort((a, b) => b.value - a.value)
    return { equity: summary.equity, events: sum("event"), clusters: sum("cluster").filter((c) => c.tickers.length > 1 || this.clusterSize(c.id) > 1) }
  }

  private async check(order: OrderPreview, book: PaperBook): Promise<Breach[]> {
    const limits = this.limits()
    const exposure = await this.exposure(book)
    const event = this.eventOf(order.instrumentId)
    const cluster = this.clusterOf(order.instrumentId)
    const eventNow = exposure.events.find((e) => e.id === event)?.value ?? 0
    const clusterNow = exposure.clusters.find((c) => c.id === cluster)?.value ?? 0
    const breaches: Breach[] = []
    if (eventNow + order.cash > limits.event * book.equity)
      breaches.push({ rule: "event", message: `${pct((eventNow + order.cash) / book.equity)} of your book on one event (limit ${pct(limits.event)})` })
    if (this.clusterSize(cluster) > 1 && clusterNow + order.cash > limits.cluster * book.equity)
      breaches.push({
        rule: "cluster",
        message: `${pct((clusterNow + order.cash) / book.equity)} of your book on markets your map links together (limit ${pct(limits.cluster)})`,
      })
    if (book.equity < book.dayStartEquity * (1 - limits.day_loss))
      breaches.push({ rule: "day_loss", message: `down ${pct(1 - book.equity / book.dayStartEquity)} today; your stop is ${pct(limits.day_loss)}` })
    const forecast = await this.forecastFor(order.instrumentId)
    if (limits.above_forecast && forecast !== undefined && order.avgPrice > forecast)
      breaches.push({ rule: "above_forecast", message: `paying ${cents(order.avgPrice)} for something you put at ${pct(forecast)}` })
    return breaches
  }

  /** Your latest probability that this outcome pays: your forecast on it, or one minus your forecast on its other side. */
  private async forecastFor(instrumentId: string) {
    const own = this.world.views.forecasts(instrumentId).at(-1)
    if (own) return own.probability
    const instrument = await this.world.instrument(instrumentId)
    if (!instrument.eventId) return undefined
    const siblings = (await this.world.event(instrument.eventId)).instrumentIds.filter((id) => id !== instrumentId)
    if (siblings.length !== 1) return undefined
    const other = this.world.views.forecasts(siblings[0]!).at(-1)
    return other ? 1 - other.probability : undefined
  }

  /** The thesis an order belongs to when exactly one active thesis covers its market. */
  private thesisFor(instrumentId: string) {
    const event = this.db.query<{ event_id: string | null }, [string]>("select event_id from instrument where id = ?").get(instrumentId)?.event_id
    const ids = this.db
      .query<{ id: string }, [string]>("select id from instrument where event_id = ?")
      .all(event ?? instrumentId)
      .map((r) => r.id)
    const theses = this.world.views.theses("active").filter((t) => ids.some((id) => t.markets.includes(id) || t.claims.some((c) => c.target === id)))
    return theses.length === 1 ? theses[0]!.id : undefined
  }

  /** The event a market counts toward: its group when the venue lists one, else the market itself. */
  private eventOf(instrumentId: string) {
    return this.world.groupOf(instrumentId) ?? this.marketOf(instrumentId)
  }

  private marketOf(instrumentId: string) {
    return this.db.query<{ event_id: string | null }, [string]>("select event_id from instrument where id = ?").get(instrumentId)?.event_id ?? instrumentId
  }

  /** Markets joined by live links on the causal map form a cluster, named by its smallest node id. */
  private clusterOf(instrumentId: string) {
    return [...this.component(this.marketOf(instrumentId))].sort()[0]!
  }

  private clusterSize(id: string) {
    return [...this.component(id)].filter((node) => !node.startsWith("driver:")).length
  }

  private component(start: string) {
    const links = this.db
      .query<{ from_node: string; to_node: string }, []>("select from_node, to_node from map_link where status != 'retired'")
      .all()
    const seen = new Set([start])
    const queue = [start]
    while (queue.length) {
      const node = queue.shift()!
      for (const link of links) {
        const next = link.from_node === node ? link.to_node : link.to_node === node ? link.from_node : undefined
        if (next && !seen.has(next)) {
          seen.add(next)
          queue.push(next)
        }
      }
    }
    return seen
  }

  private account() {
    return this.db.query<AccountRow, []>("select * from paper_account where id = 1").get() ?? undefined
  }

  /** The account, opened with the default cash the first time it is needed. */
  private ensure(): AccountRow {
    if (!this.account()) this.reset(DEFAULT_CASH)
    return this.account()!
  }
}

/**
 * Fills against book levels, best first: a share count, a dollar amount, or (neither) everything.
 * Returns what filled; the caller decides whether a partial fill is acceptable.
 */
export function walk(levels: BookLevel[], shares?: number, usd?: number) {
  return levels.reduce(
    (acc, level) => {
      const wantShares = shares !== undefined ? shares - acc.shares : usd !== undefined ? (usd - acc.notional) / level.price : level.size
      const take = Math.max(0, Math.min(level.size, wantShares))
      return { shares: acc.shares + take, notional: acc.notional + take * level.price }
    },
    { shares: 0, notional: 0 },
  )
}

/** The venue's taker fee for a fill, from its fee schedule: rate × shares × (p(1−p))^exponent. */
export function takerFee(terms: Record<string, unknown>, price: number, shares: number) {
  if (terms.feesEnabled === false) return 0
  const schedule = terms.feeSchedule as { rate?: number; exponent?: number } | undefined
  if (!schedule?.rate) return 0
  return shares * schedule.rate * (price * (1 - price)) ** (schedule.exponent ?? 1)
}

const round = (n: number) => Math.round(n * 100) / 100
const usd = (n: number) => `$${n.toFixed(2)}`
const cents = (p: number) => `${(p * 100).toFixed(1)}¢`
const pct = (n: number) => `${Math.round(n * 100)}%`

interface AccountRow {
  start_cash: number
  epoch: number
  day: string | null
  day_start_equity: number | null
}

interface OrderRow {
  id: number
  instrument_id: string
  side: Side
  shares: number
  avg_price: number
  fee: number
  mid: number | null
  thesis_id: string | null
  breaches: string | null
  placed_by: string
  created_at: number
}
