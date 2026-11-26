import { Database } from "bun:sqlite"
import { mkdirSync } from "fs"
import os from "os"
import path from "path"
import type {
  Account,
  Book,
  Candle,
  Fill,
  Instrument,
  Interval,
  MarketGroup,
  Position,
  Quote,
  Range,
  Resolution,
  SearchOptions,
  Venue,
  VenueEvent,
} from "@aryabhata/venue-sdk"
import { NotFoundError } from "@aryabhata/venue-sdk"
import { DDL, SCHEMA_VERSION } from "./schema"
import { Paper } from "./paper"
import { Models } from "./models"
import { Research } from "./research"
import { Views } from "./views"
import { freeBase, outcomeCode, tickerBase } from "./ticker"

/** How long each kind of venue data is served from the store before refetching, in ms. */
export const FRESHNESS = {
  quote: 30_000,
  book: 30_000,
  position: 120_000,
  fill: 120_000,
  instrument: 3_600_000,
  event: 3_600_000,
  resolution: 3_600_000,
} as const

export type Freshness = { [K in keyof typeof FRESHNESS]: number }

export interface WorldOptions {
  /** SQLite file path, or ":memory:". */
  path: string
  venues: Venue[]
  now?: () => Date
  freshness?: Partial<Freshness>
  /** Folder for thesis Markdown files. Defaults to `theses/` beside the database. */
  thesesDir?: string
}

/** An instrument plus the ticker the harness gave it. */
export interface Listed extends Instrument {
  ticker: string
}

/**
 * The world model's venue side: every read goes through here. A read serves the
 * stored value while it is fresher than its limit, otherwise fetches from the
 * venue, stores the result and returns it. Every value keeps its `asOf` and
 * `source`, so callers can always say how old a number is and where it came from.
 */
export class World {
  private readonly db: Database
  private readonly venues: Map<string, Venue>
  private readonly now: () => Date
  private readonly freshness: Freshness
  /** The trader's events, theses, claims, forecasts and evidence. */
  readonly views: Views
  /** Company models and the chats their pages talk in. */
  readonly models: Models

  constructor(options: WorldOptions) {
    if (options.path !== ":memory:") mkdirSync(path.dirname(options.path), { recursive: true })
    this.db = new Database(options.path, { create: true, strict: true })
    this.db.exec("pragma journal_mode = wal; pragma foreign_keys = on;")
    this.db.exec(DDL)
    // Columns added after a table first shipped; older world.db files get them here.
    const addColumn = (table: string, column: string, type: string) => {
      const columns = this.db.query<{ name: string }, []>(`pragma table_info(${table})`).all()
      if (!columns.some((c) => c.name === column)) this.db.exec(`alter table ${table} add column ${column} ${type}`)
    }
    addColumn("position", "status", "text")
    addColumn("evidence", "link_id", "integer")
    addColumn("evidence", "session_id", "text")
    addColumn("evidence", "branch_id", "integer")
    addColumn("branch", "agent", "text")
    addColumn("branch", "kind", "text")
    addColumn("branch", "origin", "text")
    addColumn("branch", "stance", "text")
    addColumn("branch", "subagent_session_id", "text")
    addColumn("branch", "if_target", "text")
    addColumn("branch", "if_probability", "real")
    addColumn("thesis", "closed_reason", "text")
    addColumn("thesis", "outcome", "text")
    addColumn("thesis", "kill_triggered_at", "integer")
    // The Bayesian map (bayes.ts): signed edge weights, driver base rates, likelihood ratios, how sure
    // a report is accurate, searches that found nothing, a route's probability, and why a forecast moved.
    addColumn("map_link", "weight", "real")
    addColumn("map_node", "prior", "real")
    addColumn("map_node", "prior_why", "text")
    addColumn("evidence", "lr", "real")
    addColumn("evidence", "p_true", "real")
    addColumn("evidence", "kind", "text")
    addColumn("evidence", "resolutive", "integer")
    addColumn("evidence", "source_rank", "text")
    addColumn("branch", "probability", "real")
    addColumn("desk_forecast", "lean", "text")
    addColumn("desk_forecast", "because", "text")
    addColumn("desk_forecast", "method", "text")
    addColumn("desk_forecast", "own", "real")
    // A forecast left unblended because of evidence the market had not reacted to, and the price then.
    addColumn("desk_forecast", "unpriced", "integer")
    addColumn("desk_forecast", "unpriced_from", "real")
    // The 4:1 market blend, kept to compare with the 2:1 the trader sees (views.MARKET_WEIGHT).
    addColumn("desk_forecast", "blend_alt", "real")
    // A direction the desk is convinced the market resolves ("yes" or "no" on that ticker), when it is.
    addColumn("desk_forecast", "belief", "text")
    this.db.exec("create index if not exists evidence_session on evidence (session_id)")
    this.db.query("insert or replace into meta (key, value) values ('schema_version', ?)").run(String(SCHEMA_VERSION))
    this.venues = new Map(options.venues.map((venue) => [venue.id, venue]))
    this.now = options.now ?? (() => new Date())
    this.freshness = { ...FRESHNESS, ...options.freshness }
    const thesesDir =
      options.thesesDir ??
      (options.path === ":memory:"
        ? path.join(os.tmpdir(), `aryabhata-theses-${process.pid}-${Math.random().toString(36).slice(2)}`)
        : path.join(path.dirname(options.path), "theses"))
    this.views = new Views(this, this.db, this.now, thesesDir)
    this.research = new Research(this, this.db, this.now)
    this.models = new Models(this.db, this.now)
    this.paper = new Paper(this, this.db, this.now)
  }

