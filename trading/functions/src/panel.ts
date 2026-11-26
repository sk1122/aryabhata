import type { Listed, NodeBelief, World } from "@aryabhata/world"
import { killText } from "./cards"

/**
 * What each tab of the right panel shows, for one scope: a chat, the chats of a study, or a thesis.
 * Every reader returns plain JSON (dates as ISO strings) for the TUI to draw, with the counts its
 * toggles show and the rows already in screen order. Lists are filtered here, so the TUI never holds
 * more rows than it draws.
 */

export type Scope = { sessionID: string } | { sessionIDs: string[] } | { thesisID: string }
export type Tab = "markets" | "theses" | "routes" | "evidence" | "map"

export interface TabInput {
  scope: Scope
  tab: Tab
  query?: string
  filter?: string
  /** One market (event id), route (id) or evidence item (id) opened in the tab. */
  open?: string
}

const WEEK = 7 * 24 * 60 * 60 * 1000
const MOVED = 0.03

export async function readTab(world: World, input: TabInput) {
  // A market opened from search arrives as a ticker; the panel works in event ids.
  if (input.tab === "markets" && input.open) return marketDetail(world, world.storedTicker(world.resolve(input.open) ?? "")?.eventId ?? input.open)
  if (input.tab === "markets") return markets(world, input)
  if (input.tab === "theses") return theses(world, input)
  if (input.tab === "routes") return routes(world, input)
  if (input.tab === "evidence") return evidence(world, input)
  return map(world, input)
}

// ----- markets -----

async function markets(world: World, input: TabInput) {
  const held = new Map(world.paper.held().map((p) => [p.instrumentId, p.shares]))
  const resting = new Set(world.paper.resting().map((o) => o.instrumentId))
  const beliefs = world.research.beliefs()
  const found = await Promise.all((await scopeEvents(world, input.scope)).map(async (eventId) => ({ eventId, yes: await yesOf(world, eventId) })))
  await freshPrices(world, found.flatMap((f) => f.yes?.id ?? []))
  const rows = await Promise.all(
    found.map(async ({ eventId, yes }) => {
      if (!yes) return []
      const ids = world.outcomesOf(eventId).map((o) => o.id)
      const price = priceOf(world, yes.id)
      const move = weeklyMove(world, yes.id, price)
      const group = world.groupOf(yes.id)
      return [
        {
          eventId,
          ticker: yes.ticker,
          question: questionOf(yes),
          yes: price,
          move,
          holds: ids.some((id) => held.has(id)),
          orderOpen: ids.some((id) => resting.has(id)),
          event: group ? world.group(group)?.title : undefined,
          ...mapOf(beliefs.get(eventId)),
        },
      ]
    }),
  )
  const all = rows.flat()
  const searched = matches(all, input.query, (r) => `${r.question} ${r.ticker} ${r.event ?? ""}`)
  const counts = { all: searched.length, holds: searched.filter((r) => r.holds).length, moved: searched.filter(isMoved).length }
  const shown = input.filter === "holds" ? searched.filter((r) => r.holds) : input.filter === "moved" ? searched.filter(isMoved) : searched
  return { tab: "markets" as const, counts, rows: shown }
}

/** The map's probability, when anything on the map bears on the market, and the desk's forecast. */
const mapOf = (belief?: NodeBelief) => ({
  map: belief?.contributions.length ? belief.q : undefined,
  desk: belief?.desk,
  own: belief?.own,
  belief: belief?.belief,
})

const isMoved = (r: { move?: number }) => r.move !== undefined && Math.abs(r.move) >= MOVED

