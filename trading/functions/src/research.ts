import { groupShape, labelValue, type GroupShape, type Quote } from "@aryabhata/venue-sdk"
import { ANGLES, type Branch, type Listed, type MapLink, type World } from "@aryabhata/world"
import { asOf, price } from "./format"
import { FnError, type Fn } from "./fn"

/** One market inside an event card or a search result, with its YES price. */
export interface GroupRow {
  ticker: string
  label: string
  mid?: number
  endDate?: string
  active: boolean
  /** Still trading: marked active and with a live order book now. A flag can lag a resolution by hours. */
  trading: boolean
  /** Dollars traded in this market alone, when the venue says. */
  tradedUsd?: number
}

/** Related markets laid out the way they are read: by date, by value, or as options. */
export interface GroupCard {
  id: string
  title: string
  shape: GroupShape
  exclusive: boolean
  volume?: number
  volume24h?: number
  rows: GroupRow[]
  /** The venue's topic tags for the event (Politics, Crypto, Commodities...). */
  tags: string[]
}

/** Builds a card from a group's markets: picks a label for each, prices them, orders them by shape. */
export async function groupCard(
  world: World,
  group: { id: string; title: string; exclusive: boolean; volume?: number; volume24h?: number },
  members: { label?: string; instrument: Listed }[],
): Promise<GroupCard & { asOf: Date }> {
  const quotes = members.length ? await world.quotes(members.map((m) => m.instrument.id)) : []
  const mids = new Map(quotes.map((q) => [q.instrumentId, midOf(q)]))
  const booked = new Set(quotes.filter((q) => q.bid !== undefined || q.ask !== undefined).map((q) => q.instrumentId))
  const shape = groupShape(members.map((m) => m.label))
  const rows = members.map(
    (m): GroupRow => ({
      ticker: m.instrument.ticker,
      label: m.label ?? questionOf(m.instrument),
      mid: mids.get(m.instrument.id),
      endDate: typeof m.instrument.terms.endDate === "string" ? m.instrument.terms.endDate : undefined,
      active: m.instrument.active,
      tradedUsd: tradedOf(m.instrument.terms),
      trading: m.instrument.active && booked.has(m.instrument.id),
    }),
  )
  const ordered =
    shape === "dates"
      ? rows.sort((a, b) => (a.endDate ?? "").localeCompare(b.endDate ?? ""))
      : shape === "numbers"
        ? rows.sort((a, b) => (labelValue(a.label) ?? 0) - (labelValue(b.label) ?? 0))
        : rows.sort((a, b) => (b.mid ?? -1) - (a.mid ?? -1))
  const tags = members.flatMap((m) => (Array.isArray(m.instrument.terms.tags) ? (m.instrument.terms.tags as string[]) : []))
  return { ...group, shape, rows: ordered, tags: [...new Set(tags)], asOf: quotes[0]?.asOf ?? new Date() }
}

/**
 * Filters typed after a search or a ticker: "--closed" also shows closed, resolved and expired markets
 * (they are hidden unless asked for), and "#crypto" or "#hit-price" keeps events with that tag.
 */
export function filtersOf(args: string[]) {
  return {
    words: args.filter((a) => a !== "--closed" && !a.startsWith("#")),
    closed: args.includes("--closed"),
    tags: args.filter((a) => a.startsWith("#") && a.length > 1).map((a) => a.slice(1)),
  }
}

/** The rows a card shows: all of them when closed markets were asked for, otherwise those still trading. */
export function shown<C extends GroupCard>(card: C, closed: boolean) {
  const rows = closed ? card.rows : card.rows.filter((r) => r.trading)
  return { card: { ...card, rows }, hidden: card.rows.length - rows.length }
}

/** A market's question: the venue's, or its name without the outcome. */
export const questionOf = (instrument: Listed) => String(instrument.terms.question ?? instrument.name.replace(/\s+—\s+[^—]+$/, ""))

/** Dollars traded in this one market, when the venue says. */
export const tradedOf = (terms: Record<string, unknown>) => (typeof terms.tradedUsd === "number" ? terms.tradedUsd : undefined)

