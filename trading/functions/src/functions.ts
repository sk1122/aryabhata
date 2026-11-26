import { takerFee, type World } from "@aryabhata/world"
import { pricedIn } from "./pricedin"
import type { Interval, Quote } from "@aryabhata/venue-sdk"
import { asOf, cents, points, price, shares, signedUsd, usd } from "./format"
import { FnError, type Fn, FnRegistry } from "./fn"
import { downsample, fill, within } from "./math"
import { buy, paper, risk, sell } from "./paper"
import { cardText, event, explored, filtersOf, groupCard, map, questionOf, shown, tradedOf, type GroupCard } from "./research"
import { claim, custom, deskHistory, evidence, forecast, record, thesis, view } from "./views"

export interface SearchData {
  query: string
  /** One row per event, best-traded first; a one-market event opens straight away. */
  groups: (GroupCard & { ticker: string })[]
  asOf: string
}

export const search: Fn<SearchData> = {
  name: "search",
  title: "Search markets",
  usage: "<words> [#tag] [--closed]",
  description: "Find markets by name; pick one to open it",
  instrument: "none",
  tool: {
    name: "market_search",
    description:
      "Search prediction markets by words. Returns events still trading, most traded first, each with its topic tags; each lists its markets (dates, values or options) with tickers and YES prices. Filter by tags; include closed, resolved or expired markets only when the trader explicitly asks for them.",
  },
  async run({ args }, world) {
    const filters = filtersOf(args)
    const query = filters.words.join(" ")
    if (!query) throw new FnError("Type what to look for, e.g. /search fed rate cut #economy")
    const found = await world.search(query, { limit: 10, includeClosed: filters.closed, tags: filters.tags })
    const yes = [...Map.groupBy(found, (i) => i.eventId ?? i.id).values()].map(
      (outcomes) => outcomes.find((o) => o.outcome?.toLowerCase() === "yes") ?? outcomes[0]!,
    )
    const byGroup = Map.groupBy(yes, (i) => i.group?.id ?? i.id)
    const cards = await Promise.all(
      [...byGroup.values()].map(async (members) => {
        const first = members[0]!
        const full = await groupCard(
          world,
          first.group ?? { id: first.id, title: questionOf(first), exclusive: false },
          members.map((m) => ({ label: members.length > 1 ? m.group?.label : undefined, instrument: m })),
        )
        return shown(full, filters.closed).card
      }),
    )
    // An event whose every market has stopped trading is left out unless closed markets were asked for.
    const groups = cards.filter((card) => card.rows.length).map((card) => ({ ...card, ticker: card.rows[0]!.ticker }))
    const scope = [filters.tags.length ? `tagged ${filters.tags.join(" or ")}` : "", filters.closed ? "including closed" : "still trading"].filter(Boolean).join(", ")
    const when = groups[0]?.asOf ?? new Date()
    return {
      title: `Search “${query}”`,
      notice: `${groups.length} events for “${query}”`,
      text: groups.length
        ? [`Events matching "${query}" (${scope}), most traded first (prices as of ${asOf(when)}):`, ...groups.map(cardText)].join("\n")
        : `No events matching "${query}" (${scope}).${filters.closed ? "" : " Closed or resolved ones are hidden unless asked for."}`,
      data: { query, groups: groups.map(({ asOf: _, ...g }) => g), asOf: when.toISOString() },
    }
  },
}

export interface MarketData {
  ticker: string
  name: string
  outcome?: string
  question: string
  rules: string
  endDate?: string
  category?: string
  resolutionSource?: string
  quote: { bid?: number; ask?: number; mid?: number; last?: number; asOf: string; source: string }
  siblings: { ticker: string; outcome?: string; mid?: number }[]
  tickSize?: number
  minOrderSize?: number
  fees?: string
  /** The event this market belongs to, when the venue lists it with others. */
  group?: { id: string; title: string; count: number }
  /** What the agents have noted about this market, dated lines. */
  notes?: string
  /** Links on the causal map that touch this market. */
  mapLinks: number
}