async function marketDetail(world: World, eventId: string) {
  const event = await world.event(eventId)
  const instruments = await Promise.all(event.instrumentIds.map((id) => world.instrument(id)))
  const yes = await yesOf(world, eventId)
  const groupId = yes ? world.groupOf(yes.id) : undefined
  const group = groupId ? world.group(groupId) : undefined
  await freshPrices(world, [...event.instrumentIds, ...(group?.members.filter((m) => m.eventId !== eventId).map((m) => m.instrument.id) ?? [])])
  const outcomes = instruments.map((i) => ({ id: i.id, outcome: i.outcome, price: priceOf(world, i.id) }))
  const forecast = yes ? world.views.forecastOf(yes.id) : undefined
  const positions = (await world.paper.positions()).filter((p) => event.instrumentIds.includes(p.instrumentId) && !p.settled)
  const orders = world.paper.resting().filter((o) => event.instrumentIds.includes(o.instrumentId))
  const held = new Set(world.paper.held().map((p) => p.instrumentId))
  const cases = world.research.cases(eventId)
  const belief = world.research.beliefs().get(eventId)
  return {
    tab: "markets" as const,
    detail: {
      eventId,
      ticker: yes?.ticker,
      question: yes ? questionOf(yes) : event.title,
      url: typeof yes?.terms.url === "string" ? yes.terms.url : undefined,
      ends: typeof yes?.terms.endDate === "string" ? yes.terms.endDate : event.resolveBy?.toISOString(),
      outcomes,
      move: yes ? weeklyMove(world, yes.id, priceOf(world, yes.id)) : undefined,
      forecast: forecast && {
        probability: forecast.probability,
        own: "own" in forecast ? forecast.own : undefined,
        belief: "belief" in forecast ? forecast.belief : undefined,
        by: forecast.by,
        at: forecast.at.toISOString(),
      },
      positions: positions.map((p) => ({ instrumentId: p.instrumentId, ticker: p.ticker, shares: p.shares, avgCost: p.avgCost, pnl: p.pnl })),
      orders: orders.map((o) => ({ id: o.id, side: o.side, shares: o.shares, limitPrice: o.limitPrice, ticker: world.storedTicker(o.instrumentId)?.ticker })),
      cases: cases && { cases: cases.cases, clause: cases.clause },
      belief: belief?.contributions.length
        ? {
            q: belief.q,
            desk: belief.desk,
            contributions: belief.contributions.slice(0, 3).map((c) => ({ label: c.label, value: c.value, via: c.via })),
          }
        : undefined,
      others: group
        ? {
            title: group.title,
            markets: group.members
              .filter((m) => m.eventId !== eventId)
              .map((m) => ({ eventId: m.eventId, label: m.label ?? questionOf(m.instrument), yes: priceOf(world, m.instrument.id), holds: held.has(m.instrument.id) })),
          }
        : undefined,
      rules: [event.resolutionRule, typeof yes?.terms.description === "string" ? yes.terms.description : ""].filter(Boolean).join("\n\n"),
    },
  }
}

// ----- theses -----

async function theses(world: World, input: TabInput) {
  const events = new Set(await scopeEvents(world, input.scope))
  const inScope = (markets: string[]) => "thesisID" in input.scope || markets.some((m) => events.has(eventIdOf(world, m)))
  const saved = await Promise.all(
    world.views
      .theses()
      .filter((t) => ("thesisID" in input.scope ? t.id === input.scope.thesisID : inScope(t.markets)))
      .map(async (t) => {
        const pnl = await world.paper.thesisPnl(t.id)
        return {
          id: t.id,
          title: t.title,
          status: t.status === "closed" ? ("closed" as const) : ("active" as const),
          pnl: pnl.trades ? pnl.open + pnl.realised : undefined,
          trades: pnl.trades,
          markets: t.markets.length,
          kill: t.kill ? killText(t.kill) : undefined,
          closedReason: t.closedReason,
          closedAt: t.status === "closed" ? t.updatedAt.toISOString() : undefined,
        }
      }),
  )
  const sessions = scopeSessions(input.scope)
  const forming = sessions.flatMap((sessionID) =>
    world.views.drafts({ sessionID, status: "open" }).map((d) => ({
      id: d.id,
      title: d.title,
      status: "forming" as const,
      pnl: undefined,
      trades: 0,
      markets: d.markets.length,
      kill: d.kill ? killText(d.kill) : undefined,
      closedReason: undefined,
      closedAt: undefined,
      sessionID: d.sessionID,
    })),
  )
  const all = matches([...saved.filter((t) => t.status === "active"), ...forming, ...saved.filter((t) => t.status === "closed")], input.query, (t) => t.title)
  const counts = { all: all.length, active: all.filter((t) => t.status === "active").length, forming: all.filter((t) => t.status === "forming").length, closed: all.filter((t) => t.status === "closed").length }
  return { tab: "theses" as const, counts, rows: input.filter ? all.filter((t) => t.status === input.filter) : all }
}

