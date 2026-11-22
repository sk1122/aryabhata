import type { Database } from "bun:sqlite"
import { slugify } from "./views"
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
  title: string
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
  updatedAt: Date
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
  link(input: { from: string; to: string; effect: Effect; strength: MapLink["strength"]; why: string; by: string }) {
    const from = this.node(input.from)
    const to = this.node(input.to)
    if (from.id === to.id) throw new Error("a link needs two different things")
    const at = this.now().getTime()
    const existing = this.db.query<LinkRow, [string, string]>("select * from map_link where from_node = ? and to_node = ?").get(from.id, to.id)
    if (existing) {
      this.db
        .query(
          `update map_link set effect = ?, strength = ?, why = ?, reason = null, updated_at = ?,
             status = case when status = 'retired' then 'proposed' else status end where id = ?`,
        )
        .run(input.effect, input.strength, input.why, at, existing.id)
      return { link: this.linkById(existing.id)!, created: false }
    }
    const result = this.db
      .query(
        `insert into map_link (from_node, to_node, effect, strength, why, status, created_by, created_at, updated_at)
         values (?, ?, ?, ?, ?, 'proposed', ?, ?, ?)`,
      )
      .run(from.id, to.id, input.effect, input.strength, input.why, input.by, at, at)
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

  // ----- explorations -----

  /** Opens a possibility in a chat's exploration, under a parent or as a new root. */
  openBranch(sessionID: string, input: { title: string; parent?: number; ticker?: string; stance?: Stance }) {
    if (input.parent !== undefined && !this.branchById(input.parent, sessionID)) throw new Error(`no branch ${input.parent} in this chat`)
    const same = this.tree(sessionID).find((b) => b.parentId === input.parent && b.title.toLowerCase() === input.title.trim().toLowerCase())
    if (same) return same
    const target = input.ticker ? this.world.resolve(input.ticker) : undefined
    if (input.ticker && !target) throw new Error(`unknown ticker ${input.ticker}`)
    const at = this.now().getTime()
    const result = this.db
      .query(
        `insert into branch (session_id, parent_id, title, target, state, price_at, stance, created_at, updated_at)
         values (?, ?, ?, ?, 'open', ?, ?, ?, ?)`,
      )
      .run(
        sessionID,
        input.parent ?? null,
        input.title.trim(),
        target ?? null,
        target ? this.price(target) ?? null : null,
        input.stance ?? null,
        at,
        at,
      )
    return this.branchById(Number(result.lastInsertRowid), sessionID)!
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
  setIf(branchId: number, ticker: string, probability: number) {
    if (!this.rowById(branchId)) throw new Error(`no branch ${branchId}`)
    if (!(probability > 0 && probability < 1)) throw new Error("probability must be between 0 and 1")
    const target = this.world.resolve(ticker)
    if (!target) throw new Error(`unknown ticker ${ticker}`)
    this.db.query("update branch set if_target = ?, if_probability = ?, updated_at = ? where id = ?").run(target, probability, this.now().getTime(), branchId)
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

  // ----- subagent chats -----

  /** Records that a chat started a subagent chat. */
  linkChild(childSessionID: string, sessionID: string) {
    this.db
      .query("insert or ignore into chat_child (child_session_id, session_id, created_at) values (?, ?, ?)")
      .run(childSessionID, this.chatOf(sessionID), this.now().getTime())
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
      title: row.title,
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