export const market: Fn<MarketData> = {
  name: "market",
  title: "Market",
  usage: "[ticker]",
  description: "Question, resolution rules, end date and current price",
  instrument: "required",
  tool: {
    name: "market_details",
    description: "Details of one market by ticker: question, resolution rules, end date, fees and current bid/ask/mid.",
  },
  async run({ instrumentId, args }, world) {
    if (args[0]) throw new FnError(`No market called “${args[0]}”. Find it with /search ${args[0]}`)
    const instrument = await world.instrument(instrumentId!)
    const event = instrument.eventId ? await world.event(instrument.eventId) : undefined
    const ids = event?.instrumentIds ?? [instrument.id]
    const quotes = await world.quotes(ids)
    const own = quotes.find((q) => q.instrumentId === instrument.id)
    if (!own) throw new FnError(`no quote for ${instrument.ticker}`)
    const siblings = await Promise.all(
      ids.map(async (id) => {
        const sibling = await world.instrument(id)
        return { ticker: sibling.ticker, outcome: sibling.outcome, mid: midOf(quotes.find((q) => q.instrumentId === id)) }
      }),
    )
    const terms = instrument.terms
    const fee = terms.feeSchedule as { rate?: number; exponent?: number; takerOnly?: boolean } | undefined
    const data: MarketData = {
      ticker: instrument.ticker,
      name: instrument.name,
      outcome: instrument.outcome,
      question: String(terms.question ?? instrument.name),
      rules: event?.resolutionRule ?? String(terms.description ?? ""),
      endDate: typeof terms.endDate === "string" ? terms.endDate : undefined,
      category: event?.category,
      resolutionSource: typeof terms.resolutionSource === "string" ? terms.resolutionSource : undefined,
      quote: { bid: own.bid, ask: own.ask, mid: midOf(own), last: own.last, asOf: own.asOf.toISOString(), source: own.source },
      siblings,
      tickSize: typeof terms.tickSize === "number" ? terms.tickSize : undefined,
      minOrderSize: typeof terms.minOrderSize === "number" ? terms.minOrderSize : undefined,
      // The rate alone reads as a share of the price or of the winnings, and it is neither.
      fees:
        fee?.rate !== undefined && terms.feesEnabled !== false
          ? `${fee.takerOnly ? "taker" : "maker and taker"}, ${(takerFee(terms, midOf(own) ?? 0.5, 1) * 100).toFixed(2)}¢ a share at ${midOf(own) === undefined ? "50¢" : "the mid"}`
          : undefined,
      group: (() => {
        const id = world.groupOf(instrument.id)
        const group = id ? world.group(id) : undefined
        return group && group.members.length > 1 ? { id: group.id, title: group.title, count: group.members.length } : undefined
      })(),
      notes: world.research.note(instrument.id)?.body,
      mapLinks: (() => {
        const around = world.research.around(instrument.id)
        return around ? around.causes.length + around.effects.length : 0
      })(),
    }
    return {
      title: data.ticker,
      notice: `${data.ticker} ${data.outcome ?? ""} bid ${price(own.bid)} / ask ${price(own.ask)}`.replace(/\s+/g, " "),
      text: [
        `${data.ticker}: ${data.question}${data.outcome ? ` — outcome "${data.outcome}"` : ""}`,
        `Price as of ${asOf(own.asOf)} (${own.source}): bid ${price(own.bid)}, ask ${price(own.ask)}, mid ${price(data.quote.mid)}.`,
        // Every agent looking at a market reads this, so a repeat question starts from what the desk last worked out.
        ...(world.views.deskForecasts(instrument.id).length ? [deskHistory(world.views.deskForecasts(instrument.id))] : []),
        `Ends ${data.endDate ?? "unknown"}.${data.category ? ` Category: ${data.category}.` : ""}${data.fees ? ` Fees: ${data.fees} (per share = ${fee?.rate} × (price × (1 − price))${(fee?.exponent ?? 1) === 1 ? "" : `^${fee?.exponent}`}; use trade_math).` : ""}`,
        ...liquidityLines(terms),
        `Other outcomes: ${siblings
          .filter((s) => s.ticker !== data.ticker)
          .map((s) => `${s.ticker} ${price(s.mid)}`)
          .join(", ") || "none"}.`,
        `Resolution rules: ${data.rules}`,
        ...(data.group ? [`Part of "${data.group.title}" (${data.group.count} markets; market_event shows them all).`] : []),
        ...(data.notes ? [`Notes:\n${data.notes}`] : []),
      ].join("\n"),
      data,
    }
  },
}

