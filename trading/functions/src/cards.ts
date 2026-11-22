import type { OrderPreview, World } from "@aryabhata/world"

/**
 * The cards the trader decides on: the order card (screen 9) and the save-thesis card (screen 10). The
 * engine's permission prompt draws them from this plain structure: a head, then sections of label and
 * value rows, quoted rules, or a Markdown document.
 */

export interface CardRow {
  label: string
  value: string
  /** Faint text after the value, or under it in a narrow terminal. */
  note?: string
  tone?: "strong" | "success" | "error" | "link"
  /** The trader can change this row from the card. */
  action?: "thesis"
}

export interface CardSection {
  title?: string
  rows?: CardRow[]
  /** Words quoted from a source, shown in quotes. */
  quote?: string
  text?: string
  markdown?: string
  note?: string
}

export interface Card {
  accent: "order" | "thesis"
  head: { label: string; note?: string; title: string; tag?: string; chips?: { options: string[]; selected: number } }
  sections: CardSection[]
  /** The theses an order may count toward, for the thesis row's "change". */
  theses?: { id: string; title: string }[]
}

/** The order card: what is bought, what it costs, what it pays either way, what decides it, and the limits after. */
export async function orderCard(world: World, order: OrderPreview, input: { limitPrice?: number } = {}): Promise<Card> {
  const listed = world.storedTicker(order.instrumentId)
  const outcome = listed?.outcome ?? "Yes"
  const other = /^yes$/i.test(outcome) ? "No" : /^no$/i.test(outcome) ? "Yes" : `not ${outcome}`
  const impact = await world.paper.impact(order)
  const forecast = world.views.forecastOf(order.instrumentId)
  const limit = input.limitPrice
  const pay = limit !== undefined ? order.shares * limit + order.fee : order.cash
  const levels = order.levels.slice(0, 3).map((l) => `${round(l.shares)} at ${cents(l.price)}`)
  const cost: CardRow[] =
    order.side === "buy"
      ? [
          limit !== undefined
            ? { label: "Waits for", value: `${cents(limit)} or better`, note: "rests until the book reaches it, then fills whole" }
            : { label: "Fills at", value: `${cents(order.avgPrice)} average`, note: [...levels, order.levels.length > 3 ? `${order.levels.length - 3} more levels` : ""].filter(Boolean).join(", ") },
          { label: "Fee", value: order.fee ? usd(order.fee) : "none" },
          { label: limit !== undefined ? "You pay at most" : "You pay", value: usd(pay), tone: "strong" },
          { label: `If ${outcome}`, value: `get ${usd(order.shares)}, +${usd(order.shares - pay)}`, tone: "success" },
          { label: `If ${other}`, value: `lose ${usd(pay)}`, tone: "error" },
          ...(impact.forecast !== undefined && (limit ?? order.avgPrice) > impact.forecast
            ? [
                {
                  label: forecast?.by === "trader" ? "Your forecast" : "Desk forecast",
                  value: pct(impact.forecast),
                  note: `below the ${cents(limit ?? order.avgPrice)} you pay${forecast?.by === "trader" ? "" : " · AI"}`,
                },
              ]
            : []),
        ]
      : [
          limit !== undefined
            ? { label: "Waits for", value: `${cents(limit)} or better`, note: "rests until the book reaches it, then fills whole" }
            : { label: "Fills at", value: `${cents(order.avgPrice)} average`, note: levels.join(", ") },
          { label: "Fee", value: order.fee ? usd(order.fee) : "none" },
          { label: "You receive", value: usd(limit !== undefined ? order.shares * limit - order.fee : order.cash), tone: "strong" },
        ]
  const cases = listed?.eventId ? world.research.cases(listed.eventId) : undefined
  const decided: CardSection = cases?.clause
    ? { title: "DECIDED BY", quote: cases.clause, note: "from the market's rules, word for word" }
    : { title: "DECIDED BY", text: listed?.eventId ? await rulesOf(world, listed.eventId) : "", note: "rules as written" }
  const thesis = order.thesisId ? world.views.thesis(order.thesisId)?.title : undefined
  const limits: CardRow[] = [
    { label: "Event", value: `${pct(impact.event.before)} to ${pct(impact.event.after)}`, note: `of ${pct(impact.event.limit)} · ${impact.event.title}` },
    ...(impact.cluster
      ? [{ label: "Linked markets", value: `${pct(impact.cluster.before)} to ${pct(impact.cluster.after)}`, note: `of ${pct(impact.cluster.limit)} · ${impact.cluster.title}` }]
      : []),
    { label: "Thesis", value: thesis ?? "none", action: "thesis" as const },
    ...order.breaches.map((b) => ({ label: "Over a limit", value: b.message, tone: "error" as const })),
  ]
  return {
    accent: "order",
    head: {
      label: "PAPER ORDER",
      note: "you asked in the chat",
      title: `${order.side === "buy" ? "Buy" : "Sell"} ${round(order.shares)} ${outcome}`,
      tag: listed ? String(listed.terms.question ?? listed.name) : order.name,
      chips: { options: ["At market", "Limit"], selected: limit !== undefined ? 1 : 0 },
    },
    sections: [{ title: "COST", rows: cost }, decided, { title: "LIMITS AFTER THIS ORDER", rows: limits }],
    theses: world.views.theses("active").map((t) => ({ id: t.id, title: t.title })),
  }
}

/** The save-thesis card: what the thesis says, what it rests on, and the document to read before saving. */
export function thesisCard(input: {
  title: string
  kill?: string
  horizon?: string
  markets: { name: string; yes?: number }[]
  body: string
  file: string
}): Card {
  const rests: CardRow[] = input.markets.map((m, i) => ({
    label: i === 0 ? "Rests on" : "",
    value: m.name,
    note: m.yes === undefined ? undefined : `Yes ${cents(m.yes)}`,
    tone: "link",
  }))
  return {
    accent: "thesis",
    head: { label: "SAVE A THESIS", note: "drafted by the desk from this chat", title: input.title },
    sections: [
      {
        rows: [
          ...(input.kill ? [{ label: "Wrong if", value: killText(input.kill) }] : []),
          ...(input.horizon ? [{ label: "Horizon", value: input.horizon }] : []),
          ...rests,
        ],
      },
      {
        title: "DOCUMENT",
        markdown: input.body.trim() || "The desk wrote no document for this thesis.",
        note: `${input.file} · ${input.body.split("\n").length} lines`,
      },
    ],
  }
}

/** A "wrong if" condition without a leading "Wrong if", which the label already says. */
export function killText(kill: string) {
  return kill.replace(/^\s*wrong if[\s:,—–-]*/i, "").trim()
}

/** A market's rules as written: the event's rule and the market's description, each once. */
export async function rulesOf(world: World, eventId: string) {
  const event = await world.event(eventId)
  const first = event.instrumentIds[0] ? await world.instrument(event.instrumentIds[0]) : undefined
  const description = typeof first?.terms.description === "string" ? first.terms.description : ""
  return [...new Set([event.resolutionRule, description].map((part) => part.trim()).filter(Boolean))].join("\n\n")
}

const cents = (p: number) => `${(p * 100).toFixed(1)}¢`
const usd = (n: number) => `$${n.toFixed(2)}`
const pct = (n: number) => `${(n * 100).toFixed(1).replace(/\.0$/, "")}%`
const round = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))
