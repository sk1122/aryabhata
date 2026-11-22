import type { Breach, OrderPreview, Rule, Side, World } from "@aryabhata/world"
import { asOf, price, signedUsd, usd } from "./format"
import { FnError, type Fn } from "./fn"

/** An order as the TUI's confirm card and the agent read it. */
export interface OrderData {
  ticker: string
  name: string
  side: Side
  shares: number
  avgPrice: number
  notional: number
  fee: number
  cash: number
  mid?: number
  slippage?: number
  maxLoss?: number
  cashAfter: number
  thesis?: string
  breaches: Breach[]
  bookAsOf: string
  /** False while it is only a preview awaiting Place. */
  placed: boolean
}

/** `/buy RAIN.Y 200` (shares) or `/buy RAIN.Y $500` (dollars); the TUI adds `place` (and `override`) after the trader confirms. */
function orderFn(side: Side): Fn<OrderData> {
  return {
    name: side,
    title: side === "buy" ? "Buy (paper)" : "Sell (paper)",
    usage: side === "buy" ? "[ticker] <shares or $amount>" : "[ticker] [shares or $amount, default all]",
    description:
      side === "buy"
        ? "Paper-buy at the live book's prices; shows the fill, fees and your limits before you place it"
        : "Paper-sell a position at the live book's prices",
    instrument: "required",
    argument: /^\$?\d/,
    async run(input, world) {
      const words = input.args.filter((a) => a !== "place" && a !== "override")
      const size = parseSize(words[0])
      if (side === "buy" && !size) throw new FnError("Say how much: /buy 200 for shares, /buy $500 for dollars")
      const order = { instrumentId: input.instrumentId!, side, ...size }
      const place = input.args.includes("place")
      const result = await world.paper[place ? "place" : "preview"]({ ...order, override: input.args.includes("override"), by: "trader" }).catch(
        (cause: unknown) => {
          throw new FnError(cause instanceof Error ? cause.message : String(cause))
        },
      )
      return orderOutput(world, result, place)
    },
  }
}

export const buy = orderFn("buy")
export const sell = orderFn("sell")

/** Shared by the slash commands and the desk's order tool. */
export function orderOutput(world: World, order: OrderPreview, placed: boolean) {
  const thesis = order.thesisId ? world.views.thesis(order.thesisId)?.title : undefined
  const data: OrderData = {
    ticker: order.ticker,
    name: order.name,
    side: order.side,
    shares: order.shares,
    avgPrice: order.avgPrice,
    notional: order.notional,
    fee: order.fee,
    cash: order.cash,
    mid: order.mid,
    slippage: order.slippage,
    maxLoss: order.maxLoss,
    cashAfter: order.cashAfter,
    thesis,
    breaches: order.breaches,
    bookAsOf: order.bookAsOf.toISOString(),
    placed,
  }
  return {
    title: `${placed ? "Paper order" : "Order preview"} · ${order.ticker}`,
    notice: `${placed ? "Paper" : "Preview:"} ${order.side} ${shares(order.shares)} ${order.ticker} at ${price(order.avgPrice)}`,
    text: orderLines(data).join("\n"),
    data,
  }
}

/** The order in plain lines, for the agent, the confirm card and the permission card. */
export function orderLines(order: OrderData) {
  return [
    `${order.placed ? "Placed (paper)" : "Paper order"}: ${order.side} ${shares(order.shares)} ${order.ticker} at ${price(order.avgPrice)} average (book as of ${asOf(order.bookAsOf)}).`,
    `${order.side === "buy" ? "Costs" : "Brings in"} ${usd(order.cash)} (${usd(order.notional)} ${order.fee ? `${order.side === "buy" ? "+" : "−"} ${usd(order.fee)} fee` : "no fee"}).${
      order.mid !== undefined ? ` Mid ${price(order.mid)}; crossing the book costs ${price(order.slippage ?? 0)} a share.` : ""
    }`,
    ...(order.maxLoss !== undefined ? [`Most it can lose: ${usd(order.maxLoss)}. Paper cash after: ${usd(order.cashAfter)}.`] : [`Paper cash after: ${usd(order.cashAfter)}.`]),
    ...(order.thesis ? [`For thesis: ${order.thesis}.`] : []),
    ...order.breaches.map((b) => `Over your limit: ${b.message}.`),
  ]
}

export interface PaperData {
  startCash: number
  cash: number
  equity: number
  pnl: number
  positions: {
    ticker: string
    name: string
    shares: number
    avgCost: number
    mark?: number
    value?: number
    pnl?: number
    settled: boolean
    theses: string[]
  }[]
  byThesis: { title: string; pnl: number }[]
  orders: { ticker: string; side: Side; shares: number; price: number; at: string; by: string }[]
  asOf: string
}