  /** Paper trading against live books, and the trader's risk limits. */
  readonly paper: Paper

  /** Notes, the causal map, each chat's explorations and what the trader did in a chat. */
  readonly research: Research

  /** A group with its markets in venue order, each with its YES (or first) outcome, from the store. */
  group(id: string): StoredGroup | undefined {
    const row = this.db.query<GroupRow, [string]>("select * from market_group where id = ?").get(id)
    if (!row) return undefined
    const members = this.db
      .query<{ event_id: string; label: string | null }, [string]>("select event_id, label from group_member where group_id = ? order by rowid")
      .all(id)
      .flatMap((member) => {
        const outcomes = this.outcomesOf(member.event_id)
        const yes = outcomes.find((o) => outcomeCode(o.outcome ?? undefined) === "Y") ?? outcomes[0]
        const row = yes && this.db.query<InstrumentRow, [string]>("select * from instrument where id = ?").get(yes.id)
        return row ? [{ eventId: member.event_id, label: member.label ?? undefined, instrument: this.listed(toInstrument(row)) }] : []
      })
    return {
      id: row.id,
      venue: row.venue,
      title: row.title,
      exclusive: row.exclusive === 1,
      volume: row.volume ?? undefined,
      volume24h: row.volume_24h ?? undefined,
      members,
    }
  }

  /** The group a market belongs to, if the venue listed it in one. */
  groupOf(instrumentId: string) {
    const row = this.db
      .query<{ group_id: string }, [string]>(
        "select m.group_id from group_member m join instrument i on i.event_id = m.event_id where i.id = ?",
      )
      .get(instrumentId)
    return row?.group_id
  }

  /**
   * For the Yes of one market in a group only one of which can win: the No of every other one. Each pays whenever
   * this Yes does, and in more cases.
   */
  otherNos(instrumentId: string) {
    const own = this.storedTicker(instrumentId)
    const groupId = this.groupOf(instrumentId)
    const group = groupId ? this.group(groupId) : undefined
    if (!own || !group?.exclusive || outcomeCode(own.outcome) !== "Y") return []
    return group.members
      .filter((member) => member.eventId !== own.eventId)
      .flatMap((member) => {
        const no = this.outcomesOf(member.eventId).find((o) => outcomeCode(o.outcome ?? undefined) === "N")
        const listed = no && this.storedTicker(no.id)
        return listed ? [{ ...listed, label: member.label }] : []
      })
  }

  /** The last stored quote, without fetching: for quick reads such as the agent's context. */
  storedQuote(id: string) {
    const row = this.latest<QuoteRow>("quote", id)
    return row ? toQuote(row) : undefined
  }

  close() {
    this.db.close()
  }

