import type { Database } from "bun:sqlite"
import { ageDecay, type BeliefItem, beliefs, combine, type Contribution, logit, softLogLR, ttrDecay } from "./bayes"
import { current, slugify } from "./views"
import type { World } from "./world"

/**
 * What the agents keep so the trader never has to: notes on markets, the causal map, and each
 * chat's exploration of possibilities. None of it is written on every answer. Notes grow when
 * something worth remembering turns up; the map changes when a cause-and-effect link is found or
 * stops holding; an exploration exists only in chats that explore "what could happen".
 *
 * Map links start as proposals. They become the trader's when the trader saves a thesis that
 * rests on them, which is the one moment the trader is asked.
 */

export type Effect = "raises" | "lowers"
export type LinkStatus = "proposed" | "accepted" | "retired"
export type BranchState = "open" | "exploring" | "explored" | "ruled_out"
/** A question the trader asked, a way of looking into it, or something that could happen. */
export type BranchKind = "question" | "way" | "possibility"
export type Stance = "against" | "for"
export type StepKind = "search" | "fetch" | "evidence" | "summary"

export interface MapNode {
  /** A market's event id, or `driver:<slug>` for something that is not a market. */
  id: string
  kind: "market" | "driver"
  title: string
}

export interface MapLink {
  id: number
  from: MapNode
  to: MapNode
  effect: Effect
  strength: "weak" | "medium" | "strong"
  why: string
  status: LinkStatus
  reason?: string
  createdBy: string
  updatedAt: Date
  evidence: number
}

export interface Branch {
  id: number
  sessionID: string
  parentId?: number
  kind: BranchKind
  title: string
  /** The finding, source or route this one came out of. */
  origin?: string
  target?: string
  state: BranchState
  reason?: string
  /** The market moved 5 points or more since the branch was last looked at. */
  stale: boolean
  priceAt?: number
  /** The agent exploring or that explored it, and the chat it did that in. */
  agent?: string
  subagentSessionID?: string
  /** Opened against (or for) the view the chat leans to. */
  stance?: Stance
  /** The desk's forecast for a market if this possibility comes true. */
  ifTarget?: string
  ifProbability?: number
  /** How likely the possibility is to happen, as the agent that opened or explored it put it. */
  chance?: number
  updatedAt: Date
}

/** The angles every question is looked at from. One with no entry has not been looked at, which is never "nothing there". */
export const ANGLES = {
  rules: "what exactly decides it, and the source it resolves on",
  state: "the current numbers, at the source that publishes them",
  actors: "who decides or moves it, what they want and what binds them, and how the others answer",
  mechanism: "what causes it and how that passes through",
  precedent: "earlier cases, the base rate and how this one differs",
  calendar: "what is scheduled before it is settled",
  flows: "supply, demand, money and positioning",
  pricing: "what markets and options already imply",
  knock_on: "what it moves next, and what that makes the players do in turn",
  counter: "the best case against the view",
  reliability: "which sources or data could be wrong, late or planted",
} as const
export type Angle = keyof typeof ANGLES
export type CoverOutcome = "found" | "nothing_found" | "not_applicable" | "follow_up"

export interface Cover {
  angle: Angle
  outcome: CoverOutcome
  note: string
  agent: string
  branchId?: number
}

export interface BranchStep {
  kind: StepKind
  text: string
  at: Date
}

/** A market a chat touched, with its Yes price when the chat first did. */
export interface ChatMarket {
  sessionID: string
  eventId: string
  via: "trader" | "desk"
  priceAt?: number
  firstSeen: Date
  lastSeen: Date
}

export interface Case {
  case: string
  resolves: "yes" | "no"
}

/** Cases worked out from a market's rules, and the clause that decides it, quoted from the rules. */
export interface ResolvingCases {
  eventId: string
  fingerprint: string
  cases: Case[]
  clause?: string
  createdAt: Date
}

export interface Note {
  target: string
  body: string
  updatedAt: Date
}

export interface Activity {
  fn: string
  input?: string
  notice: string
  at: Date
}

const STALE_MOVE = 0.05
const DAY = 86_400_000

/** Likelihood ratios for evidence recorded before ratios were asked for. "context" moves nothing. */
const STRENGTH_LR: Record<string, number | undefined> = { strong: 3, medium: 2, weak: 1.3 }
/** How sure we are a report is accurate, when the agent did not say. */
const DEFAULT_P_TRUE = 0.8
/** Edge weights when an agent gave only a strength. */
const WEIGHTS = { weak: 0.15, medium: 0.35, strong: 0.6 }
const defaultWeight = (effect: Effect, strength: MapLink["strength"]) => (effect === "lowers" ? -1 : 1) * WEIGHTS[strength]

