import type { Database } from "bun:sqlite"
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "fs"
import path from "path"
import { clean } from "./research"
import type { World } from "./world"

/**
 * The trader's side of the world model: their own events, theses and claims,
 * forecasts and evidence. Forecasts and evidence are append-only (database
 * triggers refuse updates and deletes). Every forecast stores the market price
 * at the moment it was made, so skill is measured against the price the trader
 * could have traded at.
 *
 * Theses live in the database and as Markdown files (YAML front matter plus
 * free notes) the trader can edit in any editor; an edited file is read back
 * the next time the thesis is read.
 */

export type Direction = "for" | "against" | "context"
export type Strength = "weak" | "medium" | "strong"
export type ThesisStatus = "draft" | "active" | "closed"

export interface UserEvent {
  id: string
  slug: string
  ticker: string
  title: string
  rule: string
  resolveBy?: Date
  outcome?: "yes" | "no"
  resolvedAt?: Date
}

export interface Forecast {
  id: number
  target: string
  probability: number
  marketPrice?: number
  marketAsOf?: Date
  marketSource?: string
  thesisId?: string
  note?: string
  createdAt: Date
}

export interface Claim {
  id: string
  thesisId: string
  parentId?: string
  text: string
  target?: string
  position: number
}

export interface Thesis {
  id: string
  title: string
  statement: string
  horizon?: string
  kill?: string
  status: ThesisStatus
  notes: string
  markets: string[]
  claims: Claim[]
  closedReason?: string
  outcome?: "right" | "wrong"
  killTriggeredAt?: Date
  createdAt: Date
  updatedAt: Date
  file: string
}

/** The desk's own forecast, kept apart from the trader's and labelled as AI wherever it is shown. */
export interface DeskForecast {
  id: number
  target: string
  /** What the desk forecasts: its own view blended with the market (see MARKET_WEIGHT). */
  probability: number
  /** The desk's own view, formed before looking at the market; undefined on forecasts made before blending. */
  own?: number
  /** Evidence the market had not reacted to, for which the own view was recorded unblended; and the Yes price then. */
  unpriced?: number
  unpricedFrom?: number
  /** The same view blended four parts market to one, kept to compare with the two-to-one shown. */
  blendAlt?: number
  /** The way the desk is convinced this ticker resolves, when it is convinced; a forecast need not carry one. */
  belief?: "yes" | "no"
  rationale: string
  /** The evidence or analysis that moved it, and how the number was worked out, so it can be worked out again. */
  because?: string
  method?: string
  marketPrice?: number
  marketAsOf?: Date
  sessionID?: string
  createdAt: Date
}

export type DraftStatus = "open" | "saved" | "dismissed"

/** A thesis the desk sees forming in a chat. It becomes a thesis only when the trader saves it. */
export interface ThesisDraft {
  id: string
  sessionID: string
  title: string
  statement: string
  kill?: string
  horizon?: string
  markets: string[]
  body: string
  status: DraftStatus
  thesisId?: string
  createdAt: Date
}

export type SourceRank = "primary" | "press" | "weak"

export interface Evidence {
  id: number
  thesisId?: string
  claimId?: string
  target?: string
  direction: Direction
  strength: Strength
  summary: string
  quote?: string
  sourceUrl?: string
  sourceKind: "web" | "post" | "script" | "note"
  /** How close the source is to the fact: its owner, a reporting outlet, or something that repeats others. */
  sourceRank?: SourceRank
  /** Likelihood ratio, how sure the report is accurate, whether it found nothing, whether it is the resolving event. */
  lr?: number
  pTrue?: number
  kind: "evidence" | "not_found"
  resolutive: boolean
  linkId?: number
  /** The chat it was filed in, and the possibility being explored when it was. */
  sessionID?: string
  branchId?: number
  seenAt: Date
  addedBy: string
  createdAt: Date
}

export interface Scored {
  forecast: Forecast
  outcome: 0 | 1
  brier: number
  marketBrier?: number
}

/** One resolved market, scored on the forecast that stood last: the trader's if newer, else the desk's. */
export interface MarketScore {
  target: string
  by: "trader" | "desk"
  probability: number
  marketPrice?: number
  outcome: 0 | 1
  brier: number
  marketBrier?: number
  /** The desk's view before it was blended with the market. */
  own?: number
}

export interface Record {
  scored: Scored[]
  pending: number
  brier?: number
  marketBrier?: number
  /** Mean of (market Brier − trader Brier) over forecasts with a market price. Positive beats the market. */
  skill?: number
  /** One score per resolved market, from the one forecast (desk or trader). */
  markets: MarketScore[]
  /** Markets where the forecast beat the market price at the same moment, of those with a price. */
  beatMarket: { better: number; of: number }
  /** How often things said at about this probability happened. Below 50% counts from the other side. */
  bands: { from: number; to: number; count: number; happened: number }[]
  /** Resolved markets where the trader replaced the desk's number, and how often theirs scored better. */
  overrides: { resolved: number; betterThanDesk: number }
  /**
   * The desk's own view before blending, against the price at that moment, over resolved markets that have both. The
   * blend is mostly the market, so only this shows whether the desk knows anything the market does not.
   */
  own: { of: number; better: number; brier?: number; marketBrier?: number }
  /** Markets with a forecast that have not resolved. */
  open: number
  /** Enough resolved markets (20) for the numbers to mean something. */
  enough: boolean
}

const ENOUGH = 20

export class Views {
  readonly dir: string

  constructor(
    private readonly world: World,
    private readonly db: Database,
    private readonly now: () => Date,
    dir: string,
  ) {
    this.dir = dir
  }

  // ----- user events -----