export const paper: Fn<PaperData> = {
  name: "paper",
  title: "Paper book",
  usage: "[reset [amount]]",
  description: "Your paper positions, cash and P&L, by thesis; /paper reset starts over",
  instrument: "none",
  tool: {
    name: "paper_book",
    description: "The trader's paper book: cash, equity, P&L, positions with marks, P&L by thesis, and recent paper orders.",
  },
  async run({ args }, world) {
    if (args[0] === "reset") {
      const amount = args[1] ? Number(args[1].replace(/[$,]/g, "")) : undefined
      if (args[1] && !(amount! > 0)) throw new FnError("Use /paper reset or /paper reset 25000")
      world.paper.reset(amount)
    }
    const book = await world.paper.book()
    const titles = new Map(world.views.theses().map((t) => [t.id, t.title]))
    const positions = book.positions.map((p) => ({
      ticker: p.ticker,
      name: p.name,
      shares: p.shares,
      avgCost: p.avgCost,
      mark: p.mark,
      value: p.settled?.value ?? p.value,
      pnl: p.pnl,
      settled: Boolean(p.settled),
      theses: p.thesisIds.map((id) => titles.get(id) ?? id),
    }))
    const byThesis = [...Map.groupBy(positions.filter((p) => p.theses.length), (p) => p.theses[0]!).entries()].map(([title, rows]) => ({
      title,
      pnl: rows.reduce((sum, r) => sum + (r.pnl ?? 0), 0),
    }))
    const orders = await Promise.all(
      world.paper
        .orders()
        .slice(-8)
        .reverse()
        .map(async (o) => ({
          ticker: (await world.instrument(o.instrument_id)).ticker,
          side: o.side,
          shares: o.shares,
          price: o.avg_price,
          at: new Date(o.created_at).toISOString(),
          by: o.placed_by,
        })),
    )
    const data: PaperData = { ...book, positions, byThesis, orders, asOf: book.asOf.toISOString() }
    return {
      title: "Paper book",
      notice: `Paper ${usd(book.equity)} (${signedUsd(book.pnl)})${args[0] === "reset" ? " · reset" : ""}`,
      text: [
        `Paper book as of ${asOf(book.asOf)}: equity ${usd(book.equity)}, cash ${usd(book.cash)}, P&L ${signedUsd(book.pnl)} on ${usd(book.startCash)}.`,
        ...positions.map(
          (p) =>
            `${p.ticker}: ${shares(p.shares)} at ${price(p.avgCost)}, ${p.settled ? "settled" : `now ${price(p.mark)}`}, ${signedUsd(p.pnl)}${p.theses.length ? ` (thesis: ${p.theses.join(", ")})` : ""}`,
        ),
        ...(positions.length ? [] : ["No paper positions."]),
      ].join("\n"),
      data,
    }
  },
}

export interface RiskData {
  equity: number
  limits: Record<Rule, number>
  events: { title: string; value: number; share: number; tickers: string[] }[]
  clusters: { title: string; value: number; share: number; tickers: string[] }[]
  /** The most the book loses if the largest linked group of bets all go wrong. */
  worst?: { title: string; value: number; share: number }
  asOf: string
}

const RULES: Record<string, Rule> = { event: "event", cluster: "cluster", linked: "cluster", day: "day_loss", "day-loss": "day_loss", forecast: "above_forecast" }

export const risk: Fn<RiskData> = {
  name: "risk",
  title: "Risk",
  usage: "[set event|linked|day|forecast <value>]",
  description: "Paper exposure by event and by markets your map links together, against your limits",
  instrument: "none",
  tool: {
    name: "risk_read",
    description: "The paper book's exposure by event and by linked cluster of markets, the worst case, and the trader's risk limits.",
  },
  async run({ args }, world) {
    if (args[0] === "set") {
      const rule = RULES[args[1] ?? ""]
      const raw = args[2] ?? ""
      if (!rule) throw new FnError("Use /risk set event 20%, /risk set linked 40%, /risk set day 5% or /risk set forecast on|off")
      const value = rule === "above_forecast" ? (raw === "off" ? 0 : 1) : Number(raw.replace(/%$/, "")) / (raw.endsWith("%") || Number(raw) > 1 ? 100 : 1)
      if (rule !== "above_forecast" && !(value >= 0 && value <= 1)) throw new FnError("Give the limit as a percentage, e.g. 20%")
      world.paper.setLimit(rule, value)
    }
    const exposure = await world.paper.exposure()
    const title = (id: string, tickers: string[]) => world.group(id)?.title ?? (tickers.length === 1 ? tickers[0]! : `${tickers.length} linked markets`)
    const rows = (list: { id: string; value: number; tickers: string[] }[]) =>
      list.map((e) => ({ title: title(e.id, e.tickers), value: e.value, share: exposure.equity ? e.value / exposure.equity : 0, tickers: e.tickers }))
    const events = rows(exposure.events)
    const clusters = rows(exposure.clusters)
    const worst = [...clusters, ...events].sort((a, b) => b.value - a.value)[0]
    const limits = world.paper.limits()
    const data: RiskData = { equity: exposure.equity, limits, events, clusters, worst, asOf: new Date().toISOString() }
    const pct = (n: number) => `${Math.round(n * 100)}%`
    return {
      title: "Risk",
      notice: `Risk: ${events.length} events${worst ? `, worst case ${usd(worst.value)}` : ""}`,
      text: [
        `Paper equity ${usd(exposure.equity)}. Limits: ${pct(limits.event)} per event, ${pct(limits.cluster)} per linked group, daily loss stop ${pct(limits.day_loss)}, buying above your forecast ${limits.above_forecast ? "flagged" : "allowed"}.`,
        ...events.map((e) => `Event "${e.title}": ${usd(e.value)} (${pct(e.share)})`),
        ...clusters.map((c) => `Linked by your map: ${c.tickers.join(", ")}: ${usd(c.value)} (${pct(c.share)})`),
        worst ? `Worst case if one group all goes wrong: −${usd(worst.value)} (${pct(worst.share)}).` : "No open paper positions.",
      ].join("\n"),
      data,
    }
  },
}

function parseSize(word?: string): { shares?: number; usd?: number } | undefined {
  if (!word) return undefined
  const value = Number(word.replace(/[$,]/g, ""))
  if (!(value > 0)) throw new FnError(`“${word}” is not a size: use 200 for shares or $500 for dollars`)
  return word.startsWith("$") ? { usd: value } : { shares: value }
}

const shares = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 })