/** How much of a price is people's money: what has traded, and whether makers are paid to quote. */
export function liquidityLines(terms: Record<string, unknown>) {
  const traded = tradedOf(terms)
  const reward = typeof terms.makerRewardUsd === "number" && terms.makerRewardUsd > 0 ? terms.makerRewardUsd : undefined
  const text = [
    traded === undefined ? "" : traded === 0 ? "Nothing has traded in this market yet." : `${usd(traded)} traded in this market since it was listed.`,
    reward ? `The venue pays makers $${reward} a day to quote it, so resting size may be for the reward rather than a view.` : "",
  ].filter(Boolean)
  return text.length ? [text.join(" ")] : []
}

/** The first traded price, when a chart opens at the 50¢ a new market is listed at before anyone trades. */
export function placeholderEnd(terms: Record<string, unknown>, candles: { time: Date; close: number }[]) {
  const first = candles[0]
  const listed = listedOf(terms)
  if (!first || !listed || first.time.getTime() - listed.getTime() > 86_400_000 || Math.abs(first.close - 0.5) > 0.02) return undefined
  return candles.find((c) => Math.abs(c.close - 0.5) > 0.02)
}

const listedOf = (terms: Record<string, unknown>) => {
  const listed = typeof terms.listedAt === "string" ? new Date(terms.listedAt) : undefined
  return listed && !Number.isNaN(listed.getTime()) ? listed : undefined
}

/** A new market is listed at 50¢ before anyone trades: that point is not a price, nor the move away from it a move. */
export function openingNote(terms: Record<string, unknown>, candles: { time: Date; close: number }[]) {
  const listed = listedOf(terms)
  const first = candles[0]
  if (!first || !listed || first.time.getTime() - listed.getTime() > 86_400_000) return ""
  const from = placeholderEnd(terms, candles)
  if (!from) return ` Listed ${asOf(listed)}.`
  return ` Listed ${asOf(listed)}. The opening ${price(first.close)} may be the placeholder a new market starts at, not a traded price: measure moves from a later point, such as ${price(from.close)} at ${asOf(from.time)}.`
}

const RANGES: Record<string, { ms: number; interval: Interval }> = {
  "1d": { ms: 86_400_000, interval: "5m" },
  "1w": { ms: 7 * 86_400_000, interval: "1h" },
  "1m": { ms: 30 * 86_400_000, interval: "6h" },
  all: { ms: 730 * 86_400_000, interval: "1d" },
}

export interface ChartData {
  ticker: string
  name: string
  range: string
  points: { t: string; p: number }[]
  open?: number
  last?: number
  high?: number
  low?: number
  /** Where to measure the move from, when the opening price is the placeholder a new market starts at. */
  from?: { t: string; p: number }
  asOf: string
}

export const chart: Fn<ChartData> = {
  name: "chart",
  title: "Chart",
  usage: "[ticker] [1d|1w|1m|all]",
  description: "Price history of a market",
  instrument: "required",
  argument: /^(1d|1w|1m|all)$/i,
  tool: {
    name: "market_chart",
    description: "Price history of one market by ticker over 1d, 1w, 1m or all: open, last, high, low and change.",
  },
  async run({ instrumentId, args }, world) {
    const range = (args[0] ?? "1w").toLowerCase()
    const spec = RANGES[range]
    if (!spec) throw new FnError(`Chart range is one of ${Object.keys(RANGES).join(", ")}, e.g. /chart 1m`)
    const instrument = await world.instrument(instrumentId!)
    const to = new Date()
    const candles = await world.history(instrument.id, { from: new Date(to.getTime() - spec.ms), to }, spec.interval)
    const closes = candles.map((c) => c.close)
    const from = placeholderEnd(instrument.terms, candles)
    const data: ChartData = {
      ticker: instrument.ticker,
      name: instrument.name,
      range,
      points: downsample(candles, 160).map((c) => ({ t: c.time.toISOString(), p: c.close })),
      open: closes[0],
      last: closes.at(-1),
      high: closes.length ? Math.max(...closes) : undefined,
      low: closes.length ? Math.min(...closes) : undefined,
      from: from && { t: from.time.toISOString(), p: from.close },
      asOf: (candles.at(-1)?.time ?? to).toISOString(),
    }
    const change = data.open !== undefined && data.last !== undefined ? points(data.last - data.open) : "—"
    return {
      title: `${data.ticker} · ${range}`,
      notice: `${data.ticker} ${range}: ${price(data.open)} → ${price(data.last)} (${change})`,
      text:
        candles.length === 0
          ? `${data.ticker} has no price history over ${range}.`
          : `${data.ticker} price over ${range} (${candles.length} points, last at ${asOf(data.asOf)}): open ${price(data.open)}, last ${price(data.last)}, high ${price(data.high)}, low ${price(data.low)}, change ${change}.${openingNote(instrument.terms, candles)}`,
      data,
    }
  },
}