  createEvent(input: { title: string; rule: string; resolveBy?: Date }): UserEvent {
    const slug = this.unique("user_event", "slug", slugify(input.title))
    const id = `user:${slug}`
    this.db
      .query("insert into user_event (id, slug, title, rule, resolve_by, created_at) values (?, ?, ?, ?, ?, ?)")
      .run(id, slug, input.title, input.rule, input.resolveBy?.getTime() ?? null, this.now().getTime())
    return this.userEvent(id)!
  }

  userEvent(idOrSlug: string): UserEvent | undefined {
    const key = idOrSlug.replace(/^user:/i, "").replace(/^U:/i, "").toLowerCase()
    const row = this.db.query<UserEventRow, [string]>("select * from user_event where slug = ?").get(key)
    return row ? toUserEvent(row) : undefined
  }

  userEvents() {
    return this.db.query<UserEventRow, []>("select * from user_event order by created_at desc").all().map(toUserEvent)
  }

  resolveEvent(idOrSlug: string, outcome: "yes" | "no") {
    const event = this.userEvent(idOrSlug)
    if (!event) throw new Error(`no event ${idOrSlug}`)
    if (event.outcome) throw new Error(`${event.ticker} already resolved ${event.outcome.toUpperCase()}`)
    this.db.query("update user_event set outcome = ?, resolved_at = ? where id = ?").run(outcome, this.now().getTime(), event.id)
    return this.userEvent(event.id)!
  }

  /** A ticker, alias, instrument id or user-event name, as a forecast target id. */
  target(text: string) {
    const key = clean(text)
    return this.world.resolve(key) ?? this.userEvent(key)?.id
  }

  /** Display name and ticker for a target. */
  async describe(target: string) {
    if (target.startsWith("user:")) {
      const event = this.userEvent(target)
      return { id: target, ticker: event?.ticker ?? target, name: event?.title ?? target }
    }
    const instrument = await this.world.instrument(target)
    return { id: target, ticker: instrument.ticker, name: instrument.name }
  }

  // ----- forecasts -----

  async forecast(input: { target: string; probability: number; thesisId?: string; note?: string }): Promise<Forecast> {
    if (!(input.probability >= 0 && input.probability <= 1)) throw new Error("probability must be between 0 and 1")
    const quote = input.target.startsWith("user:") ? undefined : await this.world.quote(input.target)
    const mid =
      quote?.mid ?? (quote?.bid !== undefined && quote?.ask !== undefined ? (quote.bid + quote.ask) / 2 : quote?.last)
    const result = this.db
      .query(
        `insert into forecast (target, probability, market_price, market_as_of, market_source, thesis_id, note, created_at)
         values (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.target,
        input.probability,
        mid ?? null,
        quote?.asOf.getTime() ?? null,
        quote?.source ?? null,
        input.thesisId ?? null,
        input.note ?? null,
        this.now().getTime(),
      )
    return this.forecastById(Number(result.lastInsertRowid))!
  }

  forecasts(target?: string): Forecast[] {
    const rows = target
      ? this.db.query<ForecastRow, [string]>("select * from forecast where target = ? order by created_at, id").all(target)
      : this.db.query<ForecastRow, []>("select * from forecast order by created_at, id").all()
    return rows.map(toForecast)
  }

  /**
   * Records the desk's forecast with the market price at this moment. `probability` is the desk's own
   * view, formed before looking at the market; what is recorded is that view blended with the market at a
   * fixed weight, because the blend beat both the model and the market alone (Halawi et al. 2024; Schoenegger
   * et al. 2024; Bridgewater AIA Forecaster 2025). The own view and the 4:1 blend are kept beside it.
   */
  async addDeskForecast(input: {
    target: string
    probability: number
    rationale: string
    lean?: "yes" | "no"
    because?: string
    method?: string
    sessionID?: string
    /** Evidence the market has not reacted to: the own view is recorded unblended until it does (see current). */
    unpriced?: { evidenceId: number; from: number }
    belief?: "yes" | "no"
  }): Promise<DeskForecast> {
    if (!(input.probability > 0 && input.probability < 1)) throw new Error("probability must be between 0 and 1")
    if (!input.rationale.trim()) throw new Error("say why, in one or two sentences")
    const quote = input.target.startsWith("user:") ? undefined : await this.world.quote(input.target)
    const mid = quote?.mid ?? (quote?.bid !== undefined && quote?.ask !== undefined ? (quote.bid + quote.ask) / 2 : quote?.last)
    // The blend only beat the model against a real price. A wide or one-sided book's mid is the midpoint
    // of two quotes, not a belief, so the desk's own view stands there.
    const blendable = !input.unpriced && quote?.bid !== undefined && quote?.ask !== undefined && quote.ask - quote.bid <= BLENDABLE_SPREAD && mid !== undefined
    const blended = blendable ? blend(input.probability, mid!) : input.probability
    const result = this.db
      .query(
        `insert into desk_forecast (target, probability, own, rationale, market_price, market_as_of, session_id, created_at, lean, because, unpriced, unpriced_from, blend_alt, belief, method)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.target,
        blended,
        input.probability,
        input.rationale.trim(),
        mid ?? null,
        quote?.asOf.getTime() ?? null,
        input.sessionID ?? null,
        this.now().getTime(),
        input.lean ?? null,
        input.because ?? null,
        input.unpriced?.evidenceId ?? null,
        input.unpriced?.from ?? null,
        blendable ? blend(input.probability, mid!, ALT_MARKET_WEIGHT) : null,
        input.belief ?? null,
        input.method?.trim() || null,
      )
    return this.deskForecasts().find((f) => f.id === Number(result.lastInsertRowid))!
  }

  deskForecasts(target?: string): DeskForecast[] {
    const rows = target
      ? this.db.query<DeskForecastRow, [string]>("select * from desk_forecast where target = ? order by created_at, id").all(target)
      : this.db.query<DeskForecastRow, []>("select * from desk_forecast order by created_at, id").all()
    return rows.map(toDeskForecast)
  }