  /** Searches the venues and lists what they return, with tickers. */
  async search(query: string, opts?: SearchOptions & { venue?: string }) {
    const venues = opts?.venue ? [this.venue(opts.venue)] : [...this.venues.values()]
    const found = (await Promise.all(venues.filter((v) => v.capabilities.search).map((v) => v.search(query, opts)))).flat()
    this.storeInstruments(found)
    return found.map((instrument) => this.listed(instrument))
  }

  /** Markets that moved most in the last day, across venues that can say, largest move first. */
  async movers(limit = 3) {
    const found = (await Promise.all([...this.venues.values()].map((v) => v.movers?.(limit) ?? Promise.resolve([])))).flat()
    this.storeInstruments(found.map((m) => m.instrument))
    return found
      .sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h))
      .slice(0, limit)
      .map((m) => ({ instrument: this.listed(m.instrument), change24h: m.change24h }))
  }

  /** Searches only what is already stored: names and tickers, every word must match. */
  find(query: string, limit = 20) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    if (words.length === 0) return []
    const rows = this.db
      .query<InstrumentRow, []>("select * from instrument")
      .all()
      .map((row) => this.listed(toInstrument(row)))
    return rows
      .filter((item) => words.every((word) => `${item.ticker} ${item.name}`.toLowerCase().includes(word)))
      .sort((a, b) => Number(b.active) - Number(a.active) || a.ticker.localeCompare(b.ticker))
      .slice(0, limit)
  }

  async instrument(id: string) {
    const row = this.db.query<InstrumentRow, [string]>("select * from instrument where id = ?").get(id)
    if (row && this.fresh(row.fetched_at, "instrument")) return this.listed(toInstrument(row))
    const fetched = await this.venueOf(id).instrument(id).catch((error: unknown) => {
      if (!row || !(error instanceof NotFoundError)) throw error
      this.retire(row.event_id ?? undefined, id)
    })
    if (!fetched) return this.listed({ ...toInstrument(row!), active: false })
    this.storeInstruments([fetched])
    return this.listed(fetched)
  }

  async event(id: string): Promise<VenueEvent> {
    const row = this.db.query<EventRow, [string]>("select * from event where id = ?").get(id)
    if (row && this.fresh(row.fetched_at, "event")) return toEvent(row)
    const fetched = await this.venueOf(id).event(id).catch((error: unknown) => {
      if (!row || !(error instanceof NotFoundError)) throw error
      this.retire(id)
    })
    if (!fetched) return toEvent(row!)
    this.db
      .query(
        `insert or replace into event (id, venue, title, resolution_rule, resolve_by, category, instrument_ids, fetched_at)
         values (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        fetched.id,
        fetched.venue,
        fetched.title,
        fetched.resolutionRule,
        fetched.resolveBy?.getTime() ?? null,
        fetched.category ?? null,
        JSON.stringify(fetched.instrumentIds),
        this.now().getTime(),
      )
    return fetched
  }

  async quote(id: string) {
    const [quote] = await this.quotes([id])
    return quote!
  }

  async quotes(ids: string[]): Promise<Quote[]> {
    const stored = new Map(ids.flatMap((id) => {
      const row = this.latest<QuoteRow>("quote", id)
      return row && this.fresh(row.fetched_at, "quote") ? [[id, toQuote(row)] as const] : []
    }))
    const missing = ids.filter((id) => !stored.has(id))
    const fetched = (
      await Promise.all(
        [...Map.groupBy(missing, (id) => this.venueOf(id)).entries()].map(([venue, group]) => venue.quotes(group)),
      )
    ).flat()
    const insert = this.db.query(
      "insert into quote (instrument_id, as_of, bid, ask, last, mid, source, fetched_at) values (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    const fetchedAt = this.now().getTime()
    this.db.transaction(() =>
      fetched.forEach((q) =>
        insert.run(q.instrumentId, q.asOf.getTime(), q.bid ?? null, q.ask ?? null, q.last ?? null, q.mid ?? null, q.source, fetchedAt),
      ),
    )()
    const byId = new Map([...stored, ...fetched.map((q) => [q.instrumentId, q] as const)])
    return ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []))
  }

  async book(id: string): Promise<Book> {
    const row = this.latest<BookRow>("book", id)
    if (row && this.fresh(row.fetched_at, "book")) return toBook(row)
    const book = await this.venueOf(id).book(id)
    this.db
      .query("insert into book (instrument_id, as_of, bids, asks, source, fetched_at) values (?, ?, ?, ?, ?, ?)")
      .run(id, book.asOf.getTime(), JSON.stringify(book.bids), JSON.stringify(book.asks), book.source, this.now().getTime())
    return book
  }

  /** Price history. Fetched each call (ranges vary) and kept, so past points stay available offline. */
  async history(id: string, range: Range, interval: Interval): Promise<Candle[]> {
    const candles = await this.venueOf(id).history(id, range, interval)
    const upsert = this.db.query(
      `insert or replace into candle (instrument_id, interval, time, open, high, low, close, volume)
       values (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    this.db.transaction(() =>
      candles.forEach((c) => upsert.run(id, interval, c.time.getTime(), c.open, c.high, c.low, c.close, c.volume ?? null)),
    )()
    return candles
  }

  /** Stored candles only, for offline reads. */
  storedHistory(id: string, range: Range, interval: Interval): Candle[] {
    return this.db
      .query<CandleRow, [string, string, number, number]>(
        "select * from candle where instrument_id = ? and interval = ? and time between ? and ? order by time",
      )
      .all(id, interval, range.from.getTime(), range.to.getTime())
      .map((row) => ({
        time: new Date(row.time),
        open: row.open,
        high: row.high,
        low: row.low,
        close: row.close,
        volume: row.volume ?? undefined,
      }))
  }

  addAccount(account: Account) {
    this.db
      .query("insert or replace into account (venue, ref, label) values (?, ?, ?)")
      .run(account.venue, account.ref, account.label ?? null)
  }

  accounts(): Account[] {
    return this.db
      .query<{ venue: string; ref: string; label: string | null }, []>("select * from account order by venue, ref")
      .all()
      .map((row) => ({ venue: row.venue, ref: row.ref, label: row.label ?? undefined }))
  }

  /** The account's latest position snapshot, refetched when stale. */
  async positions(account: Account): Promise<Position[]> {
    const synced = this.synced(account, "position")
    if (synced !== undefined && this.fresh(synced, "position")) return this.storedPositions(account, synced)
    const positions = await this.venue(account.venue).positions(account)
    const fetchedAt = this.now().getTime()
    const insert = this.db.query(
      `insert into position (venue, account_ref, instrument_id, size, avg_entry, mark, value_usd, unrealized_pnl_usd, status, as_of, source, fetched_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    this.db.transaction(() => {
      positions.forEach((p) =>
        insert.run(
          account.venue,
          account.ref,
          p.instrumentId,
          p.size,
          p.avgEntry ?? null,
          p.mark ?? null,
          p.valueUsd ?? null,
          p.unrealizedPnlUsd ?? null,
          p.status ?? null,
          p.asOf.getTime(),
          p.source,
          fetchedAt,
        ),
      )
      this.markSynced(account, "position", fetchedAt)
    })()
    return positions
  }

  /** USD the account holds to trade with, when its venue can say. */
  async cash(account: Account) {
    return this.venue(account.venue).cash?.(account)
  }

  /** The account's last stored position snapshot, without fetching. */
  lastPositions(account: Account): Position[] {
    const synced = this.synced(account, "position")
    return synced === undefined ? [] : this.storedPositions(account, synced)
  }

  /** The stored ticker of an instrument, without fetching. */
  storedTicker(id: string) {
    const row = this.db.query<InstrumentRow, [string]>("select * from instrument where id = ?").get(id)
    return row ? this.listed(toInstrument(row)) : undefined
  }

  /** All stored fills for the account, fetching only those newer than the last stored one. */
  async fills(account: Account): Promise<Fill[]> {
    const synced = this.synced(account, "fill")
    if (synced === undefined || !this.fresh(synced, "fill")) {
      const last = this.db
        .query<{ time: number | null }, [string, string]>("select max(time) as time from fill where venue = ? and account_ref = ?")
        .get(account.venue, account.ref)
      const fetched = await this.venue(account.venue).fills(account, last?.time ? new Date(last.time) : undefined)
      const insert = this.db.query(
        `insert or ignore into fill (venue, account_ref, venue_fill_id, instrument_id, side, size, price, fee_usd, time, source)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      this.db.transaction(() => {
        fetched.forEach((f) =>
          insert.run(account.venue, account.ref, f.venueFillId, f.instrumentId, f.side, f.size, f.price, f.feeUsd ?? null, f.time.getTime(), f.source),
        )
        this.markSynced(account, "fill", this.now().getTime())
      })()
    }
    return this.db
      .query<FillRow, [string, string]>("select * from fill where venue = ? and account_ref = ? order by time")
      .all(account.venue, account.ref)
      .map((row) => ({
        account,
        instrumentId: row.instrument_id,
        side: row.side as Fill["side"],
        size: row.size,
        price: row.price,
        feeUsd: row.fee_usd ?? undefined,
        time: new Date(row.time),
        venueFillId: row.venue_fill_id,
        asOf: new Date(row.time),
        source: row.source,
      }))
  }

  /** The outcome already stored, without asking the venue. */
  storedResolution(id: string): Resolution | undefined {
    const row = this.db.query<ResolutionRow, [string]>("select * from resolution where instrument_id = ?").get(id)
    return row ? toResolution(row) : undefined
  }

  async resolution(id: string): Promise<Resolution | null> {
    // A resolution never changes once stored.
    const stored = this.storedResolution(id)
    if (stored) return stored
    const resolution = await this.venueOf(id).resolution(id)
    if (!resolution) return null
    this.db
      .query("insert or replace into resolution (instrument_id, outcome, payout, resolved_at, source) values (?, ?, ?, ?, ?)")
      .run(id, resolution.outcome, resolution.payout, resolution.resolvedAt.getTime(), resolution.source)
    return resolution
  }

  /** Resolves a ticker, alias or instrument id to an instrument id. A bare base means its YES (or first) outcome. */
  resolve(text: string): string | undefined {
    const key = text.trim().toUpperCase()
    const alias = this.db.query<{ target: string }, [string]>("select target from alias where alias = ?").get(key)
    if (alias) return this.resolve(alias.target)
    if (this.db.query("select 1 from instrument where id = ?").get(text.trim())) return text.trim()
    const [base, code] = key.split(".")
    const ticker = this.db.query<{ event_id: string }, [string]>("select event_id from ticker where base = ?").get(base!)
    if (!ticker) return undefined
    const outcomes = this.outcomesOf(ticker.event_id)
    if (code) return outcomes.find((o) => outcomeCode(o.outcome ?? undefined) === code)?.id
    return (outcomes.find((o) => outcomeCode(o.outcome ?? undefined) === "Y") ?? outcomes[0])?.id
  }

  /** Points an alias at a ticker or instrument. Aliases win over generated tickers. */
  alias(name: string, target: string) {
    const resolved = this.resolve(target)
    if (!resolved) throw new Error(`unknown ticker or instrument: ${target}`)
    this.db.query("insert or replace into alias (alias, target) values (?, ?)").run(name.trim().toUpperCase(), resolved)
  }

  removeAccount(account: Pick<Account, "venue" | "ref">) {
    this.db.query("delete from account where venue = ? and ref = ?").run(account.venue, account.ref)
  }

  /** The instrument a chat is looking at, so commands without a ticker apply to it. */
  focus(sessionID: string) {
    return this.db
      .query<{ instrument_id: string }, [string]>("select instrument_id from focus where session_id = ?")
      .get(sessionID)?.instrument_id
  }

  setFocus(sessionID: string, instrumentId: string) {
    this.db
      .query("insert or replace into focus (session_id, instrument_id, updated_at) values (?, ?, ?)")
      .run(sessionID, instrumentId, this.now().getTime())
  }

  aliases() {
    return this.db.query<{ alias: string; target: string }, []>("select * from alias order by alias").all()
  }

  /** The instrument's ticker. Assigns one if it has none. */
  ticker(instrument: Instrument) {
    return this.listed(instrument).ticker
  }

  private listed(instrument: Instrument): Listed {
    if (!instrument.eventId) return { ...instrument, ticker: instrument.symbol.toUpperCase() }
    return { ...instrument, ticker: `${this.baseFor(instrument)}.${outcomeCode(instrument.outcome)}` }
  }

  private baseFor(instrument: Instrument) {
    const existing = this.db
      .query<{ base: string }, [string]>("select base from ticker where event_id = ?")
      .get(instrument.eventId!)
    if (existing) return existing.base
    // Without the venue's question, use the name minus its " — Outcome" suffix, so both outcomes share a base.
    const title =
      typeof instrument.terms.question === "string"
        ? instrument.terms.question
        : instrument.name.replace(new RegExp(`\\s+—\\s+${escape(instrument.outcome ?? "")}$`), "")
    const base = freeBase(tickerBase(title, instrument.terms.endDate as string | undefined), (candidate) =>
      Boolean(this.db.query("select 1 from ticker where base = ?").get(candidate)),
    )
    this.db.query("insert into ticker (base, event_id, created_at) values (?, ?, ?)").run(base, instrument.eventId!, this.now().getTime())
    return base
  }

  /** The event's stored outcome instruments, in the order they were first stored. */
  /**
   * Venues drop archived markets from their listings. The saved copy still answers (its rules and
   * outcomes stand), marked as no longer trading and not asked for again until it goes stale.
   */
  private retire(eventId?: string, instrumentId?: string) {
    const at = this.now().getTime()
    if (eventId) this.db.query("update event set fetched_at = ? where id = ?").run(at, eventId)
    this.db
      .query("update instrument set active = 0, fetched_at = ? where id = ? or event_id = ?")
      .run(at, instrumentId ?? null, eventId ?? null)
  }

  /** A market's outcomes as stored, without fetching. */
  outcomesOf(eventId: string) {
    return this.db
      .query<{ id: string; outcome: string | null }, [string]>("select id, outcome from instrument where event_id = ? order by rowid")
      .all(eventId)
  }

  private storeInstruments(instruments: Instrument[]) {
    const upsert = this.db.query(
      `insert into instrument (id, venue, type, symbol, name, quote_currency, event_id, outcome, terms, active, fetched_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict (id) do update set name = excluded.name, terms = excluded.terms, active = excluded.active,
         fetched_at = excluded.fetched_at`,
    )
    const fetchedAt = this.now().getTime()
    this.db.transaction(() =>
      instruments.forEach((i) =>
        upsert.run(
          i.id,
          i.venue,
          i.type,
          i.symbol,
          i.name,
          i.quoteCurrency,
          i.eventId ?? null,
          i.outcome ?? null,
          JSON.stringify(i.terms),
          i.active ? 1 : 0,
          fetchedAt,
        ),
      ),
    )()
    const grouped = instruments.filter((i): i is Instrument & { group: MarketGroup; eventId: string } => Boolean(i.group && i.eventId))
    const group = this.db.query(
      `insert into market_group (id, venue, title, exclusive, volume, volume_24h, fetched_at) values (?, ?, ?, ?, ?, ?, ?)
       on conflict (id) do update set title = excluded.title, exclusive = excluded.exclusive, volume = excluded.volume,
         volume_24h = excluded.volume_24h, fetched_at = excluded.fetched_at`,
    )
    const member = this.db.query("insert or replace into group_member (group_id, event_id, label) values (?, ?, ?)")
    this.db.transaction(() =>
      grouped.forEach((i) => {
        group.run(i.group.id, i.venue, i.group.title, i.group.exclusive ? 1 : 0, i.group.volume ?? null, i.group.volume24h ?? null, fetchedAt)
        member.run(i.group.id, i.eventId, i.group.label ?? null)
      }),
    )()
  }

  private storedPositions(account: Account, fetchedAt: number): Position[] {
    return this.db
      .query<PositionRow, [string, string, number]>(
        "select * from position where venue = ? and account_ref = ? and fetched_at = ? order by value_usd desc",
      )
      .all(account.venue, account.ref, fetchedAt)
      .map((row) => ({
        account,
        instrumentId: row.instrument_id,
        size: row.size,
        avgEntry: row.avg_entry ?? undefined,
        mark: row.mark ?? undefined,
        valueUsd: row.value_usd ?? undefined,
        unrealizedPnlUsd: row.unrealized_pnl_usd ?? undefined,
        status: (row.status ?? undefined) as Position["status"],
        asOf: new Date(row.as_of),
        source: row.source,
      }))
  }

  private synced(account: Account, kind: "position" | "fill") {
    return this.db
      .query<{ fetched_at: number }, [string, string, string]>(
        "select fetched_at from sync where venue = ? and account_ref = ? and kind = ?",
      )
      .get(account.venue, account.ref, kind)?.fetched_at
  }

  private markSynced(account: Account, kind: "position" | "fill", fetchedAt: number) {
    this.db
      .query("insert or replace into sync (venue, account_ref, kind, fetched_at) values (?, ?, ?, ?)")
      .run(account.venue, account.ref, kind, fetchedAt)
  }

  private latest<Row>(table: "quote" | "book", id: string) {
    return this.db
      .query<Row, [string]>(`select * from ${table} where instrument_id = ? order by fetched_at desc, rowid desc limit 1`)
      .get(id)
  }

  private fresh(fetchedAt: number, kind: keyof Freshness) {
    return this.now().getTime() - fetchedAt < this.freshness[kind]
  }

  private venue(id: string) {
    const venue = this.venues.get(id)
    if (!venue) throw new Error(`no venue registered: ${id}`)
    return venue
  }

  private venueOf(instrumentId: string) {
    return this.venue(instrumentId.split(":")[0]!)
  }
}

export interface StoredGroup {
  id: string
  venue: string
  title: string
  exclusive: boolean
  volume?: number
  volume24h?: number
  members: { eventId: string; label?: string; instrument: Listed }[]
}

interface GroupRow {
  id: string
  venue: string
  title: string
  exclusive: number
  volume: number | null
  volume_24h: number | null
}

interface InstrumentRow {
  id: string
  venue: string
  type: string
  symbol: string
  name: string
  quote_currency: string
  event_id: string | null
  outcome: string | null
  terms: string
  active: number
  fetched_at: number
}

interface EventRow {
  id: string
  venue: string
  title: string
  resolution_rule: string
  resolve_by: number | null
  category: string | null
  instrument_ids: string
  fetched_at: number
}

interface QuoteRow {
  instrument_id: string
  as_of: number
  bid: number | null
  ask: number | null
  last: number | null
  mid: number | null
  source: string
  fetched_at: number
}

interface BookRow {
  instrument_id: string
  as_of: number
  bids: string
  asks: string
  source: string
  fetched_at: number
}

interface CandleRow {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number | null
}

interface PositionRow {
  instrument_id: string
  size: number
  avg_entry: number | null
  mark: number | null
  value_usd: number | null
  unrealized_pnl_usd: number | null
  status: string | null
  as_of: number
  source: string
}

interface FillRow {
  venue_fill_id: string
  instrument_id: string
  side: string
  size: number
  price: number
  fee_usd: number | null
  time: number
  source: string
}

interface ResolutionRow {
  instrument_id: string
  outcome: string
  payout: number
  resolved_at: number
  source: string
}

function toInstrument(row: InstrumentRow): Instrument {
  return {
    id: row.id,
    venue: row.venue,
    type: row.type as Instrument["type"],
    symbol: row.symbol,
    name: row.name,
    quoteCurrency: row.quote_currency,
    eventId: row.event_id ?? undefined,
    outcome: row.outcome ?? undefined,
    terms: JSON.parse(row.terms),
    active: row.active === 1,
  }
}

function toEvent(row: EventRow): VenueEvent {
  return {
    id: row.id,
    venue: row.venue,
    title: row.title,
    resolutionRule: row.resolution_rule,
    resolveBy: row.resolve_by === null ? undefined : new Date(row.resolve_by),
    category: row.category ?? undefined,
    instrumentIds: JSON.parse(row.instrument_ids),
  }
}

function toQuote(row: QuoteRow): Quote {
  return {
    instrumentId: row.instrument_id,
    bid: row.bid ?? undefined,
    ask: row.ask ?? undefined,
    last: row.last ?? undefined,
    mid: row.mid ?? undefined,
    asOf: new Date(row.as_of),
    source: row.source,
  }
}

function toBook(row: BookRow): Book {
  return {
    instrumentId: row.instrument_id,
    bids: JSON.parse(row.bids),
    asks: JSON.parse(row.asks),
    asOf: new Date(row.as_of),
    source: row.source,
  }
}

function toResolution(row: ResolutionRow): Resolution {
  return {
    instrumentId: row.instrument_id,
    outcome: row.outcome,
    payout: row.payout,
    resolvedAt: new Date(row.resolved_at),
    asOf: new Date(row.resolved_at),
    source: row.source,
  }
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