/** How a card reads as text for the agent. */
export function cardText(card: GroupCard) {
  const tags = card.tags.length ? `  [${card.tags.slice(0, 5).join(", ")}]` : ""
  if (card.rows.length === 1) return `${card.rows[0]!.ticker}  YES ${price(card.rows[0]!.mid)}  ${card.title}${tags}`
  const kind = { dates: "a ladder over dates", numbers: "a ladder over values", options: card.exclusive ? "options, exactly one resolves YES" : "separate markets" }[card.shape]
  return [`${card.title} (${kind}${card.volume ? `, $${compact(card.volume)} traded` : ""})${tags}:`, ...card.rows.map((r) => `  ${price(r.mid).padStart(6)}  ${r.label}${r.tradedUsd === undefined ? "" : `, $${compact(r.tradedUsd)} traded`}  [${r.ticker}]`)].join("\n")
}

export interface EventCardData extends GroupCard {
  /** The market the trader came from, highlighted in the card. */
  focus?: string
  asOf: string
}

export const event: Fn<EventCardData> = {
  name: "event",
  title: "Event",
  usage: "[ticker]",
  description: "All the markets of one event, laid out by date, by value or as options",
  instrument: "optional",
  tool: {
    name: "market_event",
    description:
      "All markets of the event a ticker belongs to (a date ladder, a price ladder or a set of options), with YES prices. Only rungs still trading are shown; settled or expired ones only when the trader asks for them (include_closed).",
  },
  async run({ instrumentId, args }, world) {
    const filters = filtersOf(args)
    const groupId = args.find((a) => a.includes(":group:")) ?? (instrumentId ? world.groupOf(instrumentId) : undefined)
    if (!groupId) throw new FnError(instrumentId ? "This market is not part of a larger event" : "Pick a market first: /search fed rate")
    const group = world.group(groupId)
    if (!group) throw new FnError("That event is not stored yet; search for it first")
    const full = await groupCard(world, group, group.members)
    const { card, hidden } = shown(full, filters.closed)
    const focus = instrumentId ? group.members.find((m) => m.instrument.id === instrumentId)?.instrument.ticker : undefined
    return {
      title: group.title,
      notice: `${group.title}: ${card.rows.length} markets`,
      text: `${cardText(card)}\nPrices as of ${asOf(card.asOf)}.${hidden ? ` ${hidden} settled, expired or untraded rungs hidden (ask for closed markets to see them).` : ""}`,
      data: { ...card, focus, asOf: card.asOf.toISOString() },
    }
  },
}

export interface MapData {
  node?: { id: string; kind: string; title: string }
  causes: LinkView[]
  effects: LinkView[]
}

export interface LinkView {
  id: number
  other: string
  effect: "raises" | "lowers"
  strength: string
  why: string
  status: string
  evidence: number
}