  /**
   * The one forecast shown for a market: the trader's latest when it is newer than the desk's,
   * otherwise the desk's latest. `at` looks back to what stood at that moment.
   */
  forecastOf(target: string, at?: Date) {
    const before = (d: Date) => !at || d.getTime() <= at.getTime()
    const trader = this.forecasts(target).filter((f) => before(f.createdAt)).at(-1)
    const desk = this.deskForecasts(target).filter((f) => before(f.createdAt)).at(-1)
    if (trader && (!desk || trader.createdAt.getTime() >= desk.createdAt.getTime()))
      return { probability: trader.probability, by: "trader" as const, at: trader.createdAt, marketPrice: trader.marketPrice }
    if (desk) {
      // Shown now, an unpriced forecast falls back to the blend once it lapses; scored, it is what was recorded.
      const quote = at ? undefined : this.world.storedQuote(target)
      const market = quote?.mid ?? quote?.last
      const probability = at ? desk.probability : current(desk, market, this.now())
      return { probability, own: desk.own, belief: desk.belief, by: "desk" as const, at: desk.createdAt, marketPrice: desk.marketPrice }
    }
    return undefined
  }

  private forecastById(id: number) {
    const row = this.db.query<ForecastRow, [number]>("select * from forecast where id = ?").get(id)
    return row ? toForecast(row) : undefined
  }

  // ----- theses -----