/** What the map makes of one node. Probabilities, not log-odds. */
export interface NodeBelief {
  id: string
  kind: "market" | "driver"
  title: string
  /** The market's Yes price now; undefined for a driver. */
  market?: number
  /** The market's price, or the driver's base rate. */
  prior: number
  q: number
  /** The desk's latest recorded forecast for Yes: its belief blended with the market where the book allows. */
  desk?: number
  /** The desk's own forecast for Yes, before blending. */
  own?: number
  /** The way the desk is convinced the market resolves, when it is. */
  belief?: "yes" | "no"
  /** In log-odds, strongest first; `via` names the nodes a propagated item passed through. */
  contributions: Contribution[]
}

export class Research {
  constructor(
    private readonly world: World,
    private readonly db: Database,
    private readonly now: () => Date,
  ) {}

  // ----- notes -----

  /**
   * Adds a dated line to the note on a market (by ticker), a group or a driver. A line already
   * in the note is not added twice.
   */
  addNote(subject: string, text: string) {
    const target = this.subject(subject)
    const line = `- ${this.now().toISOString().slice(0, 10)}: ${text.trim()}`
    const existing = this.note(target)
    if (existing?.body.split("\n").some((l) => l.slice(14).trim() === text.trim())) return existing
    const body = existing ? `${existing.body}\n${line}` : line
    this.db
      .query("insert or replace into note (target, body, updated_at) values (?, ?, ?)")
      .run(target, body, this.now().getTime())
    return this.note(target)!
  }

  note(subject: string): Note | undefined {
    const target = this.subject(subject)
    const row = this.db.query<{ target: string; body: string; updated_at: number }, [string]>("select * from note where target = ?").get(target)
    return row ? { target: row.target, body: row.body, updatedAt: new Date(row.updated_at) } : undefined
  }

  // ----- causal map -----

  /** A map node for a ticker (its market) or a free-text driver ("US strikes on Iran"). */
  node(text: string): MapNode {
    const market = this.marketOf(text)
    const id = market?.eventId ?? (text.startsWith("driver:") ? text : `driver:${slugify(text)}`)
    const existing = this.db.query<NodeRow, [string]>("select * from map_node where id = ?").get(id)
    if (existing) return toNode(existing)
    const node: MapNode = market
      ? { id, kind: "market", title: market.title }
      : { id, kind: "driver", title: text.startsWith("driver:") ? text.slice(7) : text.trim() }
    this.db.query("insert into map_node (id, kind, title, created_at) values (?, ?, ?, ?)").run(node.id, node.kind, node.title, this.now().getTime())
    return node
  }

  /**
   * Records that `from` moves `to`. Linking the same pair again updates the link and brings a
   * retired one back as a proposal, so the map holds one link per pair.
   */
  link(input: { from: string; to: string; effect: Effect; strength: MapLink["strength"]; weight?: number; why: string; by: string }) {
    if (input.weight !== undefined && !(Math.abs(input.weight) <= 1 && input.weight !== 0)) throw new Error("weight is between -1 and 1, not 0")
    if (input.weight !== undefined && Math.sign(input.weight) !== (input.effect === "lowers" ? -1 : 1))
      throw new Error(`a link that ${input.effect} needs a ${input.effect === "lowers" ? "negative" : "positive"} weight`)
    const from = this.node(input.from)
    const to = this.node(input.to)
    if (from.id === to.id) throw new Error("a link needs two different things")
    const at = this.now().getTime()
    const existing = this.db.query<LinkRow, [string, string]>("select * from map_link where from_node = ? and to_node = ?").get(from.id, to.id)
    if (existing) {
      this.db
        .query(
          `update map_link set effect = ?, strength = ?, weight = ?, why = ?, reason = null, updated_at = ?,
             status = case when status = 'retired' then 'proposed' else status end where id = ?`,
        )
        .run(input.effect, input.strength, input.weight ?? null, input.why, at, existing.id)
      return { link: this.linkById(existing.id)!, created: false }
    }
    const result = this.db
      .query(
        `insert into map_link (from_node, to_node, effect, strength, weight, why, status, created_by, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, 'proposed', ?, ?, ?)`,
      )
      .run(from.id, to.id, input.effect, input.strength, input.weight ?? null, input.why, input.by, at, at)
    return { link: this.linkById(Number(result.lastInsertRowid))!, created: true }
  }

  retire(id: number, reason: string) {
    if (!this.linkById(id)) throw new Error(`no map link ${id}`)
    this.db.query("update map_link set status = 'retired', reason = ?, updated_at = ? where id = ?").run(reason, this.now().getTime(), id)
    return this.linkById(id)!
  }

  accept(ids: number[]) {
    const update = this.db.query("update map_link set status = 'accepted', updated_at = ? where id = ? and status = 'proposed'")
    this.db.transaction(() => ids.forEach((id) => update.run(this.now().getTime(), id)))()
  }

  linkById(id: number): MapLink | undefined {
    const row = this.db.query<LinkRow, [number]>("select * from map_link where id = ?").get(id)
    return row ? this.toLink(row) : undefined
  }

