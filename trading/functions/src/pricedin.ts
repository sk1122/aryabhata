import { asOf, price } from "./format"
import { FnError, type Fn } from "./fn"

export interface PricedInData {
  ticker: string
  newsAt: string
  start: string
  points: { label: string; at: string; price?: number }[]
  /** Share of the move around the news that happened before it; undefined when there was no real move. */
  share?: number
  verdict: "priced in" | "partly priced in" | "surprise" | "no real move"
  moves: { at: string; move: number }[]
  now?: number
  sinceNews?: number
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** A total move smaller than this is noise, and no share is computed. */
const REAL_MOVE = 0.03
/** A jump within an hour that needs explaining. */
const JUMP = 0.05

/**
 * Did the market move before the news or after it? The maths of the priced-in method
 * (code/skills/plugins/priced-in): prices at fixed points around the moment the news became public (T0),
 * the share of the move that came before T0, and every jump of 5 points within an hour, to be explained
 * by what landed just before it. Pinning T0 and finding leaks is research; this reads only prices.
 */
export const pricedIn: Fn<PricedInData> = {
  name: "pricedin",
  title: "Priced in?",
  usage: "[ticker] <news time, ISO UTC> [first leak time]",
  description: "Whether a market moved before a piece of news or after it",
  instrument: "required",
  argument: /^\d{4}-\d{2}-\d{2}/,
  tool: {
    name: "priced_in",
    description: [
      "Whether a market had priced in a piece of news: its price at 7d, 24h, 6h, 1h and 10m before the moment the news became public",
      "(news_at, the earliest credible official, wire or X timestamp, UTC), at it and 1h after; the share of the move that came before;",
      "a verdict (70%+ priced in, 30-70% partly, under 30% a surprise); every jump of 5 points within an hour, to explain with what",
      "landed just before; and how far it has moved since. Give first_leak_at when a rumour came earlier.",
    ].join(" "),
  },
  async run({ instrumentId, args }, world) {
    const newsAt = parse(args[0], "the news time")
    const leakAt = args[1] ? parse(args[1], "the first leak time") : undefined
    const now = Date.now()
    if (newsAt.getTime() > now) throw new FnError("The news time is in the future")
    const instrument = await world.instrument(instrumentId!)
    const start = new Date(Math.min(newsAt.getTime() - 7 * DAY, leakAt?.getTime() ?? Infinity))
    const end = new Date(Math.min(now, newsAt.getTime() + DAY))
    // Hourly across the window, by the minute around the news.
    const [coarse, fine] = await Promise.all([
      world.history(instrument.id, { from: start, to: end }, "1h"),
      world.history(instrument.id, { from: new Date(newsAt.getTime() - 6 * HOUR), to: new Date(Math.min(now, newsAt.getTime() + 2 * HOUR)) }, "1m"),
    ])
    const candles = [...coarse.filter((c) => c.time.getTime() < newsAt.getTime() - 6 * HOUR), ...fine].toSorted((a, b) => a.time.getTime() - b.time.getTime())
    if (!candles.length) throw new FnError(`${instrument.ticker} has no price history around ${newsAt.toISOString()}`)
    const at = (t: number) => (candles.findLast((c) => c.time.getTime() <= t) ?? candles[0]!).close

    const offsets: [string, number][] = [
      ["−7d", -7 * DAY],
      ["−24h", -DAY],
      ["−6h", -6 * HOUR],
      ["−1h", -HOUR],
      ["−10m", -10 * MINUTE],
      ["news", 0],
      ["+1h", HOUR],
    ]
    const points = offsets.map(([label, offset]) => {
      const t = newsAt.getTime() + offset
      return { label, at: new Date(t).toISOString(), price: t <= now ? at(t) : undefined }
    })
    const before = at(start.getTime())
    const atNews = at(newsAt.getTime())
    const after = newsAt.getTime() + HOUR <= now ? at(newsAt.getTime() + HOUR) : undefined
    const total = after === undefined ? undefined : after - before
    const share = total === undefined || Math.abs(total) < REAL_MOVE ? undefined : (atNews - before) / total
    const verdict = share === undefined ? "no real move" : share >= 0.7 ? "priced in" : share >= 0.3 ? "partly priced in" : "surprise"
    const quote = world.storedQuote(instrument.id)
    const current = quote?.mid ?? quote?.last ?? candles.at(-1)?.close

    const data: PricedInData = {
      ticker: instrument.ticker,
      newsAt: newsAt.toISOString(),
      start: start.toISOString(),
      points,
      share,
      verdict,
      moves: jumps(candles),
      now: current,
      sinceNews: current === undefined ? undefined : current - atNews,
    }
    world.research.savePricedIn({ instrumentId: instrument.id, newsAt, priceAtNews: atNews, share, verdict })
    const pts = (n: number) => `${n >= 0 ? "+" : ""}${(n * 100).toFixed(1)} pts`
    return {
      title: `Priced in? · ${instrument.ticker}`,
      notice: `${instrument.ticker}: ${verdict}${share === undefined ? "" : `, ${Math.round(share * 100)}% of the move before the news`}`,
      text: [
        `${instrument.ticker} around the news at ${asOf(newsAt.toISOString())}:`,
        ...points.map((p) => `  ${p.label.padEnd(5)} ${asOf(p.at)}  ${p.price === undefined ? "not yet" : price(p.price)}`),
        total === undefined
          ? "The hour after the news has not passed yet, so no share or verdict."
          : share === undefined
            ? `No real move: ${pts(total)} from ${leakAt ? "the first leak" : "7 days before"} to an hour after. Nothing to price in.`
            : `${Math.round(share * 100)}% of the ${pts(total)} move came before the news: ${verdict}.`,
        current === undefined ? "" : `Now ${price(current)}, ${pts(data.sinceNews!)} since the news.`,
        data.moves.length
          ? `Jumps of 5 points or more within an hour, to explain with what landed just before: ${data.moves.map((m) => `${asOf(m.at)} ${pts(m.move)}`).join("; ")}.`
          : "No jump of 5 points within an hour.",
      ]
        .filter(Boolean)
        .join("\n"),
      data,
    }
  },
}

function parse(text: string | undefined, what: string) {
  const date = text ? new Date(text) : undefined
  if (!date || Number.isNaN(date.getTime())) throw new FnError(`Give ${what} as an ISO time in UTC, e.g. 2026-11-23T14:05Z`)
  return date
}

/** The largest move within each hour where it reached 5 points. */
function jumps(candles: { time: Date; close: number }[]) {
  const byHour = Map.groupBy(candles, (c) => Math.floor(c.time.getTime() / HOUR))
  return [...byHour.values()].flatMap((hour) => {
    const first = hour[0]!
    const extreme = hour.reduce((best, c) => (Math.abs(c.close - first.close) > Math.abs(best.close - first.close) ? c : best))
    const move = extreme.close - first.close
    return Math.abs(move) >= JUMP ? [{ at: extreme.time.toISOString(), move }] : []
  })
}