  createThesis(input: {
    title: string
    statement: string
    horizon?: string
    kill?: string
    status?: ThesisStatus
    markets?: string[]
    /** The thesis document's body, Markdown. */
    notes?: string
  }): Thesis {
    const id = this.unique("thesis", "id", slugify(input.title))
    const at = this.now().getTime()
    this.db
      .query(
        "insert into thesis (id, title, statement, horizon, kill, status, notes, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(id, input.title, input.statement, input.horizon ?? null, input.kill ?? null, input.status ?? "active", input.notes ?? "", at, at)
    for (const target of input.markets ?? []) this.linkMarket(id, target)
    return this.write(id)
  }

  addClaim(thesisId: string, input: { text: string; target?: string; parentId?: string }): Claim {
    const thesis = this.require(thesisId)
    const position = thesis.claims.length + 1
    const id = `${thesis.id}/c${position}`
    this.db
      .query("insert into claim (id, thesis_id, parent_id, text, target, position, created_at) values (?, ?, ?, ?, ?, ?, ?)")
      .run(id, thesis.id, input.parentId ?? null, input.text, input.target ?? null, position, this.now().getTime())
    if (input.target) this.linkMarket(thesis.id, input.target)
    this.touch(thesis.id)
    this.write(thesis.id)
    return this.require(thesis.id).claims.find((c) => c.id === id)!
  }

  /**
   * Revises a thesis in place: its statement, "wrong if", horizon, document or markets. A changed "wrong if"
   * clears a recorded trigger, since it was the old condition that fired.
   */
  updateThesis(
    thesisId: string,
    input: { title?: string; statement?: string; horizon?: string; kill?: string; notes?: string; markets?: string[] },
  ): Thesis {
    const thesis = this.require(thesisId)
    const killChanged = input.kill !== undefined && input.kill !== thesis.kill
    this.db
      .query(
        `update thesis set title = ?, statement = ?, horizon = ?, kill = ?, notes = ?,
           kill_triggered_at = case when ? then null else kill_triggered_at end where id = ?`,
      )
      .run(
        input.title ?? thesis.title,
        input.statement ?? thesis.statement,
        input.horizon ?? thesis.horizon ?? null,
        input.kill ?? thesis.kill ?? null,
        input.notes ?? thesis.notes,
        killChanged ? 1 : 0,
        thesis.id,
      )
    for (const target of input.markets ?? []) this.linkMarket(thesis.id, target)
    this.touch(thesis.id)
    return this.write(thesis.id)
  }

  /** Closes a thesis with the reason ("replaced by the hike thesis"). */
  closeThesis(thesisId: string, reason: string) {
    const thesis = this.require(thesisId)
    this.db.query("update thesis set status = 'closed', closed_reason = ? where id = ?").run(reason.trim(), thesis.id)
    this.touch(thesis.id)
    return this.write(thesis.id)
  }

  /** Whether a thesis turned out right, once its markets resolved. */
  setOutcome(thesisId: string, outcome: "right" | "wrong") {
    const thesis = this.require(thesisId)
    this.db.query("update thesis set outcome = ? where id = ?").run(outcome, thesis.id)
    this.touch(thesis.id)
    return this.thesis(thesis.id)!
  }

  /** Records that the thesis's "wrong if" condition happened. */
  markKill(thesisId: string, at: Date) {
    const thesis = this.require(thesisId)
    this.db.query("update thesis set kill_triggered_at = ? where id = ?").run(at.getTime(), thesis.id)
    this.touch(thesis.id)
    return this.thesis(thesis.id)!
  }

  // ----- drafts -----

  saveDraft(input: { sessionID: string; title: string; statement: string; kill?: string; horizon?: string; markets: string[]; body: string }): ThesisDraft {
    const id = this.unique("thesis_draft", "id", `draft-${slugify(input.title)}`)
    this.db
      .query(
        `insert into thesis_draft (id, session_id, title, statement, kill, horizon, markets, body, status, created_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
      )
      .run(id, input.sessionID, input.title, input.statement, input.kill ?? null, input.horizon ?? null, JSON.stringify(input.markets), input.body, this.now().getTime())
    return this.drafts({}).find((d) => d.id === id)!
  }

  drafts(filter: { sessionID?: string; status?: DraftStatus }): ThesisDraft[] {
    const clauses = [
      filter.sessionID ? ["session_id = ?", filter.sessionID] : undefined,
      filter.status ? ["status = ?", filter.status] : undefined,
    ].filter((c): c is [string, string] => Boolean(c))
    const where = clauses.length ? `where ${clauses.map((c) => c[0]).join(" and ")}` : ""
    return this.db
      .query<DraftRow, string[]>(`select * from thesis_draft ${where} order by created_at desc, rowid desc`)
      .all(...clauses.map((c) => c[1]))
      .map(toDraft)
  }

  /** Ties evidence to a forming thesis. */
  linkDraftEvidence(draftId: string, evidenceIds: number[]) {
    for (const id of evidenceIds) this.db.query("insert or ignore into draft_evidence (draft_id, evidence_id) values (?, ?)").run(draftId, id)
  }

  settleDraft(id: string, status: "saved" | "dismissed", thesisId?: string) {
    if (!this.drafts({}).some((d) => d.id === id)) throw new Error(`no draft ${id}`)
    this.db.query("update thesis_draft set status = ?, thesis_id = ? where id = ?").run(status, thesisId ?? null, id)
  }

  linkMarket(thesisId: string, target: string) {
    this.db.query("insert or ignore into thesis_market (thesis_id, target) values (?, ?)").run(thesisId, target)
  }

  setStatus(thesisId: string, status: ThesisStatus) {
    const thesis = this.require(thesisId)
    this.db.query("update thesis set status = ? where id = ?").run(status, thesis.id)
    this.touch(thesis.id)
    return this.write(thesis.id)
  }

  /** A thesis by id or title, after reading back any edits made to its file. */
  thesis(idOrTitle: string): Thesis | undefined {
    this.syncFiles()
    const key = clean(idOrTitle)
    const row =
      this.db.query<ThesisRow, [string]>("select * from thesis where id = ?").get(key.toLowerCase()) ??
      this.db.query<ThesisRow, [string]>("select * from thesis where lower(title) = lower(?)").get(key)
    return row ? this.load(row) : undefined
  }

  theses(status?: ThesisStatus): Thesis[] {
    this.syncFiles()
    const rows = status
      ? this.db.query<ThesisRow, [string]>("select * from thesis where status = ? order by updated_at desc").all(status)
      : this.db.query<ThesisRow, []>("select * from thesis order by updated_at desc").all()
    return rows.map((row) => this.load(row))
  }

  /** Theses that include a market, directly or through a claim. */
  thesesFor(target: string) {
    return this.theses().filter((t) => t.markets.includes(target) || t.claims.some((c) => c.target === target))
  }

  // ----- evidence -----

  /**
   * Records evidence. It must bear on something (a claim, thesis, market or map link), and a web
   * source must be the page itself, not the site's home page. The same item recorded twice is
   * returned, not stored again.
   */
  addEvidence(input: {
    thesisId?: string
    claimId?: string
    target?: string
    linkId?: number
    direction: Direction
    /** The old label; when a likelihood ratio is given it is derived from it. */
    strength?: Strength
    /** How many times more likely this report is if the market resolves Yes than if No (or the reverse, per direction). */
    lr?: number
    /** How sure we are the report is accurate. */
    pTrue?: number
    /** A search that found nothing. It moves nothing unless it is diagnostic and carries a likelihood ratio. */
    kind?: "evidence" | "not_found"
    /** Evidence that decides the market (the resolving event itself); it does not fade before resolution. */
    resolutive?: boolean
    summary: string
    quote?: string
    sourceUrl?: string
    sourceKind: Evidence["sourceKind"]
    sourceRank?: SourceRank
    seenAt?: Date
    addedBy: string
    sessionID?: string
    branchId?: number
  }): Evidence {
    const claimId = input.claimId ? clean(input.claimId) : undefined
    const claim = claimId
      ? this.db.query<{ id: string; thesis_id: string; target: string | null }, [string]>("select id, thesis_id, target from claim where id = ?").get(claimId)
      : undefined
    if (claimId && !claim) throw new Error(`no claim ${claimId}`)
    const thesisId = input.thesisId ? this.require(input.thesisId).id : claim?.thesis_id
    const target = input.target ?? claim?.target ?? undefined
    // A view still forming has no market or thesis yet: what is found bears on the question it was found for.
    if (!thesisId && !target && input.linkId === undefined && input.branchId === undefined)
      throw new Error("evidence must bear on something: give a ticker, a thesis, a claim or a map link")
    if (input.sourceKind === "web") requireArticle(input.sourceUrl)
    if (input.lr !== undefined && !(input.lr >= 1)) throw new Error("a likelihood ratio is 1 or more; say the direction with for or against")
    if (input.pTrue !== undefined && !(input.pTrue > 0.5 && input.pTrue <= 1)) throw new Error("how sure the report is accurate: above 0.5, at most 1")
    if (input.lr === undefined && input.strength === undefined) throw new Error("give a likelihood ratio")
    const strength: Strength = input.strength ?? (input.lr! >= 3 ? "strong" : input.lr! >= 2 ? "medium" : "weak")
    const duplicate = this.evidence({ thesisId, claimId, target }).find(
      (e) => e.summary === input.summary && (e.sourceUrl ?? "") === (input.sourceUrl ?? "") && (e.linkId ?? -1) === (input.linkId ?? -1),
    )
    if (duplicate) return duplicate
    const at = this.now().getTime()
    const result = this.db
      .query(
        `insert into evidence (thesis_id, claim_id, target, link_id, direction, strength, summary, quote, source_url, source_kind, seen_at, added_by, created_at, session_id, branch_id, lr, p_true, kind, resolutive, source_rank)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        thesisId ?? null,
        claimId ?? null,
        target ?? null,
        input.linkId ?? null,
        input.direction,
        strength,
        input.summary,
        input.quote ?? null,
        input.sourceUrl ?? null,
        input.sourceKind,
        (input.seenAt ?? this.now()).getTime(),
        input.addedBy,
        at,
        input.sessionID ?? null,
        input.branchId ?? null,
        input.lr ?? null,
        input.pTrue ?? null,
        input.kind ?? "evidence",
        input.resolutive ? 1 : 0,
        input.sourceRank ?? null,
      )
    return this.evidence({}).find((e) => e.id === Number(result.lastInsertRowid))!
  }

  evidence(filter: { thesisId?: string; claimId?: string; target?: string; linkId?: number; sessionID?: string; branchId?: number; draftId?: string }): Evidence[] {
    const clauses = [
      filter.linkId !== undefined ? ["link_id = ?", String(filter.linkId)] : undefined,
      filter.branchId !== undefined ? ["branch_id = ?", String(filter.branchId)] : undefined,
      filter.sessionID ? ["session_id = ?", filter.sessionID] : undefined,
      filter.thesisId
        ? ["thesis_id = ? or id in (select e.evidence_id from draft_evidence e join thesis_draft d on d.id = e.draft_id where d.thesis_id = ?)", filter.thesisId, filter.thesisId]
        : undefined,
      filter.draftId ? ["id in (select evidence_id from draft_evidence where draft_id = ?)", filter.draftId] : undefined,
      filter.claimId ? ["claim_id = ?", filter.claimId] : undefined,
      filter.target ? ["target = ?", filter.target] : undefined,
    ].filter((c): c is string[] => Boolean(c))
    const where = clauses.length ? `where ${clauses.map((c) => `(${c[0]})`).join(" and ")}` : ""
    return this.db
      .query<EvidenceRow, string[]>(`select * from evidence ${where} order by seen_at desc, id desc`)
      .all(...clauses.flatMap((c) => c.slice(1)))
      .map(toEvidence)
  }

  // ----- track record -----

  /** Scores every forecast whose event has resolved. */
  async record(): Promise<Record> {
    const forecasts = this.forecasts()
    const outcomes = new Map<string, 0 | 1 | undefined>()
    for (const target of new Set(forecasts.map((f) => f.target))) outcomes.set(target, await this.outcome(target))
    const scored = forecasts.flatMap((forecast): Scored[] => {
      const outcome = outcomes.get(forecast.target)
      if (outcome === undefined) return []
      return [
        {
          forecast,
          outcome,
          brier: (forecast.probability - outcome) ** 2,
          marketBrier: forecast.marketPrice === undefined ? undefined : (forecast.marketPrice - outcome) ** 2,
        },
      ]
    })
    const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined)
    const withMarket = scored.filter((s) => s.marketBrier !== undefined)
    const markets = await this.marketScores()
    const priced = markets.filter((m) => m.marketBrier !== undefined)
    const own = markets.flatMap((m) => (m.own === undefined || m.marketBrier === undefined ? [] : [{ own: m.own, outcome: m.outcome, marketBrier: m.marketBrier }]))
    return {
      scored,
      pending: forecasts.length - scored.length,
      brier: mean(scored.map((s) => s.brier)),
      marketBrier: mean(withMarket.map((s) => s.marketBrier!)),
      skill: mean(withMarket.map((s) => s.marketBrier! - s.brier)),
      markets,
      beatMarket: { better: priced.filter((m) => m.brier < m.marketBrier!).length, of: priced.length },
      bands: [0.5, 0.6, 0.7, 0.8, 0.9].map((from) => {
        const inBand = markets.filter((m) => {
          const said = Math.max(m.probability, 1 - m.probability)
          return said >= from && (said < from + 0.1 || (from === 0.9 && said <= 1))
        })
        return {
          from,
          to: Math.round((from + 0.1) * 10) / 10,
          count: inBand.length,
          happened: inBand.filter((m) => (m.probability >= 0.5 ? m.outcome === 1 : m.outcome === 0)).length,
        }
      }),
      overrides: await this.overrides(),
      own: {
        of: own.length,
        better: own.filter((m) => (m.own - m.outcome) ** 2 < m.marketBrier).length,
        brier: mean(own.map((m) => (m.own - m.outcome) ** 2)),
        marketBrier: mean(own.map((m) => m.marketBrier)),
      },
      open: this.targets().length - markets.length,
      enough: markets.length >= ENOUGH,
    }
  }