export interface BookData {
  ticker: string
  bids: { price: number; size: number }[]
  asks: { price: number; size: number }[]
  mid?: number
  spread?: number
  size?: number
  buy?: ReturnType<typeof fill>
  sell?: ReturnType<typeof fill>
  asOf: string
  source: string
}

export const book: Fn<BookData> = {
  name: "book",
  title: "Order book",
  usage: "[ticker] [size]",
  description: "Order book depth; with a size, the average fill price and slippage",
  instrument: "required",
  argument: /^[\d,_.]+$/,
  tool: {
    name: "market_book",
    description:
      "Order book of one market by ticker: the best levels, the shares and dollars resting near the best price and on each whole side, and in a one-winner group any cheaper No on another name. With size (in shares, not dollars), the average price to buy or sell that many and the slippage from mid.",
  },
  async run({ instrumentId, args }, world) {
    const size = args[0] ? Number(args[0].replace(/[,_]/g, "")) : undefined
    if (size !== undefined && !(size > 0)) throw new FnError("Size is a number of shares, e.g. /book 1000")
    const instrument = await world.instrument(instrumentId!)
    const depth = await world.book(instrument.id)
    const bestBid = depth.bids[0]?.price
    const bestAsk = depth.asks[0]?.price
    const mid = bestBid !== undefined && bestAsk !== undefined ? (bestBid + bestAsk) / 2 : undefined
    const data: BookData = {
      ticker: instrument.ticker,
      bids: depth.bids.slice(0, 12),
      asks: depth.asks.slice(0, 12),
      mid,
      spread: bestBid !== undefined && bestAsk !== undefined ? bestAsk - bestBid : undefined,
      size,
      buy: size ? fill(depth.asks, size) : undefined,
      sell: size ? fill(depth.bids, size) : undefined,
      asOf: depth.asOf.toISOString(),
      source: depth.source,
    }
    const fillLine = (side: string, f?: ReturnType<typeof fill>) =>
      f?.avgPrice === undefined
        ? `${side} ${shares(size!)} shares: no liquidity`
        : `${side} ${shares(f.filled)}${f.complete ? "" : ` of ${shares(size!)}`} shares${f.complete ? "" : " (book too thin)"} at avg ${price(f.avgPrice)}, slippage ${cents(mid === undefined ? undefined : Math.abs(f.avgPrice - mid))} from mid, ${usd(f.costUsd)} in all`
    const levels = (side: typeof depth.bids) =>
      side.slice(0, 5).map((l) => `${price(l.price)} × ${shares(l.size)} shares (${usd(l.price * l.size)})`).join(", ") || "none"
    const held = (side: typeof depth.bids, reach: number) => {
      const sum = within(side, reach)
      return `${shares(Math.round(sum.shares))} shares (${usd(sum.usd)})`
    }
    return {
      title: `${data.ticker} book`,
      notice: `${data.ticker} book: ${price(bestBid)} / ${price(bestAsk)}${size ? `, ${shares(size)} shares` : ""}`,
      text: [
        `${data.ticker} order book as of ${asOf(depth.asOf)} (${depth.source}): best bid ${price(bestBid)}, best ask ${price(bestAsk)}, spread ${cents(data.spread)}.`,
        `Best 5 bid levels of ${depth.bids.length}: ${levels(depth.bids)}.`,
        `Best 5 ask levels of ${depth.asks.length}: ${levels(depth.asks)}.`,
        // The best levels alone often hold a small part of what can be traded close to the price.
        ...[0.01, 0.03, 0.05].map(
          (reach) => `Within ${cents(reach)} of the best price, every level counted: bids ${held(depth.bids, reach)}, asks ${held(depth.asks, reach)}.`,
        ),
        `Whole book: bids ${held(depth.bids, 1)}, asks ${held(depth.asks, 1)}.`,
        ...(await otherSide(world, instrument.id, bestAsk)),
        ...liquidityLines(instrument.terms),
        ...(size ? [fillLine("Buy", data.buy) + ".", fillLine("Sell", data.sell) + "."] : []),
      ].join("\n"),
      data,
    }
  },
}