  /** What moves a node and what it moves, live links only. */
  around(text: string) {
    const node = this.existingNode(text)
    if (!node) return undefined
    const rows = this.db
      .query<LinkRow, [string, string]>(
        "select * from map_link where (from_node = ? or to_node = ?) and status != 'retired' order by status, updated_at desc",
      )
      .all(node.id, node.id)
      .map((row) => this.toLink(row))
    return { node, causes: rows.filter((l) => l.to.id === node.id), effects: rows.filter((l) => l.from.id === node.id) }
  }

  links(status?: LinkStatus) {
    const rows = status
      ? this.db.query<LinkRow, [string]>("select * from map_link where status = ? order by updated_at desc").all(status)
      : this.db.query<LinkRow, []>("select * from map_link where status != 'retired' order by updated_at desc").all()
    return rows.map((row) => this.toLink(row))
  }

  // ----- beliefs -----

  /**
   * The map as a Bayesian network (bayes.ts): for every node on the map, and every market with
   * evidence or a desk forecast, the probability that follows from its prior (the market's price or
   * a driver's base rate), the evidence on it, the desk's judgement, and what flows in along links.
   */
  beliefs(): Map<string, NodeBelief> {
    const now = this.now().getTime()
    const instruments = new Map(
      this.db
        .query<{ id: string; event_id: string | null; outcome: string | null; terms: string }, []>(
          "select id, event_id, outcome, terms from instrument where event_id is not null and outcome in ('Yes', 'No')",
        )
        .all()
        .map((row) => [row.id, row]),
    )
    const yesOf = new Map([...instruments.values()].filter((i) => i.outcome === "Yes").map((i) => [i.event_id!, i]))
    // An item on a market's No side counts against Yes.
    const place = (target: string): { node: string; sign: 1 | -1 } | undefined => {
      if (target.startsWith("driver:")) return { node: target, sign: 1 }
      const instrument = instruments.get(target)
      return instrument ? { node: instrument.event_id!, sign: instrument.outcome === "No" ? -1 : 1 } : undefined
    }

    const evidence = this.db
      .query<BeliefEvidenceRow, []>(
        "select id, target, direction, strength, summary, source_url, seen_at, lr, p_true, kind, resolutive from evidence where target is not null",
      )
      .all()
      .flatMap((row) => {
        const at = place(row.target)
        const lr = row.lr ?? STRENGTH_LR[row.strength]
        const direction = row.direction === "for" ? 1 : row.direction === "against" ? -1 : 0
        // A search that found nothing moves nothing unless it was marked diagnostic with a likelihood ratio.
        if (!at || !direction || !lr || (row.kind === "not_found" && row.lr === null)) return []
        return [{ row, at, logLr: at.sign * direction * Math.log(lr) }]
      })
    const forecasts = this.world.views.deskForecasts().flatMap((forecast) => {
      const at = place(forecast.target)
      if (!at) return []
      const probability = current(forecast, this.price(forecast.target), this.now())
      const own = forecast.own ?? forecast.probability
      // A belief on the No ticker is the opposite belief about Yes.
      const belief = forecast.belief && (at.sign === 1 ? forecast.belief : forecast.belief === "yes" ? "no" : "yes")
      return [{ node: at.node, probability: at.sign === 1 ? probability : 1 - probability, own: at.sign === 1 ? own : 1 - own, belief }]
    })
    const desk = new Map(forecasts.map((f) => [f.node, f.probability]))
    const ownOf = new Map(forecasts.map((f) => [f.node, f.own]))
    const directionOf = new Map(forecasts.map((f) => [f.node, f.belief]))

    const mapNodes = this.db.query<NodeRow & { prior: number | null }, []>("select * from map_node").all()
    const ids = new Set([...mapNodes.map((n) => n.id), ...evidence.map((e) => e.at.node), ...desk.keys()])
    const driverPrior = new Map(mapNodes.map((n) => [n.id, n.prior ?? undefined]))
    const titles = new Map(mapNodes.map((n) => [n.id, n.title]))
    const nodes = [...ids].flatMap((id): { id: string; kind: "market" | "driver"; market?: number; prior: number; question?: string }[] => {
      if (id.startsWith("driver:")) return [{ id, kind: "driver", prior: driverPrior.get(id) ?? 0.5 }]
      const yes = yesOf.get(id)
      if (!yes) return []
      const market = this.price(yes.id)
      return [{ id, kind: "market", market, prior: market ?? 0.5, question: (JSON.parse(yes.terms) as { question?: string }).question }]
    })
    const daysLeft = (id: string) => {
      const end = (JSON.parse(yesOf.get(id)?.terms ?? "{}") as { endDate?: string }).endDate
      return end ? (Date.parse(end) - now) / DAY : undefined
    }

    const items = evidence.map(({ row, at, logLr }): BeliefItem => ({
      key: row.source_url ?? `evidence:${row.id}`,
      node: at.node,
      value: softLogLR(row.p_true ?? DEFAULT_P_TRUE, logLr) * ageDecay((now - row.seen_at) / DAY) * ttrDecay(row.resolutive === 1, daysLeft(at.node)),
      label: row.summary,
    }))
    // The desk's judgement beyond the evidence on a node is information too, and flows downstream.
    const local = Map.groupBy(items, (item) => item.node)
    const judgements = nodes.flatMap((node): BeliefItem[] => {
      const probability = desk.get(node.id)
      if (probability === undefined) return []
      const evidenceSum = combine((local.get(node.id) ?? []).map((item) => item.value))
      return [
        {
          key: `desk:${node.id}`,
          node: node.id,
          value: logit(probability) - logit(node.prior) - evidenceSum,
          label: `Desk forecast ${(probability * 100).toFixed(0)}%`,
          judgement: true,
        },
      ]
    })
    const edges = this.db
      .query<LinkRow & { weight: number | null }, []>("select * from map_link where status != 'retired'")
      .all()
      .map((row) => ({ from: row.from_node, to: row.to_node, weight: row.weight ?? defaultWeight(row.effect as Effect, row.strength as MapLink["strength"]) }))

    const computed = beliefs(
      nodes.map((node) => ({ id: node.id, prior: logit(node.prior) })),
      edges,
      [...items, ...judgements],
    )
    return new Map(
      nodes.map((node) => {
        const belief = computed.get(node.id)!
        const title = titles.get(node.id) ?? node.question ?? node.id
        return [
          node.id,
          {
            id: node.id,
            kind: node.kind,
            title,
            market: node.market,
            prior: node.prior,
            q: belief.q,
            desk: desk.get(node.id),
            own: ownOf.get(node.id),
            belief: directionOf.get(node.id),
            contributions: belief.contributions.map((c) => ({ ...c, via: c.via.map((id) => titles.get(id) ?? id) })),
          },
        ]
      }),
    )
  }