  private targets() {
    return [...new Set([...this.forecasts().map((f) => f.target), ...this.deskForecasts().map((f) => f.target)])]
  }

  /**
   * Stores the outcome of every forecast market that has resolved since the last look, and says how many did. Run as
   * time passes, so outcomes are kept even if nobody opens the record before the venue drops the market.
   */
  async settle() {
    const waiting = this.targets().filter((target) => !target.startsWith("user:") && !this.world.storedResolution(target))
    const found = []
    // One at a time: there is no hurry, and the venue limits how fast it is read.
    for (const target of waiting) found.push(await this.world.resolution(target).catch(() => null))
    return found.filter(Boolean).length
  }

  private resolvedAt(target: string) {
    return target.startsWith("user:") ? undefined : this.world.storedResolution(target)?.resolvedAt
  }

  /** Every resolved market with a forecast, scored on the forecast that stood last. */
  private async marketScores(): Promise<MarketScore[]> {
    const scores = await Promise.all(
      this.targets().map(async (target): Promise<MarketScore[]> => {
        const outcome = await this.outcome(target)
        // What stood when the event resolved, as it was recorded: a later number, or the price it lapsed to, doesn't count.
        const forecast = outcome === undefined ? undefined : this.forecastOf(target, this.resolvedAt(target) ?? this.now())
        if (outcome === undefined || !forecast) return []
        return [
          {
            target,
            by: forecast.by,
            probability: forecast.probability,
            marketPrice: forecast.marketPrice,
            outcome,
            brier: (forecast.probability - outcome) ** 2,
            marketBrier: forecast.marketPrice === undefined ? undefined : (forecast.marketPrice - outcome) ** 2,
            own: forecast.own,
          },
        ]
      }),
    )
    return scores.flat()
  }