/** In a group only one of which can win: whether a No on another name buys this Yes, and more, for no more money. */
async function otherSide(world: World, instrumentId: string, ask: number | undefined) {
  const others = ask === undefined ? [] : world.otherNos(instrumentId)
  if (!others.length) return []
  // A convenience beside the book: if these prices cannot be read, the book is still worth having.
  const quotes = await world.quotes(others.map((o) => o.id)).catch(() => undefined)
  if (!quotes) return ["The No prices of the other names could not be read."]
  const priced = others
    .flatMap((o) => {
      const no = quotes.find((q) => q.instrumentId === o.id)?.ask
      return no === undefined ? [] : [{ ...o, ask: no }]
    })
    .toSorted((a, b) => a.ask - b.ask)
  const cheaper = priced.filter((o) => o.ask <= ask! + 1e-9).slice(0, 3)
  if (!cheaper.length)
    return priced[0] ? [`No other name's No is as cheap as this ask (cheapest: ${priced[0].ticker} at ${price(priced[0].ask)}).`] : []
  const lines = await Promise.all(
    cheaper.map(async (o) => {
      const asks = await world.book(o.id).then((b) => b.asks, () => [])
      const sum = within(asks, Math.max(0, ask! - (asks[0]?.price ?? ask!)))
      const size = asks.length ? `, ${shares(Math.round(sum.shares))} shares (${usd(sum.usd)}) at ${price(ask)} or less` : ""
      return `${o.ticker} (No on ${o.label ?? o.name}) asks ${price(asks[0]?.price ?? o.ask)}${size}`
    }),
  )
  return [
    `Same bet for no more: only one name can win, so each No below pays whenever this Yes does, and in more cases. ${lines.join("; ")}. Compare fees and read both rules before choosing.`,
  ]
}

export interface PortfolioData {
  rows: {
    account: string
    ticker: string
    name: string
    status: "open" | "resolved"
    size: number
    avgEntry?: number
    mark?: number
    valueUsd?: number
    pnlUsd?: number
  }[]
  totalValueUsd: number
  totalPnlUsd: number
  accounts: number
  asOf?: string
}

export const portfolio: Fn<PortfolioData> = {
  name: "portfolio",
  title: "Portfolio",
  usage: "",
  description: "Positions, value and P&L across your accounts",
  instrument: "none",
  tool: {
    name: "portfolio",
    description: "The trader's open positions across their accounts: size, entry, mark, value and unrealized P&L, with totals.",
  },
  async run(_input, world) {
    const accounts = world.accounts()
    if (accounts.length === 0)
      return {
        title: "Portfolio",
        notice: "No accounts yet",
        text: "The trader has not added any accounts. They can add a Polymarket wallet with /account add 0x...",
        data: { rows: [], totalValueUsd: 0, totalPnlUsd: 0, accounts: 0 },
      }
    const positions = (await Promise.all(accounts.map((a) => world.positions(a)))).flat()
    const rows = await Promise.all(
      positions.map(async (p) => {
        const instrument = await world.instrument(p.instrumentId)
        return {
          account: p.account.label ?? short(p.account.ref),
          ticker: instrument.ticker,
          name: instrument.name,
          status: p.status ?? ("open" as const),
          size: p.size,
          avgEntry: p.avgEntry,
          mark: p.mark,
          valueUsd: p.valueUsd,
          pnlUsd: p.unrealizedPnlUsd,
        }
      }),
    )
    rows.sort((a, b) => Number(a.status === "resolved") - Number(b.status === "resolved") || (b.valueUsd ?? 0) - (a.valueUsd ?? 0))
    const totalValueUsd = rows.reduce((sum, r) => sum + (r.valueUsd ?? 0), 0)
    const totalPnlUsd = rows.reduce((sum, r) => sum + (r.pnlUsd ?? 0), 0)
    const when = positions[0]?.asOf
    return {
      title: "Portfolio",
      notice: `${rows.length} positions, ${usd(totalValueUsd)} (${signedUsd(totalPnlUsd)})`,
      text: [
        `Portfolio as of ${when ? asOf(when) : "now"} across ${accounts.length} account(s): value ${usd(totalValueUsd)}, unrealized P&L ${signedUsd(totalPnlUsd)}.`,
        ...rows.map(
          (r) =>
            `${r.ticker}${r.status === "resolved" ? " (settled)" : ""}  ${shares(r.size)} @ ${price(r.avgEntry)} → ${price(r.mark)}  value ${usd(r.valueUsd)}  P&L ${signedUsd(r.pnlUsd)}  ${r.name}`,
        ),
      ].join("\n"),
      data: { rows, totalValueUsd, totalPnlUsd, accounts: accounts.length, asOf: when?.toISOString() },
    }
  },
}