  /**
   * How much new information bears on a market since a time: evidence filed on either side of it, on
   * anything linked directly into it, or on those links. Searches that found nothing do not count.
   */
  evidenceSince(instrumentId: string, since: number) {
    const event = this.db.query<{ event_id: string | null }, [string]>("select event_id from instrument where id = ?").get(instrumentId)?.event_id
    if (!event) return 0
    return (
      this.db
        .query<{ n: number }, { event: string; since: number }>(
          `select count(*) as n from evidence e
           where e.created_at > $since and coalesce(e.kind, 'evidence') != 'not_found' and (
             e.target in (select id from instrument where event_id = $event)
             or e.target in (select from_node from map_link where to_node = $event and status != 'retired')
             or e.target in (select i.id from instrument i join map_link l on l.from_node = i.event_id where l.to_node = $event and l.status != 'retired')
             or e.link_id in (select id from map_link where to_node = $event and status != 'retired'))`,
        )
        .get({ event, since })?.n ?? 0
    )
  }

  /** Stores the map's current beliefs, so analysis scripts read the same numbers the agents see. */
  saveBeliefs() {
    const at = this.now().getTime()
    const insert = this.db.query(
      "insert into belief (node, kind, title, market, prior, q, desk, contributions, computed_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    const all = [...this.beliefs().values()]
    this.db.transaction(() => {
      this.db.exec("delete from belief")
      all.forEach((b) => insert.run(b.id, b.kind, b.title, b.market ?? null, b.prior, b.q, b.desk ?? null, JSON.stringify(b.contributions.slice(0, 10)), at))
    })()
  }

  savePricedIn(input: { instrumentId: string; newsAt: Date; priceAtNews: number; share?: number; verdict: string }) {
    this.db
      .query("insert into priced_in (instrument_id, news_at, price_at_news, share, verdict, checked_at) values (?, ?, ?, ?, ?, ?)")
      .run(input.instrumentId, input.newsAt.getTime(), input.priceAtNews, input.share ?? null, input.verdict, this.now().getTime())
  }

  /** The latest priced-in check on either side of a market, with prices for its Yes side. */
  latestPricedIn(instrumentId: string) {
    const row = this.db
      .query<{ instrument_id: string; news_at: number; price_at_news: number; verdict: string; checked_at: number; outcome: string | null }, [string]>(
        `select p.*, i.outcome from priced_in p join instrument i on i.id = p.instrument_id
         where i.event_id = (select event_id from instrument where id = ?) order by p.checked_at desc limit 1`,
      )
      .get(instrumentId)
    if (!row) return undefined
    return {
      newsAt: new Date(row.news_at),
      yesAtNews: row.outcome === "No" ? 1 - row.price_at_news : row.price_at_news,
      verdict: row.verdict,
      checkedAt: new Date(row.checked_at),
    }
  }

  /** A driver's base rate: how likely it is before the news, with why. */
  setPrior(text: string, probability: number, why: string) {
    if (!(probability > 0 && probability < 1)) throw new Error("give a base rate between 0 and 1")
    const node = this.node(text)
    if (node.kind !== "driver") throw new Error("a market's prior is its price; set a base rate only for a driver")
    this.db.query("update map_node set prior = ?, prior_why = ? where id = ?").run(probability, why, node.id)
    return node
  }

  // ----- explorations -----

  /**
   * Opens a question, a way of looking into one or a possibility, under a parent or as a new root. A way already
   * on the list anywhere under the same question, in other words, is the same way and is returned as it stands, unless it is being gone
   * down `again`.
   */
  openBranch(
    sessionID: string,
    input: { title: string; parent?: number; ticker?: string; stance?: Stance; chance?: number; kind?: BranchKind; origin?: string; again?: boolean },
  ) {
    if (input.chance !== undefined && !(input.chance > 0 && input.chance < 1)) throw new Error("chance is between 0 and 1")
    if (input.parent !== undefined && !this.branchById(input.parent, sessionID)) throw new Error(`no branch ${input.parent} in this chat`)
    const same = this.tree(sessionID).find((b) => b.parentId === input.parent && b.title.toLowerCase() === input.title.trim().toLowerCase())
    if (same && !input.again) return same
    if (input.kind === "way" && !input.again) {
      const root = input.parent === undefined ? undefined : this.questionOf(input.parent)?.id
      const words = wordsOf(input.title)
      const alike = this.tree(sessionID).find(
        (b) => b.kind === "way" && b.stance === input.stance && this.questionOf(b.id)?.id === root && overlap(words, wordsOf(b.title)) >= SAME_WAY,
      )
      if (alike) return alike
    }
    const target = input.ticker ? this.world.resolve(input.ticker) : undefined
    if (input.ticker && !target) throw new Error(`unknown ticker ${input.ticker}`)
    const at = this.now().getTime()
    const result = this.db
      .query(
        `insert into branch (session_id, parent_id, title, target, state, price_at, stance, probability, created_at, updated_at, kind, origin)
         values (?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        sessionID,
        input.parent ?? null,
        input.title.trim(),
        target ?? null,
        target ? this.price(target) ?? null : null,
        input.stance ?? null,
        input.chance ?? null,
        at,
        at,
        input.kind ?? "possibility",
        input.origin?.trim() || null,
      )
    return this.branchById(Number(result.lastInsertRowid), sessionID)!
  }

  /** The question a route is under, following its parents up. */
  questionOf(branchId: number): Branch | undefined {
    const row = this.rowById(branchId)
    if (!row) return undefined
    if (row.kind === "question") return this.toBranch(row)
    return row.parent_id === null ? undefined : this.questionOf(row.parent_id)
  }

  /** The question this chat is working on: the latest not settled, or the latest of all, for a recheck after it was. */
  question(sessionID: string): Branch | undefined {
    const questions = this.tree(sessionID).filter((b) => b.kind === "question")
    return questions.findLast((b) => b.state === "open" || b.state === "exploring") ?? questions.at(-1)
  }

  /** The ways under a question that nobody has gone down, and how many agents have been sent on it. */
  progress(sessionID: string, questionId: number) {
    const ways = this.tree(sessionID).filter((b) => b.kind === "way" && this.questionOf(b.id)?.id === questionId)
    return { untouched: ways.filter((b) => b.state === "open"), sent: ways.filter((b) => b.subagentSessionID).length }
  }

  /** Records what was found from one angle of a question, nothing included. */
  cover(sessionID: string, input: Cover) {
    if (!input.note.trim()) throw new Error("say what was found, what was searched, or why it does not apply")
    const question = (input.branchId === undefined ? undefined : this.questionOf(input.branchId)) ?? this.question(sessionID)
    if (!question) throw new Error("this chat has no open question; open one with explore_open")
    this.db
      .query("insert into coverage (session_id, question_id, branch_id, angle, outcome, note, agent, at) values (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(sessionID, question.id, input.branchId ?? null, input.angle, input.outcome, input.note.trim(), input.agent, this.now().getTime())
    return question
  }

  /** What was found from each angle of a question, and the angles that are gaps: never looked at, or left to follow up. */
  coverage(questionId: number) {
    const entries = this.db
      .query<{ angle: string; outcome: string; note: string; agent: string; branch_id: number | null }, [number]>(
        "select angle, outcome, note, agent, branch_id from coverage where question_id = ? order by at, id",
      )
      .all(questionId)
      .map((row): Cover => ({ angle: row.angle as Angle, outcome: row.outcome as CoverOutcome, note: row.note, agent: row.agent, branchId: row.branch_id ?? undefined }))
    const gaps = (Object.keys(ANGLES) as Angle[]).flatMap((angle) => {
      const last = entries.findLast((e) => e.angle === angle)
      if (!last) return [{ angle, why: "not looked at" }]
      return last.outcome === "follow_up" ? [{ angle, why: last.note }] : []
    })
    return { entries, gaps }
  }

  /** Every search and page any agent of this chat has already run, by route. */
  tried(sessionID: string) {
    return this.tree(sessionID).flatMap((b) =>
      this.steps(b.id)
        .filter((s) => s.kind === "search" || s.kind === "fetch")
        .map((s) => ({ branch: b, step: s })),
    )
  }

  /** Marks a possibility explored or ruled out (with the reason), or reopens it. */
  settleBranch(sessionID: string, id: number, state: BranchState, reason?: string) {
    const branch = this.branchById(id, sessionID)
    if (!branch) throw new Error(`no branch ${id} in this chat`)
    if (state === "ruled_out" && !reason?.trim()) throw new Error("say why it is ruled out")
    this.db
      .query("update branch set state = ?, reason = ?, price_at = ?, updated_at = ? where id = ?")
      .run(state, reason ?? null, branch.target ? this.price(branch.target) ?? branch.priceAt ?? null : null, this.now().getTime(), id)
    return this.branchById(id, sessionID)!
  }

  /** Ties a possibility to the subagent exploring it; it shows as exploring until settled. */
  linkSubagent(branchId: number, childSessionID: string, agent: string) {
    if (!this.rowById(branchId)) throw new Error(`no branch ${branchId}`)
    this.db
      .query("update branch set subagent_session_id = ?, agent = ?, state = 'exploring', updated_at = ? where id = ?")
      .run(childSessionID, agent, this.now().getTime(), branchId)
    return this.toBranch(this.rowById(branchId)!)
  }

  /** The possibility a subagent's chat is exploring, if any. */
  branchForSession(childSessionID: string) {
    const row = this.db
      .query<BranchRow, [string]>("select * from branch where subagent_session_id = ? order by id desc limit 1")
      .get(childSessionID)
    return row ? this.toBranch(row) : undefined
  }

  addStep(branchId: number, kind: StepKind, text: string) {
    this.db.query("insert into branch_step (branch_id, kind, text, at) values (?, ?, ?, ?)").run(branchId, kind, text.trim(), this.now().getTime())
  }

  steps(branchId: number): BranchStep[] {
    return this.db
      .query<{ kind: string; text: string; at: number }, [number]>("select kind, text, at from branch_step where branch_id = ? order by at, id")
      .all(branchId)
      .map((row) => ({ kind: row.kind as StepKind, text: row.text, at: new Date(row.at) }))
  }

  /** Records the desk's forecast for a market if this possibility comes true. */
  setIf(branchId: number, ticker: string, probability: number, chance?: number) {
    if (!this.rowById(branchId)) throw new Error(`no branch ${branchId}`)
    if (!(probability > 0 && probability < 1)) throw new Error("probability must be between 0 and 1")
    if (chance !== undefined && !(chance > 0 && chance < 1)) throw new Error("chance is between 0 and 1")
    const target = this.world.resolve(ticker)
    if (!target) throw new Error(`unknown ticker ${ticker}`)
    this.db
      .query("update branch set if_target = ?, if_probability = ?, probability = coalesce(?, probability), updated_at = ? where id = ?")
      .run(target, probability, chance ?? null, this.now().getTime(), branchId)
    return this.toBranch(this.rowById(branchId)!)
  }

  tree(sessionID: string): Branch[] {
    return this.db
      .query<BranchRow, [string]>("select * from branch where session_id = ? order by id")
      .all(sessionID)
      .map((row) => this.toBranch(row))
  }

  /**
   * Earlier explorations in other chats that share words with `text`: the roots and how far each got,
   * so a new chat can say "you explored this before" instead of starting over.
   */
  related(text: string, sessionID: string) {
    const words = significant(text)
    if (words.size === 0) return []
    const roots = this.db
      .query<BranchRow, [string]>("select * from branch where parent_id is null and session_id != ? order by updated_at desc")
      .all(sessionID)
    return roots
      .filter((root) => [...significant(root.title)].filter((w) => words.has(w)).length >= Math.min(2, words.size))
      .slice(0, 3)
      .map((root) => {
        const branches = this.tree(root.session_id)
        return {
          sessionID: root.session_id,
          root: this.toBranch(root),
          explored: branches.filter((b) => b.state === "explored").length,
          ruledOut: branches.filter((b) => b.state === "ruled_out").length,
          open: branches.filter((b) => b.state === "open").length,
          stale: branches.filter((b) => b.stale).length,
        }
      })
  }

  // ----- reports -----

  /** Keeps what an agent reported under its route. False when this report was already kept. */
  keepReport(branchId: number, messageID: string, text: string) {
    return (
      this.db
        .query("insert or ignore into branch_report (branch_id, message_id, text, at) values (?, ?, ?, ?)")
        .run(branchId, messageID, text, this.now().getTime()).changes > 0
    )
  }

  /** Every report in a chat, oldest first, with its route. */
  reports(sessionID: string) {
    const branches = new Map(this.tree(sessionID).map((b) => [b.id, b]))
    return this.db
      .query<{ branch_id: number; text: string; at: number }, [string]>(
        "select r.branch_id, r.text, r.at from branch_report r join branch b on b.id = r.branch_id where b.session_id = ? order by r.at, r.rowid",
      )
      .all(sessionID)
      .flatMap((row) => {
        const branch = branches.get(row.branch_id)
        return branch ? [{ branch, text: row.text, at: new Date(row.at) }] : []
      })
  }

  // ----- context blocks -----

  /** Keeps the block given with a message. The first one stands. */
  keepBlock(sessionID: string, messageID: string, block: string) {
    this.db
      .query("insert or ignore into context_block (session_id, message_id, block, created_at) values (?, ?, ?, ?)")
      .run(sessionID, messageID, block, this.now().getTime())
  }

  /** The blocks already given in a chat, by message. */
  blocks(sessionID: string) {
    return new Map(
      this.db
        .query<{ message_id: string; block: string }, [string]>("select message_id, block from context_block where session_id = ?")
        .all(sessionID)
        .map((row) => [row.message_id, row.block]),
    )
  }

  // ----- subagent chats -----

  /** Records that a chat started a subagent chat. */
  linkChild(childSessionID: string, sessionID: string) {
    this.db
      .query("insert or ignore into chat_child (child_session_id, session_id, created_at) values (?, ?, ?)")
      .run(childSessionID, this.chatOf(sessionID), this.now().getTime())
  }

  /** A sub-agent's chat that works no route of its own: the planner's. */
  isPlanner(sessionID: string) {
    return this.chatOf(sessionID) !== sessionID && !this.branchForSession(sessionID)
  }

  /** The trader's chat a session belongs to: itself, or the chat that started it when it is a subagent's. */
  chatOf(sessionID: string): string {
    const parent = this.db.query<{ session_id: string }, [string]>("select session_id from chat_child where child_session_id = ?").get(sessionID)
    return parent?.session_id ?? sessionID
  }

  // ----- the markets a chat touched -----

  /** Notes that a chat touched a market. The first touch keeps its price; later touches update the time. */
  markChat(sessionID: string, eventId: string, via: "trader" | "desk", priceAt?: number) {
    const at = this.now().getTime()
    this.db
      .query(
        `insert into chat_market (session_id, event_id, via, price_at, first_seen, last_seen) values (?, ?, ?, ?, ?, ?)
         on conflict (session_id, event_id) do update set last_seen = excluded.last_seen`,
      )
      .run(sessionID, eventId, via, priceAt ?? null, at, at)
  }

  /** The markets a chat touched, the most recently touched first. */
  chatMarkets(sessionID: string): ChatMarket[] {
    return this.db
      .query<ChatMarketRow, [string]>("select * from chat_market where session_id = ? order by last_seen desc, rowid desc")
      .all(sessionID)
      .map((row) => ({
        sessionID: row.session_id,
        eventId: row.event_id,
        via: row.via as ChatMarket["via"],
        priceAt: row.price_at ?? undefined,
        firstSeen: new Date(row.first_seen),
        lastSeen: new Date(row.last_seen),
      }))
  }

  // ----- resolving cases -----

  cases(eventId: string): ResolvingCases | undefined {
    const row = this.db
      .query<{ event_id: string; fingerprint: string; cases: string; clause: string | null; created_at: number }, [string]>(
        "select * from resolving_case where event_id = ?",
      )
      .get(eventId)
    return row
      ? { eventId: row.event_id, fingerprint: row.fingerprint, cases: JSON.parse(row.cases) as Case[], clause: row.clause ?? undefined, createdAt: new Date(row.created_at) }
      : undefined
  }

  /** Stores the cases for a market's current rules, replacing those for older rules. */
  saveCases(eventId: string, input: { fingerprint: string; cases: Case[]; clause?: string }) {
    this.db
      .query("insert or replace into resolving_case (event_id, fingerprint, cases, clause, created_at) values (?, ?, ?, ?, ?)")
      .run(eventId, input.fingerprint, JSON.stringify(input.cases), input.clause ?? null, this.now().getTime())
  }

  // ----- activity -----

  log(sessionID: string, entry: { fn: string; input?: string; notice: string }) {
    this.db
      .query("insert into activity (session_id, fn, input, notice, at) values (?, ?, ?, ?, ?)")
      .run(sessionID, entry.fn, entry.input ?? null, entry.notice, this.now().getTime())
  }

  /** What the trader did in a chat since a moment, oldest first. */
  activity(sessionID: string, since = 0, limit = 8): Activity[] {
    return this.db
      .query<{ fn: string; input: string | null; notice: string; at: number }, [string, number, number]>(
        "select fn, input, notice, at from activity where session_id = ? and at > ? order by at desc limit ?",
      )
      .all(sessionID, since, limit)
      .reverse()
      .map((row) => ({ fn: row.fn, input: row.input ?? undefined, notice: row.notice, at: new Date(row.at) }))
  }

  // ----- helpers -----

  /** Notes are kept per market (event), group or driver. */
  private subject(text: string) {
    if (text.startsWith("driver:") || text.includes(":group:")) return text
    const market = this.marketOf(text)
    if (market) return market.eventId
    if (/^[a-z]+:/.test(text)) return text
    return `driver:${slugify(text)}`
  }

  private marketOf(text: string) {
    const id = this.world.resolve(clean(text))
    if (!id) return undefined
    const row = this.db.query<{ event_id: string | null; terms: string; name: string }, [string]>("select event_id, terms, name from instrument where id = ?").get(id)
    if (!row?.event_id) return undefined
    const terms = JSON.parse(row.terms) as { question?: string }
    return { eventId: row.event_id, title: terms.question ?? row.name }
  }

  private existingNode(text: string) {
    const id = this.marketOf(text)?.eventId ?? (text.startsWith("driver:") ? text : `driver:${slugify(text)}`)
    const row = this.db.query<NodeRow, [string]>("select * from map_node where id = ?").get(id)
    return row ? toNode(row) : undefined
  }

  private toLink(row: LinkRow): MapLink {
    const node = (id: string) => toNode(this.db.query<NodeRow, [string]>("select * from map_node where id = ?").get(id)!)
    const evidence = this.db.query<{ n: number }, [number]>("select count(*) as n from evidence where link_id = ?").get(row.id)?.n ?? 0
    return {
      id: row.id,
      from: node(row.from_node),
      to: node(row.to_node),
      effect: row.effect as Effect,
      strength: row.strength as MapLink["strength"],
      why: row.why,
      status: row.status as LinkStatus,
      reason: row.reason ?? undefined,
      createdBy: row.created_by,
      updatedAt: new Date(row.updated_at),
      evidence,
    }
  }

  private rowById(id: number) {
    return this.db.query<BranchRow, [number]>("select * from branch where id = ?").get(id) ?? undefined
  }

  private branchById(id: number, sessionID: string) {
    const row = this.db.query<BranchRow, [number, string]>("select * from branch where id = ? and session_id = ?").get(id, sessionID)
    return row ? this.toBranch(row) : undefined
  }

  private toBranch(row: BranchRow): Branch {
    const now = row.target ? this.price(row.target) : undefined
    return {
      id: row.id,
      sessionID: row.session_id,
      parentId: row.parent_id ?? undefined,
      kind: (row.kind ?? "possibility") as BranchKind,
      title: row.title,
      origin: row.origin ?? undefined,
      target: row.target ?? undefined,
      state: row.state as BranchState,
      reason: row.reason ?? undefined,
      stale: (row.state === "explored" || row.state === "ruled_out") && row.price_at !== null && now !== undefined && Math.abs(now - row.price_at) >= STALE_MOVE,
      priceAt: row.price_at ?? undefined,
      agent: row.agent ?? undefined,
      subagentSessionID: row.subagent_session_id ?? undefined,
      stance: (row.stance ?? undefined) as Stance | undefined,
      ifTarget: row.if_target ?? undefined,
      ifProbability: row.if_probability ?? undefined,
      chance: row.probability ?? undefined,
      updatedAt: new Date(row.updated_at),
    }
  }

  private price(instrumentId: string) {
    const quote = this.world.storedQuote(instrumentId)
    return quote?.mid ?? quote?.last ?? quote?.bid
  }
}

/** Ids as models sometimes send them: wrapped in quotes or backticks. */
export function clean(text: string) {
  return text.trim().replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, "").trim()
}

const STOP = new Set("the a an of in on by to be is are for at and or what how will does did with this that about from it its".split(" "))

function significant(text: string) {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  )
}

/** How alike two ways must read to be the same one. Numbers and short words count, so 25 and 50 stay apart. */
const SAME_WAY = 0.75

function wordsOf(text: string) {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9.]+/)
      .filter((w) => w && !STOP.has(w)),
  )
}

function overlap(a: Set<string>, b: Set<string>) {
  const shared = [...a].filter((w) => b.has(w)).length
  const all = new Set([...a, ...b]).size
  return all === 0 ? 0 : shared / all
}

interface NodeRow {
  id: string
  kind: string
  title: string
}

interface LinkRow {
  id: number
  from_node: string
  to_node: string
  effect: string
  strength: string
  why: string
  status: string
  reason: string | null
  created_by: string
  updated_at: number
}

interface BranchRow {
  kind: string | null
  origin: string | null
  id: number
  session_id: string
  parent_id: number | null
  title: string
  target: string | null
  state: string
  reason: string | null
  price_at: number | null
  agent: string | null
  stance: string | null
  subagent_session_id: string | null
  if_target: string | null
  if_probability: number | null
  probability: number | null
  updated_at: number
}

interface ChatMarketRow {
  session_id: string
  event_id: string
  via: string
  price_at: number | null
  first_seen: number
  last_seen: number
}

const toNode = (row: NodeRow): MapNode => ({ id: row.id, kind: row.kind as MapNode["kind"], title: row.title })

interface BeliefEvidenceRow {
  id: number
  target: string
  direction: string
  strength: string
  summary: string
  source_url: string | null
  seen_at: number
  lr: number | null
  p_true: number | null
  kind: string | null
  resolutive: number | null
}