  /** Resolved markets where the trader's last number replaced a desk number, and whose scored better. */
  private async overrides() {
    const pairs = await Promise.all(
      [...new Set(this.forecasts().map((f) => f.target))].map(async (target) => {
        const trader = this.forecasts(target).at(-1)!
        const desk = this.deskForecasts(target).filter((f) => f.createdAt.getTime() <= trader.createdAt.getTime()).at(-1)
        const outcome = desk ? await this.outcome(target) : undefined
        return desk && outcome !== undefined ? [{ trader: (trader.probability - outcome) ** 2, desk: (desk.probability - outcome) ** 2 }] : []
      }),
    )
    const resolved = pairs.flat()
    return { resolved: resolved.length, betterThanDesk: resolved.filter((p) => p.trader < p.desk).length }
  }

  private async outcome(target: string): Promise<0 | 1 | undefined> {
    if (target.startsWith("user:")) {
      const event = this.userEvent(target)
      return event?.outcome ? (event.outcome === "yes" ? 1 : 0) : undefined
    }
    const resolution = await this.world.resolution(target).catch(() => null)
    // A void or split payout says nothing about who was right.
    return resolution?.payout === 1 ? 1 : resolution?.payout === 0 ? 0 : undefined
  }

  // ----- files -----

  fileOf(id: string) {
    return path.join(this.dir, `${id}.md`)
  }

  /** Writes the thesis file from the database. */
  private write(id: string) {
    const thesis = this.load(this.db.query<ThesisRow, [string]>("select * from thesis where id = ?").get(id)!)
    mkdirSync(this.dir, { recursive: true })
    const front = {
      id: thesis.id,
      title: thesis.title,
      status: thesis.status,
      statement: thesis.statement,
      horizon: thesis.horizon ?? "",
      kill: thesis.kill ?? "",
      markets: thesis.markets.map((m) => this.label(m)),
      claims: thesis.claims.map((c) => ({
        id: c.id,
        text: c.text,
        ...(c.target ? { market: this.label(c.target) } : {}),
        ...(c.parentId ? { parent: c.parentId } : {}),
      })),
    }
    const body = `---\n${Bun.YAML.stringify(front, null, 2).trimEnd()}\n---\n\n${thesis.notes.trim() || "Notes go here."}\n`
    writeFileSync(thesis.file, body)
    this.db.query("update thesis set file_mtime = ? where id = ?").run(Math.round(statSync(thesis.file).mtimeMs), id)
    return this.load(this.db.query<ThesisRow, [string]>("select * from thesis where id = ?").get(id)!)
  }

  /** Reads back thesis files edited (or created) since the database last saw them. */
  private syncFiles() {
    const names = (() => {
      try {
        return readdirSync(this.dir).filter((n) => n.endsWith(".md"))
      } catch {
        return []
      }
    })()
    for (const name of names) {
      const file = path.join(this.dir, name)
      const modified = Math.round(statSync(file).mtimeMs)
      const row = this.db.query<ThesisRow, [string]>("select * from thesis where id = ?").get(name.slice(0, -3))
      if (row && row.file_mtime === modified) continue
      const parsed = parseThesisFile(readFileSync(file, "utf8"))
      if (!parsed) continue
      this.importFile(name.slice(0, -3), parsed, modified)
    }
  }