export const map: Fn<MapData> = {
  name: "map",
  title: "Map",
  usage: "[ticker or driver]",
  description: "What moves a market and what it moves, from your causal map",
  instrument: "optional",
  tool: {
    name: "map_read",
    description:
      "The causal map around a market ticker or a driver (e.g. 'US strikes on Iran'): what moves it and what it moves, with how strongly and why, and the probability the map computes from links, evidence and the desk's forecasts, with what contributes most.",
  },
  async run({ instrumentId, args }, world) {
    const subject = instrumentId ?? args.join(" ")
    if (!subject) throw new FnError("Name a market or a driver, e.g. /map US strikes on Iran")
    const around = world.research.around(subject)
    const view = (l: MapLink, other: "from" | "to"): LinkView => ({
      id: l.id,
      other: l[other].title,
      effect: l.effect,
      strength: l.strength,
      why: l.why,
      status: l.status,
      evidence: l.evidence,
    })
    const data: MapData = around
      ? { node: around.node, causes: around.causes.map((l) => view(l, "from")), effects: around.effects.map((l) => view(l, "to")) }
      : { causes: [], effects: [] }
    const title = around?.node.title ?? subject
    const nodeId = around?.node.id ?? (instrumentId ? world.storedTicker(instrumentId)?.eventId : undefined)
    const belief = nodeId ? world.research.beliefs().get(nodeId) : undefined
    const pct = (p: number) => `${Math.round(p * 100)}%`
    const beliefLines = belief
      ? [
          `The map's probability: ${pct(belief.q)} (${belief.kind === "market" ? `market ${belief.market === undefined ? "n/a" : pct(belief.market)}` : `base rate ${pct(belief.prior)}`}${belief.desk === undefined ? "" : `, desk ${pct(belief.desk)}`}).`,
          ...belief.contributions
            .slice(0, 5)
            .map((c) => `  ${c.value >= 0 ? "+" : ""}${c.value.toFixed(2)} log-odds ${c.via.length ? `via ${c.via.join(" → ")}: ` : ""}${c.label}`),
        ]
      : []
    const line = (l: LinkView, arrow: string) =>
      `  #${l.id} ${arrow} ${l.other} (${l.effect}, ${l.strength}${l.status === "proposed" ? ", proposed" : ""}; ${l.evidence} evidence): ${l.why}`
    return {
      title: `Map · ${title}`,
      notice: `Map: ${data.causes.length} causes, ${data.effects.length} effects`,
      text: [
        ...(around
          ? [`Causal map around "${title}":`, "Moved by:", ...data.causes.map((l) => line(l, "←")), "Moves:", ...data.effects.map((l) => line(l, "→"))]
          : [`No links on the map for "${title}" yet.`]),
        ...beliefLines,
      ].join("\n"),
      data,
    }
  },
}

export interface ExploredData {
  branches: (Pick<Branch, "id" | "title" | "state" | "reason" | "stale"> & { parentId?: number; ticker?: string; depth: number })[]
  related: { sessionID: string; title: string; explored: number; ruledOut: number; open: number; stale: number; updatedAt: string }[]
}

