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
  /** No buying above the forecast: yours when it is the latest, else the desk's. */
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
  /** The book levels the fill takes, best first. */
  levels: { price: number; shares: number }[]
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

/** A limit order waiting for the price; when filled it points at the paper order it became. */
export interface RestingOrder {
  id: number
  instrumentId: string
  side: Side
  shares: number
  limitPrice: number
  thesisId?: string
  status: "open" | "filled" | "cancelled"
  orderId?: number
  placedBy: string
  createdAt: Date
}

/** How much of a limit is used: the largest event or cluster as a share of equity. */
export interface Measure {
  id: string
  title: string
  used: number
  limit: number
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
      levels: fill.levels,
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
    const orderId = this.db.query<{ id: number }, []>("select last_insert_rowid() as id").get()!.id
    return { ...preview, orderId }
  }

  // ----- limit orders -----

  /** Rests a limit order: it fills, whole, once the book offers the full size at the limit or better. */
  async rest(input: { instrumentId: string; side: Side; shares: number; limitPrice: number; thesisId?: string; by: string }): Promise<RestingOrder> {
    if (!(input.shares > 0)) throw new Error("say how many shares")
    if (!(input.limitPrice > 0 && input.limitPrice < 1)) throw new Error("a limit price is between 0 and 1")
    const instrument = await this.world.instrument(input.instrumentId)
    if (input.side === "sell") {
      const held = this.held().find((p) => p.instrumentId === input.instrumentId)?.shares ?? 0
      if (held + 1e-9 < input.shares) throw new Error(`you hold ${round(held)} paper shares of ${instrument.ticker}`)
    }
    const at = this.now().getTime()
    const result = this.db
      .query(
        `insert into paper_limit (epoch, instrument_id, side, shares, limit_price, thesis_id, status, placed_by, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
      )
      .run(this.ensure().epoch, input.instrumentId, input.side, input.shares, input.limitPrice, input.thesisId ?? this.thesisFor(input.instrumentId) ?? null, input.by, at, at)
    return this.limitById(Number(result.lastInsertRowid))!
  }

  cancel(id: number): RestingOrder {
    const order = this.limitById(id)
    if (!order) throw new Error(`no limit order ${id}`)
    if (order.status !== "open") throw new Error(`limit order ${id} is already ${order.status}`)
    this.db.query("update paper_limit set status = 'cancelled', updated_at = ? where id = ?").run(this.now().getTime(), id)
    return this.limitById(id)!
  }

  /** This epoch's open limit orders, oldest first. */
  resting(): RestingOrder[] {
    return this.db
      .query<LimitRow, [number]>("select * from paper_limit where epoch = ? and status = 'open' order by id")
      .all(this.ensure().epoch)
      .map(toResting)
  }

  /**
   * Fills the open limit orders the book now crosses, one at a time so each sees the cash the last
   * one left. An order that cannot fill (not enough at the limit, not enough cash) stays open.
   * Returns how many filled.
   */
  async sweep(): Promise<number> {
    const filled = await this.resting().reduce(async (count, order) => {
      const done = await count
      const book = await this.world.book(order.instrumentId).catch(() => undefined)
      if (!book) return done
      const side = order.side === "buy" ? book.asks : book.bids
      const available = side
        .filter((level) => (order.side === "buy" ? level.price <= order.limitPrice + 1e-9 : level.price >= order.limitPrice - 1e-9))
        .reduce((sum, level) => sum + level.size, 0)
      if (available + 1e-9 < order.shares) return done
      const placed = await this.place({
        instrumentId: order.instrumentId,
        side: order.side,
        shares: order.shares,
        thesisId: order.thesisId,
        override: true,
        by: `limit #${order.id}`,
      }).catch(() => undefined)
      if (!placed) return done
      this.db.query("update paper_limit set status = 'filled', order_id = ?, updated_at = ? where id = ?").run(placed.orderId, this.now().getTime(), order.id)
      return done + 1
    }, Promise.resolve(0))
    return filled
  }

  private limitById(id: number) {
    const row = this.db.query<LimitRow, [number]>("select * from paper_limit where id = ?").get(id)
    return row ? toResting(row) : undefined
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

  /**
   * How much of each limit the book uses now: the largest event, the largest linked cluster, and the
   * loss since the day started. The same exposure numbers drive the limit check on orders.
   */
  async measure(book?: PaperBook): Promise<{ event: Measure; cluster: Measure; dayLoss: { used: number; limit: number } }> {
    const summary = book ?? (await this.book())
    const exposure = await this.exposure(summary)
    const limits = this.limits()
    const share = (value: number) => (summary.equity > 0 ? value / summary.equity : 0)
    const event = exposure.events[0]
    const cluster = exposure.clusters[0]
    return {
      event: { id: event?.id ?? "", title: event ? this.eventTitle(event.id) : "", used: share(event?.value ?? 0), limit: limits.event },
      cluster: { id: cluster?.id ?? "", title: cluster ? this.clusterTitle(cluster.id) : "", used: share(cluster?.value ?? 0), limit: limits.cluster },
      dayLoss: { used: Math.max(0, summary.dayStartEquity > 0 ? 1 - summary.equity / summary.dayStartEquity : 0), limit: limits.day_loss },
    }
  }

  /** What a thesis made: realised on what was sold, open on what is still held, from its own orders. */
  async thesisPnl(thesisId: string) {
    const orders = this.orders().filter((o) => o.thesis_id === thesisId)
    const marks = new Map((await this.positions()).map((p) => [p.instrumentId, p.mark]))
    const byInstrument = [...Map.groupBy(orders, (o) => o.instrument_id).entries()].map(([instrumentId, list]) => {
      const state = basis(list)
      const mark = marks.get(instrumentId)
      return { ...state, open: state.shares > 1e-9 && mark !== undefined ? state.shares * mark - state.cost : 0 }
    })
    return {
      open: byInstrument.reduce((sum, i) => sum + i.open, 0),
      realised: byInstrument.reduce((sum, i) => sum + i.realised, 0),
      positions: byInstrument.filter((i) => i.shares > 1e-9).length,
      trades: orders.length,
    }
  }

  /**
   * What each market traded this epoch made, closed ones included: realised on what was sold or paid
   * out when the market resolved, open on what is still held at the current price. The totals add up
   * to the book's P&L since start.
   */
  async pnlByMarket() {
    const positions = new Map((await this.positions()).map((p) => [p.instrumentId, p]))
    return [...Map.groupBy(this.orders(), (o) => o.instrument_id).entries()].map(([instrumentId, list]) => {
      const state = basis(list)
      const position = positions.get(instrumentId)
      const held = state.shares > 1e-9
      const settled = held && position?.settled ? position.settled.value - state.cost : 0
      return {
        instrumentId,
        status: !held ? ("closed" as const) : position?.settled ? ("resolved" as const) : ("held" as const),
        payout: position?.settled?.payout,
        realised: state.realised + settled,
        // Undefined when there is no price for what is still held.
        open: !held || position?.settled ? 0 : position?.pnl,
        trades: list.length,
        lastAt: Math.max(...list.map((o) => o.created_at)),
      }
    })
  }

  /**
   * Whether the price moved the trader's way after each buy: the price a week later (or now, for
   * buys younger than a week) against the price paid.
   */
  entries() {
    const week = 7 * 24 * 60 * 60 * 1000
    const buys = this.orders().filter((o) => o.side === "buy")
    const judged = buys.flatMap((o) => {
      const young = this.now().getTime() - o.created_at < week
      const later = young
        ? this.world.storedQuote(o.instrument_id)
        : this.db
            .query<{ mid: number | null; last: number | null; bid: number | null }, [string, number]>(
              "select mid, last, bid from quote where instrument_id = ? and as_of >= ? order by as_of limit 1",
            )
            .get(o.instrument_id, o.created_at + week) ?? undefined
      const price = later?.mid ?? later?.last ?? later?.bid ?? undefined
      return price === undefined || price === null ? [] : [{ moved: price > o.avg_price, young }]
    })
    return { movedYourWay: judged.filter((j) => j.moved).length, of: judged.length, young: judged.filter((j) => j.young).length }
  }

  /**
   * How an order moves the limits it counts toward: its event and its linked cluster, each as a share
   * of equity before and after, and the forecast it is priced against. Same numbers as the limit check.
   */
  async impact(order: OrderPreview) {
    const book = await this.book()
    const exposure = await this.exposure(book)
    const limits = this.limits()
    const event = this.eventOf(order.instrumentId)
    const cluster = this.clusterOf(order.instrumentId)
    const share = (value: number) => (book.equity > 0 ? value / book.equity : 0)
    const change = order.side === "buy" ? order.cash : -order.notional
    const eventNow = exposure.events.find((e) => e.id === event)?.value ?? 0
    const clusterNow = exposure.clusters.find((c) => c.id === cluster)?.value ?? 0
    return {
      event: { title: this.eventTitle(event), before: share(eventNow), after: share(Math.max(0, eventNow + change)), limit: limits.event },
      cluster:
        this.clusterSize(cluster) > 1
          ? { title: this.clusterTitle(cluster), before: share(clusterNow), after: share(Math.max(0, clusterNow + change)), limit: limits.cluster }
          : undefined,
      forecast: await this.forecastFor(order.instrumentId),
    }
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

  /**
   * The probability that this outcome pays, from the one forecast (the trader's if newest, else the
   * desk's): on this outcome, or one minus the forecast on its other side.
   */
  private async forecastFor(instrumentId: string) {
    const own = this.world.views.forecastOf(instrumentId)
    if (own) return own.probability
    const instrument = await this.world.instrument(instrumentId)
    if (!instrument.eventId) return undefined
    const siblings = (await this.world.event(instrument.eventId)).instrumentIds.filter((id) => id !== instrumentId)
    if (siblings.length !== 1) return undefined
    const other = this.world.views.forecastOf(siblings[0]!)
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

  /** A group's or market's title, for "Largest event, Hormuz reopening". */
  private eventTitle(id: string) {
    return (
      this.world.group(id)?.title ??
      this.db.query<{ title: string }, [string]>("select title from event where id = ?").get(id)?.title ??
      id
    )
  }

  /** A cluster named by its first two markets on the map: "Fed decision and Core PCE". */
  private clusterTitle(id: string) {
    const titles = [...this.component(id)]
      .filter((node) => !node.startsWith("driver:"))
      .flatMap((node) => this.db.query<{ title: string }, [string]>("select title from map_node where id = ?").get(node)?.title ?? [])
    return titles.length ? titles.slice(0, 2).join(" and ") : this.eventTitle(id)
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
      return {
        shares: acc.shares + take,
        notional: acc.notional + take * level.price,
        levels: take > 1e-9 ? [...acc.levels, { price: level.price, shares: take }] : acc.levels,
      }
    },
    { shares: 0, notional: 0, levels: [] as { price: number; shares: number }[] },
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

interface LimitRow {
  id: number
  instrument_id: string
  side: Side
  shares: number
  limit_price: number
  thesis_id: string | null
  status: string
  order_id: number | null
  placed_by: string
  created_at: number
}

function toResting(row: LimitRow): RestingOrder {
  return {
    id: row.id,
    instrumentId: row.instrument_id,
    side: row.side,
    shares: row.shares,
    limitPrice: row.limit_price,
    thesisId: row.thesis_id ?? undefined,
    status: row.status as RestingOrder["status"],
    orderId: row.order_id ?? undefined,
    placedBy: row.placed_by,
    createdAt: new Date(row.created_at),
  }
}

/** Shares still held, their cost, and what sells realised, at the running average cost. */
function basis(orders: OrderRow[]) {
  return orders.reduce(
    (acc, o) => {
      if (o.side === "buy") return { ...acc, shares: acc.shares + o.shares, cost: acc.cost + o.shares * o.avg_price + o.fee }
      const avg = acc.shares ? acc.cost / acc.shares : 0
      return { shares: acc.shares - o.shares, cost: acc.cost - avg * o.shares, realised: acc.realised + o.shares * o.avg_price - o.fee - avg * o.shares }
    },
    { shares: 0, cost: 0, realised: 0 },
  )
}