  private importFile(id: string, parsed: ParsedThesis, modified: number) {
    const at = this.now().getTime()
    const exists = this.db.query("select 1 from thesis where id = ?").get(id)
    if (exists)
      this.db
        .query("update thesis set title = ?, statement = ?, horizon = ?, kill = ?, status = ?, notes = ?, updated_at = ?, file_mtime = ? where id = ?")
        .run(parsed.title, parsed.statement, parsed.horizon ?? null, parsed.kill ?? null, parsed.status, parsed.notes, at, modified, id)
    else
      this.db
        .query("insert into thesis (id, title, statement, horizon, kill, status, notes, created_at, updated_at, file_mtime) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(id, parsed.title, parsed.statement, parsed.horizon ?? null, parsed.kill ?? null, parsed.status, parsed.notes, at, at, modified)
    this.db.query("delete from thesis_market where thesis_id = ?").run(id)
    for (const market of parsed.markets) {
      const target = this.target(market)
      if (target) this.linkMarket(id, target)
    }
    this.db.query("delete from claim where thesis_id = ?").run(id)
    parsed.claims.forEach((claim, index) => {
      const target = claim.market ? this.target(claim.market) : undefined
      this.db
        .query("insert into claim (id, thesis_id, parent_id, text, target, position, created_at) values (?, ?, ?, ?, ?, ?, ?)")
        .run(claim.id ?? `${id}/c${index + 1}`, id, claim.parent ?? null, claim.text, target ?? null, index + 1, at)
    })
  }

  private load(row: ThesisRow): Thesis {
    const markets = this.db
      .query<{ target: string }, [string]>("select target from thesis_market where thesis_id = ? order by rowid")
      .all(row.id)
      .map((r) => r.target)
    const claims = this.db
      .query<ClaimRow, [string]>("select * from claim where thesis_id = ? order by position")
      .all(row.id)
      .map(toClaim)
    return {
      id: row.id,
      title: row.title,
      statement: row.statement,
      horizon: row.horizon ?? undefined,
      kill: row.kill ?? undefined,
      status: row.status as ThesisStatus,
      notes: row.notes,
      markets,
      claims,
      closedReason: row.closed_reason ?? undefined,
      outcome: (row.outcome ?? undefined) as Thesis["outcome"],
      killTriggeredAt: row.kill_triggered_at === null ? undefined : new Date(row.kill_triggered_at),
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
      file: this.fileOf(row.id),
    }
  }

  /** A target as written in files: its ticker if it has one, else its id. */
  private label(target: string) {
    if (target.startsWith("user:")) return this.userEvent(target)?.ticker ?? target
    const row = this.db
      .query<{ base: string; outcome: string | null }, [string]>(
        "select t.base, i.outcome from instrument i join ticker t on t.event_id = i.event_id where i.id = ?",
      )
      .get(target)
    if (!row) return target
    return this.world.resolve(row.base) === target ? row.base : `${row.base}.${outcomeSuffix(row.outcome)}`
  }

  private require(idOrTitle: string) {
    const thesis = this.thesis(idOrTitle)
    if (!thesis) throw new Error(`no thesis ${idOrTitle}`)
    return thesis
  }

  private touch(id: string) {
    this.db.query("update thesis set updated_at = ? where id = ?").run(this.now().getTime(), id)
  }

  private unique(table: "thesis" | "user_event" | "thesis_draft", column: "id" | "slug", base: string) {
    const taken = (candidate: string) => Boolean(this.db.query(`select 1 from ${table} where ${column} = ?`).get(candidate))
    if (!taken(base)) return base
    for (let n = 2; ; n++) if (!taken(`${base}-${n}`)) return `${base}-${n}`
  }
}

interface ParsedThesis {
  title: string
  statement: string
  horizon?: string
  kill?: string
  status: ThesisStatus
  notes: string
  markets: string[]
  claims: { id?: string; text: string; market?: string; parent?: string }[]
}

/** Parses a thesis file. Returns undefined when the front matter is missing or has no title. */
export function parseThesisFile(text: string): ParsedThesis | undefined {
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text)
  if (!match) return undefined
  const front = (Bun.YAML.parse(match[1]!) ?? {}) as {
    title?: string
    statement?: string
    horizon?: string
    kill?: string
    status?: string
    markets?: string[]
    claims?: { id?: string; text?: string; market?: string; parent?: string }[]
  }
  if (!front.title) return undefined
  const notes = match[2]!.trim()
  return {
    title: String(front.title),
    statement: String(front.statement ?? ""),
    horizon: front.horizon ? String(front.horizon) : undefined,
    kill: front.kill ? String(front.kill) : undefined,
    status: front.status === "draft" || front.status === "closed" ? front.status : "active",
    notes: notes === "Notes go here." ? "" : notes,
    markets: (front.markets ?? []).map(String),
    claims: (front.claims ?? [])
      .filter((c) => c && c.text)
      .map((c) => ({
        id: c.id ? String(c.id) : undefined,
        text: String(c.text),
        market: c.market ? String(c.market) : undefined,
        parent: c.parent ? String(c.parent) : undefined,
      })),
  }
}

export function slugify(text: string) {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48)
      .replace(/-+$/g, "") || "thesis"
  )
}

function outcomeSuffix(outcome: string | null) {
  if (/^yes$/i.test(outcome ?? "")) return "Y"
  if (/^no$/i.test(outcome ?? "")) return "N"
  return (outcome ?? "O").toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").trim().split(/\s+/)[0]!.slice(0, 4)
}

interface UserEventRow {
  id: string
  slug: string
  title: string
  rule: string
  resolve_by: number | null
  outcome: string | null
  resolved_at: number | null
}
interface ForecastRow {
  id: number
  target: string
  probability: number
  market_price: number | null
  market_as_of: number | null
  market_source: string | null
  thesis_id: string | null
  note: string | null
  created_at: number
}
interface ThesisRow {
  id: string
  title: string
  statement: string
  horizon: string | null
  kill: string | null
  status: string
  notes: string
  created_at: number
  updated_at: number
  file_mtime: number | null
  closed_reason: string | null
  outcome: string | null
  kill_triggered_at: number | null
}
/**
 * Parts market to one part the desk's own view. Two papers disagree: Bridgewater's AIA Forecaster (2025)
 * found about 2:1 on liquid prediction markets, Halawi et al. (2024) 4:1. The trader sees 2:1; 4:1 is
 * recorded beside it (`blend_alt`) so the two can be scored against each other once markets resolve.
 */
export const MARKET_WEIGHT = 2
export const ALT_MARKET_WEIGHT = 4
/** The widest bid-ask spread at which the market's mid counts as a price to blend with. */
export const BLENDABLE_SPREAD = 0.1
/** Near certainty the market is usually right and the desk defers to it entirely. */
const DEFER_BEYOND = 0.05

/** The desk's own view blended with the market price at a fixed weight; at the extremes, the market. */
export function blend(own: number, market: number, weight = MARKET_WEIGHT) {
  if (market <= DEFER_BEYOND || market >= 1 - DEFER_BEYOND) return market
  return (weight * market + own) / (weight + 1)
}

/** How long the desk's own view stands unblended on evidence the market had not reacted to. */
const UNPRICED_FOR_MS = 24 * 60 * 60 * 1000
/** Once the market has moved this share of the way to the desk's view, it has reacted. */
const REACTED = 0.3

/**
 * The desk's forecast as it stands now. An unpriced forecast is the desk's own view until a day has passed
 * or the market has moved 30% of the way to it; then it is the blend again.
 */