export const explored: Fn<ExploredData> = {
  name: "explored",
  title: "Explored",
  usage: "",
  description: "The possibilities this chat has explored, left open and ruled out",
  instrument: "none",
  tool: {
    name: "explore_read",
    description:
      "This chat's exploration: each question, every way of looking into it and every possibility, with its id, state (open, exploring, explored, ruled out), what it came out of, who explored it and whether it was dry. Ends with the ways nobody has gone down, the possibilities ranked by how much they could move a market, and the angles not looked at: the next wave comes from these.",

  },
  async run({ sessionID: session }, world) {
    if (!session) throw new FnError("Open a chat first")
    // A sub-agent's exploration is the chat's that started it.
    const sessionID = world.research.chatOf(session)
    const tree = world.research.tree(sessionID)
    const depth = (b: Branch): number => (b.parentId === undefined ? 0 : 1 + depth(tree.find((p) => p.id === b.parentId)!))
    const ordered = walk(tree)
    const tickers = new Map(
      await Promise.all(
        tree.filter((b) => b.target).map(async (b) => [b.id, (await world.instrument(b.target!)).ticker] as const),
      ),
    )
    const roots = tree.filter((b) => b.parentId === undefined)
    const related = roots.length ? world.research.related(roots.map((r) => r.title).join(" "), sessionID) : []
    const data: ExploredData = {
      branches: ordered.map((b) => ({ id: b.id, parentId: b.parentId, title: b.title, state: b.state, reason: b.reason, stale: b.stale, ticker: tickers.get(b.id), depth: depth(b) })),
      related: related.map((r) => ({ sessionID: r.sessionID, title: r.root.title, explored: r.explored, ruledOut: r.ruledOut, open: r.open, stale: r.stale, updatedAt: r.root.updatedAt.toISOString() })),
    }
    const mark = { open: "○", exploring: "◐", explored: "✓", ruled_out: "✕" }
    const byId = new Map(tree.map((b) => [b.id, b]))
    const ifTickers = new Map(
      await Promise.all(tree.filter((b) => b.ifTarget).map(async (b) => [b.id, (await world.instrument(b.ifTarget!)).ticker] as const)),
    )
    // Value of information: how likely the route is, times how far it would move its market from today's price.
    const value = (b: Branch) => {
      const now = b.ifTarget ? midOf(world.storedQuote(b.ifTarget)) : undefined
      return b.chance !== undefined && b.ifProbability !== undefined && now !== undefined ? b.chance * Math.abs(b.ifProbability - now) : undefined
    }
    const detail = (b: Branch) =>
      [
        b.agent ? ` (${b.agent})` : "",
        b.chance === undefined ? "" : ` chance ${Math.round(b.chance * 100)}%`,
        b.ifProbability === undefined ? "" : `; if it happens ${ifTickers.get(b.id)} → ${Math.round(b.ifProbability * 100)}%`,
      ].join("")
    const question = world.research.question(sessionID)
    const coverage = question ? world.research.coverage(question.id) : undefined
    const progress = question ? world.research.progress(sessionID, question.id) : undefined
    const ways = progress?.untouched ?? tree.filter((b) => b.kind === "way" && b.state === "open")
    const dry = (b: Branch) =>
      b.kind === "way" && b.state === "explored" && world.views.evidence({ branchId: b.id }).length === 0 && !tree.some((c) => c.parentId === b.id)
    const open = tree.filter((b) => b.kind === "possibility" && b.state === "open").toSorted((a, b) => (value(b) ?? -1) - (value(a) ?? -1))
    return {
      title: "Explored",
      notice: `${tree.length} possibilities`,
      text: tree.length
        ? [
            ...data.branches.map(
              (b) =>
                `${"  ".repeat(b.depth)}${mark[b.state]} #${b.id} ${byId.get(b.id)!.kind === "possibility" ? "" : `${byId.get(b.id)!.kind}: `}${b.title}${b.ticker ? ` [${b.ticker}]` : ""}${detail(byId.get(b.id)!)}${byId.get(b.id)!.origin ? ` (from: ${byId.get(b.id)!.origin})` : ""}${dry(byId.get(b.id)!) ? " (dry: filed no evidence and opened nothing)" : ""}${b.stale ? " (stale: its market moved)" : ""}${b.reason ? ` — ${b.reason}` : ""}`,
            ),
            ...(progress ? ["", `Agents sent on "${question!.title}" so far: ${progress.sent}.`] : []),
            ...(ways.length ? ["", "Ways nobody has finished going down:", ...ways.map((b) => `  #${b.id} ${b.title}`)] : []),
            ...(question && coverage
              ? [
                  "",
                  `Angles on "${question.title}":`,
                  ...coverage.entries.map((e) => `  ${e.angle}: ${e.outcome.replace("_", " ")} — ${e.note} (${e.agent})`),
                  ...(coverage.gaps.length
                    ? ["Gaps, which say nothing either way:", ...coverage.gaps.map((g) => `  ${g.angle} (${ANGLES[g.angle]}): ${g.why}`)]
                    : ["Every angle has been looked at."]),
                ]
              : []),
            ...(open.length
              ? [
                  "",
                  "Open possibilities, most valuable first:",
                  ...open.map((b) => {
                    const v = value(b)
                    return `  #${b.id} ${b.title}${v === undefined ? " (no chance or if-forecast yet: add them with explore_if to rank it)" : ` — could move ${ifTickers.get(b.id)} by ${Math.round(v * 100)} expected points`}`
                  }),
                ]
              : []),
          ].join("\n")
        : "Nothing explored in this chat yet.",
      data,
    }
  },
}

/** Branches in reading order: each parent followed by its children. */
function walk(tree: Branch[], parent?: number): Branch[] {
  return tree.filter((b) => b.parentId === parent).flatMap((b) => [b, ...walk(tree, b.id)])
}

const midOf = (q?: Quote) => q?.mid ?? (q?.bid !== undefined && q?.ask !== undefined ? (q.bid + q.ask) / 2 : q?.last)

export const compact = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(0)}k` : n.toFixed(0)