// ----- routes -----

async function routes(world: World, input: TabInput) {
  // Recent first, each route followed by its children (also recent first), so the list reads as a tree.
  const all = scopeSessions(input.scope).flatMap((sessionID) => world.research.tree(sessionID))
  const recent = (list: typeof all) => list.toSorted((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
  const walk = (parentId: number | undefined, depth: number): { branch: (typeof all)[number]; depth: number }[] =>
    recent(all.filter((b) => b.parentId === parentId)).flatMap((branch) => [{ branch, depth }, ...walk(branch.id, depth + 1)])
  const ordered = walk(undefined, 0)
  const branches = ordered.map((o) => o.branch)
  const depthOf = new Map(ordered.map((o) => [o.branch.id, o.depth]))
  const ticker = (id?: string) => (id ? world.storedTicker(id)?.ticker : undefined)
  const rows = branches.map((b) => {
    const now = b.target ? priceOf(world, b.target) : undefined
    return {
      id: b.id,
      sessionID: b.sessionID,
      parentId: b.parentId,
      depth: depthOf.get(b.id) ?? 0,
      title: b.title,
      ticker: ticker(b.target),
      state: b.state,
      reason: b.reason,
      moved: b.priceAt !== undefined && now !== undefined && Math.abs(now - b.priceAt) >= 0.01 ? now - b.priceAt : undefined,
      agent: b.agent,
      against: b.stance === "against",
      steps: world.research.steps(b.id).length,
      sources: world.views.evidence({ branchId: b.id }).length,
      ifForecast: b.ifTarget && b.ifProbability !== undefined ? { ticker: ticker(b.ifTarget), probability: b.ifProbability, now: priceOf(world, b.ifTarget) } : undefined,
    }
  })
  const searched = matches(rows, input.query, (r) => `${r.title} ${r.ticker ?? ""}`)
  const counts = { all: searched.length, open: searched.filter((r) => r.state === "open").length, against: searched.filter((r) => r.against).length }
  const open = input.open ? branches.find((b) => String(b.id) === input.open) : undefined
  return {
    tab: "routes" as const,
    counts,
    rows: input.filter === "against" ? searched.filter((r) => r.against) : input.filter === "open" ? searched.filter((r) => r.state === "open") : searched,
    detail: open && {
      id: open.id,
      steps: world.research.steps(open.id).map((s) => ({ kind: s.kind, text: s.text, at: s.at.toISOString() })),
      sources: world.views.evidence({ branchId: open.id }).map((e) => ({ id: e.id, summary: e.summary, url: e.sourceUrl, direction: e.direction })),
      transcript: open.subagentSessionID,
    },
  }
}

// ----- evidence -----

async function evidence(world: World, input: TabInput) {
  const items =
    "thesisID" in input.scope
      ? world.views.evidence({ thesisId: input.scope.thesisID })
      : scopeSessions(input.scope).flatMap((sessionID) => world.views.evidence({ sessionID }))
  const rows = items
    .toSorted((a, b) => b.seenAt.getTime() - a.seenAt.getTime() || b.id - a.id)
    .map((e) => ({
      id: e.id,
      direction: e.direction,
      summary: e.summary,
      ticker: e.target ? world.storedTicker(e.target)?.ticker : undefined,
      source: e.sourceUrl ? (URL.parse(e.sourceUrl)?.hostname.replace(/^www\./, "") ?? e.sourceKind) : e.sourceKind,
      seenAt: e.seenAt.toISOString(),
    }))
  const searched = matches(rows, input.query, (r) => `${r.summary} ${r.ticker ?? ""} ${r.source}`)
  const counts = { all: searched.length, for: searched.filter((r) => r.direction === "for").length, against: searched.filter((r) => r.direction === "against").length }
  const open = input.open ? items.find((e) => String(e.id) === input.open) : undefined
  return {
    tab: "evidence" as const,
    counts,
    rows: input.filter === "for" || input.filter === "against" ? searched.filter((r) => r.direction === input.filter) : searched,
    detail: open && { id: open.id, quote: open.quote, url: open.sourceUrl, addedBy: open.addedBy, filedAt: open.createdAt.toISOString() },
  }
}

// ----- map -----

async function map(world: World, input: TabInput) {
  const events = new Set(await scopeEvents(world, input.scope))
  const rows = world.research
    .links()
    .filter((l) => events.has(l.from.id) || events.has(l.to.id))
    .map((l) => ({
      id: l.id,
      from: { title: l.from.title, kind: l.from.kind },
      to: { title: l.to.title, kind: l.to.kind },
      effect: l.effect,
      strength: l.strength,
      status: l.status,
      sources: l.evidence,
      why: l.why,
    }))
  const searched = matches(rows, input.query, (r) => `${r.from.title} ${r.to.title} ${r.why}`)
  const counts = { all: searched.length, theses: searched.filter((r) => r.status === "accepted").length, proposed: searched.filter((r) => r.status === "proposed").length }
  const shown = input.filter === "theses" ? searched.filter((r) => r.status === "accepted") : input.filter === "proposed" ? searched.filter((r) => r.status === "proposed") : searched
  const open = input.open ? shown.find((r) => String(r.id) === input.open) : undefined
  return {
    tab: "map" as const,
    counts,
    rows: shown,
    detail: open && {
      id: open.id,
      sources: world.views.evidence({ linkId: open.id }).map((e) => ({
        id: e.id,
        summary: e.summary,
        url: e.sourceUrl,
        source: e.sourceUrl ? (URL.parse(e.sourceUrl)?.hostname.replace(/^www\./, "") ?? e.sourceKind) : e.sourceKind,
        seenAt: e.seenAt.toISOString(),
      })),
    },
  }
}

// ----- helpers -----

/** The markets (event ids) in a scope, the most recently touched first. */
async function scopeEvents(world: World, scope: Scope) {
  if ("thesisID" in scope) {
    const thesis = world.views.thesis(scope.thesisID)
    return [...new Set((thesis?.markets ?? []).map((m) => eventIdOf(world, m)))]
  }
  const touched = scopeSessions(scope)
    .flatMap((sessionID) => world.research.chatMarkets(sessionID))
    .toSorted((a, b) => b.lastSeen.getTime() - a.lastSeen.getTime())
  return [...new Set(touched.map((c) => c.eventId))]
}

function scopeSessions(scope: Scope) {
  if ("sessionID" in scope) return [scope.sessionID]
  if ("sessionIDs" in scope) return scope.sessionIDs
  return []
}

function eventIdOf(world: World, instrumentId: string) {
  return world.storedTicker(instrumentId)?.eventId ?? instrumentId
}

async function yesOf(world: World, eventId: string): Promise<Listed | undefined> {
  // Stored outcomes first: a list of markets must not fail because the venue can't be read for one of them.
  const stored = world.outcomesOf(eventId).map((o) => o.id)
  const ids = stored.length ? stored : (await world.event(eventId)).instrumentIds
  const listed = ids.flatMap((id) => world.storedTicker(id) ?? [])
  return listed.find((i) => /^yes$/i.test(i.outcome ?? "")) ?? listed[0]
}

/** Brings stored prices up to date before they are drawn. A venue that can't be read leaves the stored ones. */
const freshPrices = (world: World, ids: string[]) =>
  world.quotes(ids).then(
    () => undefined,
    () => undefined,
  )

function priceOf(world: World, instrumentId: string) {
  const quote = world.storedQuote(instrumentId)
  return quote?.mid ?? quote?.last ?? quote?.bid
}

function weeklyMove(world: World, instrumentId: string, now?: number) {
  if (now === undefined) return undefined
  const to = new Date()
  const candles = world.storedHistory(instrumentId, { from: new Date(to.getTime() - WEEK), to }, "1h")
  return candles[0] ? now - candles[0].close : undefined
}

function questionOf(instrument: Listed) {
  return String(instrument.terms.question ?? instrument.name.replace(/\s+—\s+[^—]+$/, ""))
}

function matches<T>(rows: T[], query: string | undefined, text: (row: T) => string) {
  const words = (query ?? "").toLowerCase().split(/\s+/).filter(Boolean)
  return words.length ? rows.filter((row) => words.every((w) => text(row).toLowerCase().includes(w))) : rows
}