export function current(forecast: DeskForecast, market: number | undefined, now: Date) {
  if (forecast.unpriced === undefined || forecast.own === undefined || market === undefined) return forecast.probability
  const expected = forecast.own - (forecast.unpricedFrom ?? market)
  const reacted = expected !== 0 && (market - (forecast.unpricedFrom ?? market)) / expected >= REACTED
  const lapsed = now.getTime() - forecast.createdAt.getTime() > UNPRICED_FOR_MS
  return reacted || lapsed ? blend(forecast.own, market) : forecast.probability
}

interface DeskForecastRow {
  id: number
  target: string
  probability: number
  own: number | null
  unpriced: number | null
  unpriced_from: number | null
  blend_alt: number | null
  belief: string | null
  because: string | null
  method: string | null
  rationale: string
  market_price: number | null
  market_as_of: number | null
  session_id: string | null
  created_at: number
}
interface DraftRow {
  id: string
  session_id: string
  title: string
  statement: string
  kill: string | null
  horizon: string | null
  markets: string
  body: string
  status: string
  thesis_id: string | null
  created_at: number
}
interface ClaimRow {
  id: string
  thesis_id: string
  parent_id: string | null
  text: string
  target: string | null
  position: number
}
interface EvidenceRow {
  id: number
  thesis_id: string | null
  claim_id: string | null
  target: string | null
  direction: string
  strength: string
  summary: string
  quote: string | null
  source_url: string | null
  source_kind: string
  source_rank: string | null
  link_id: number | null
  session_id: string | null
  branch_id: number | null
  lr: number | null
  p_true: number | null
  kind: string | null
  resolutive: number | null
  seen_at: number
  added_by: string
  created_at: number
}

function toUserEvent(row: UserEventRow): UserEvent {
  return {
    id: row.id,
    slug: row.slug,
    ticker: `U:${row.slug.toUpperCase()}`,
    title: row.title,
    rule: row.rule,
    resolveBy: row.resolve_by === null ? undefined : new Date(row.resolve_by),
    outcome: (row.outcome ?? undefined) as UserEvent["outcome"],
    resolvedAt: row.resolved_at === null ? undefined : new Date(row.resolved_at),
  }
}
function toForecast(row: ForecastRow): Forecast {
  return {
    id: row.id,
    target: row.target,
    probability: row.probability,
    marketPrice: row.market_price ?? undefined,
    marketAsOf: row.market_as_of === null ? undefined : new Date(row.market_as_of),
    marketSource: row.market_source ?? undefined,
    thesisId: row.thesis_id ?? undefined,
    note: row.note ?? undefined,
    createdAt: new Date(row.created_at),
  }
}
function toDeskForecast(row: DeskForecastRow): DeskForecast {
  return {
    id: row.id,
    target: row.target,
    probability: row.probability,
    own: row.own ?? undefined,
    unpriced: row.unpriced ?? undefined,
    unpricedFrom: row.unpriced_from ?? undefined,
    blendAlt: row.blend_alt ?? undefined,
    belief: row.belief === "yes" || row.belief === "no" ? row.belief : undefined,
    rationale: row.rationale,
    because: row.because ?? undefined,
    method: row.method ?? undefined,
    marketPrice: row.market_price ?? undefined,
    marketAsOf: row.market_as_of === null ? undefined : new Date(row.market_as_of),
    sessionID: row.session_id ?? undefined,
    createdAt: new Date(row.created_at),
  }
}
function toDraft(row: DraftRow): ThesisDraft {
  return {
    id: row.id,
    sessionID: row.session_id,
    title: row.title,
    statement: row.statement,
    kill: row.kill ?? undefined,
    horizon: row.horizon ?? undefined,
    markets: JSON.parse(row.markets) as string[],
    body: row.body,
    status: row.status as DraftStatus,
    thesisId: row.thesis_id ?? undefined,
    createdAt: new Date(row.created_at),
  }
}
function toClaim(row: ClaimRow): Claim {
  return {
    id: row.id,
    thesisId: row.thesis_id,
    parentId: row.parent_id ?? undefined,
    text: row.text,
    target: row.target ?? undefined,
    position: row.position,
  }
}
function toEvidence(row: EvidenceRow): Evidence {
  return {
    id: row.id,
    thesisId: row.thesis_id ?? undefined,
    claimId: row.claim_id ?? undefined,
    target: row.target ?? undefined,
    direction: row.direction as Direction,
    strength: row.strength as Strength,
    summary: row.summary,
    quote: row.quote ?? undefined,
    sourceUrl: row.source_url ?? undefined,
    sourceKind: row.source_kind as Evidence["sourceKind"],
    sourceRank: row.source_rank === "primary" || row.source_rank === "press" || row.source_rank === "weak" ? row.source_rank : undefined,
    lr: row.lr ?? undefined,
    pTrue: row.p_true ?? undefined,
    kind: row.kind === "not_found" ? "not_found" : "evidence",
    resolutive: row.resolutive === 1,
    linkId: row.link_id ?? undefined,
    sessionID: row.session_id ?? undefined,
    branchId: row.branch_id ?? undefined,
    seenAt: new Date(row.seen_at),
    addedBy: row.added_by,
    createdAt: new Date(row.created_at),
  }
}

/** A web source has to be the page that says it, so the trader can check it. */
function requireArticle(url?: string) {
  if (!url) throw new Error("a web source needs its url")
  const parsed = URL.parse(url)
  if (!parsed || !/^https?:$/.test(parsed.protocol)) throw new Error(`not a web address: ${url}`)
  if (parsed.pathname.replace(/\/+$/, "") === "") throw new Error(`${url} is a home page; give the address of the article itself`)
  if (/(^|\.)(google|bing|duckduckgo|yahoo)\.[a-z.]+$/.test(parsed.hostname) && /search|rss|\/url$/.test(parsed.pathname + parsed.search))
    throw new Error(`${url} is a search page; give the address of the article itself`)
}