export interface AccountData {
  accounts: { venue: string; ref: string; label?: string }[]
  changed?: string
}

export const account: Fn<AccountData> = {
  name: "account",
  title: "Accounts",
  usage: "[add <0x address> [label] | remove <0x address>]",
  description: "Add, remove or list the Polymarket wallets your portfolio reads (address only, no keys)",
  instrument: "none",
  async run({ args }, world) {
    const [action, address, ...label] = args
    const list = () => world.accounts().map((a) => ({ venue: a.venue, ref: a.ref, label: a.label }))
    if (!action) return accountOutput(list())
    if (!address || !/^0x[0-9a-fA-F]{40}$/.test(address))
      throw new FnError("That doesn't look like a wallet address. It starts with 0x and has 40 more characters.")
    const ref = address.toLowerCase()
    if (action === "add") {
      world.addAccount({ venue: "polymarket", ref, label: label.join(" ") || undefined })
      return accountOutput(list(), `added ${short(ref)}`)
    }
    if (action === "remove") {
      world.removeAccount({ venue: "polymarket", ref })
      return accountOutput(list(), `removed ${short(ref)}`)
    }
    throw new FnError("Use /account, /account add 0x… [label] or /account remove 0x…")
  },
}

function accountOutput(accounts: AccountData["accounts"], changed?: string) {
  return {
    title: "Accounts",
    notice: changed ? `Account ${changed}` : `${accounts.length} account(s)`,
    text: accounts.length
      ? `Accounts: ${accounts.map((a) => `${a.venue} ${a.ref}${a.label ? ` (${a.label})` : ""}`).join("; ")}.`
      : "No accounts added.",
    data: { accounts, changed },
  }
}

export interface AliasData {
  aliases: { alias: string; ticker: string }[]
  added?: string
}

export const alias: Fn<AliasData> = {
  name: "alias",
  title: "Aliases",
  usage: "[ticker name]",
  description: "Give a market your own short name, or list your names",
  instrument: "optional",
  async run({ instrumentId, args }, world) {
    const list = async () =>
      Promise.all(
        world.aliases().map(async (a) => ({ alias: a.alias, ticker: (await world.instrument(a.target)).ticker })),
      )
    if (!instrumentId || !args[0]) {
      const aliases = await list()
      return {
        title: "Aliases",
        notice: `${aliases.length} alias(es)`,
        text: aliases.length ? aliases.map((a) => `${a.alias} → ${a.ticker}`).join("\n") : "No aliases.",
        data: { aliases },
      }
    }
    const name = args[0]
    if (!/^[A-Za-z][A-Za-z0-9-]{0,23}$/.test(name)) throw new FnError("A name starts with a letter and uses letters, digits or dashes")
    world.alias(name, instrumentId)
    const aliases = await list()
    const ticker = (await world.instrument(instrumentId)).ticker
    return {
      title: "Aliases",
      notice: `${name.toUpperCase()} → ${ticker}`,
      text: `${name.toUpperCase()} now means ${ticker}.`,
      data: { aliases, added: name.toUpperCase() },
    }
  },
}

export function defaultRegistry() {
  return new FnRegistry()
    .register(search)
    .register(market)
    .register(chart)
    .register(pricedIn)
    .register(book)
    .register(event)
    .register(view)
    .register(map)
    .register(explored)
    .register(forecast)
    .register(thesis)
    .register(claim)
    .register(evidence)
    .register(custom)
    .register(record)
    .register(buy)
    .register(sell)
    .register(paper)
    .register(risk)
    .register(portfolio)
    .register(account)
    .register(alias)
}


const midOf = (q?: Quote) => q?.mid ?? (q?.bid !== undefined && q?.ask !== undefined ? (q.bid + q.ask) / 2 : q?.last)
const short = (ref: string) => `${ref.slice(0, 6)}…${ref.slice(-4)}`
