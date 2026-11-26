import type { DeskForecast, Evidence, Thesis } from "@aryabhata/world"
import { asOf, points, price } from "./format"
import { FnError, type Fn } from "./fn"
import { downsample } from "./math"

/** "62", "62%", "0.62" → 0.62. Numbers above 1 are percentages. */
export function parseProbability(text: string | undefined) {
  const value = Number((text ?? "").replace(/%$/, ""))
  if (!text || Number.isNaN(value)) return undefined
  const probability = value > 1 ? value / 100 : value
  return probability >= 0 && probability <= 1 ? probability : undefined
}

const pct = (p: number) => `${(p * 100).toFixed(p * 100 >= 10 ? 0 : 1)}%`

export interface ForecastData {
  ticker: string
  name: string
  probability: number
  marketPrice?: number
  gap?: number
  at: string
}

export const forecast: Fn<ForecastData> = {
  name: "forecast",
  title: "Forecast",
  usage: "[ticker] <your % chance> [note]",
  description: "Record your probability on a market; the market price is saved with it",
  instrument: "required",
  argument: /^\d+(\.\d+)?%?$/,
  async run({ instrumentId, args }, world) {
    const probability = parseProbability(args[0])
    if (probability === undefined) throw new FnError("Give your chance as a percentage, e.g. /forecast 62")
    const recorded = await world.views.forecast({ target: instrumentId!, probability, note: args.slice(1).join(" ") || undefined })
    const target = await world.views.describe(instrumentId!)
    const gap = recorded.marketPrice === undefined ? undefined : probability - recorded.marketPrice
    return {
      title: `${target.ticker} · your view`,
      notice: `You: ${pct(probability)} on ${target.ticker}${recorded.marketPrice !== undefined ? ` vs market ${price(recorded.marketPrice)} (${points(gap!)})` : ""}`,
      text: `The trader recorded ${pct(probability)} on ${target.ticker} (${target.name}) at ${asOf(recorded.createdAt)}${
        recorded.marketPrice !== undefined ? `, when the market was ${price(recorded.marketPrice)}: a gap of ${points(gap!)}.` : "."
      }${recorded.note ? ` Note: ${recorded.note}` : ""}`,
      data: {
        ticker: target.ticker,
        name: target.name,
        probability,
        marketPrice: recorded.marketPrice,
        gap,
        at: recorded.createdAt.toISOString(),
      },
    }
  },
}

export interface ViewData {
  ticker: string
  name: string
  forecasts: { probability: number; marketPrice?: number; at: string; note?: string }[]
  prices: { t: string; p: number }[]
  theses: { id: string; title: string; status: string }[]
  evidence: { direction: string; strength: string; summary: string; source?: string; at: string }[]
  market?: number
}

export const view: Fn<ViewData> = {
  name: "view",
  title: "My view",
  usage: "[ticker]",
  description: "Your forecasts on a market against its price, the theses it belongs to, and its evidence",
  instrument: "required",
  tool: {
    name: "my_view",
    description: "The forecasts on one market by ticker: the trader's, and every one the desk made, with the date, the market price then, why, and how it was worked out; the theses and evidence too.",
  },
  async run({ instrumentId }, world) {
    const views = world.views
    const target = await views.describe(instrumentId!)
    const forecasts = views.forecasts(instrumentId!)
    const first = forecasts[0]?.createdAt
    const to = new Date()
    const from = new Date(Math.min(first?.getTime() ?? to.getTime(), to.getTime() - 7 * 86_400_000))
    const candles = instrumentId!.startsWith("user:")
      ? []
      : await world.history(instrumentId!, { from, to }, to.getTime() - from.getTime() > 14 * 86_400_000 ? "6h" : "1h").catch(() => [])
    const quote = instrumentId!.startsWith("user:") ? undefined : await world.quote(instrumentId!).catch(() => undefined)
    const found = views.evidence({ target: instrumentId! }).slice(0, 12)
    const data: ViewData = {
      ticker: target.ticker,
      name: target.name,
      forecasts: forecasts.map((f) => ({ probability: f.probability, marketPrice: f.marketPrice, at: f.createdAt.toISOString(), note: f.note })),
      prices: downsample(candles, 160).map((c) => ({ t: c.time.toISOString(), p: c.close })),
      theses: views.thesesFor(instrumentId!).map((t) => ({ id: t.id, title: t.title, status: t.status })),
      evidence: found.map((e) => ({
        direction: e.direction,
        strength: e.strength,
        summary: e.summary,
        source: e.sourceUrl,
        at: e.seenAt.toISOString(),
      })),
      market: quote?.mid,
    }
    const latest = forecasts.at(-1)
    return {
      title: `${target.ticker} · my view`,
      notice: latest ? `${target.ticker}: you ${pct(latest.probability)}, market ${price(data.market)}` : `${target.ticker}: no forecast yet`,
      text: [
        `The trader's view of ${target.ticker} (${target.name}). Market now ${price(data.market)}.`,
        forecasts.length
          ? `Forecasts: ${forecasts.map((f) => `${pct(f.probability)} on ${asOf(f.createdAt)} (market ${price(f.marketPrice)})`).join("; ")}.`
          : "No forecasts by the trader yet.",
        deskHistory(views.deskForecasts(instrumentId!)),
        data.theses.length ? `In theses: ${data.theses.map((t) => `${t.title} (${t.id}, ${t.status})`).join("; ")}.` : "Not in any thesis.",
        found.length ? `Evidence:\n${found.map(evidenceLine).join("\n")}` : "No evidence recorded.",
      ].join("\n"),
      data,
    }
  },
}

/** The latest in full, so it can be worked out again; older ones in a line. */
export function deskHistory(forecasts: DeskForecast[]) {
  if (!forecasts.length) return "The desk has made no forecast on it."
  const line = (f: DeskForecast) => `${asOf(f.createdAt)}: own view ${f.own === undefined ? "not kept" : pct(f.own)}, recorded ${pct(f.probability)}, market then ${price(f.marketPrice)}`
  const last = forecasts.at(-1)!
  return [
    `The desk's latest forecast, ${line(last)}. Why: ${last.rationale}${last.because ? ` Moved by: ${last.because}.` : ""} How it was worked out: ${last.method ?? "not kept"}.`,
    ...(forecasts.length > 1 ? [`Earlier: ${forecasts.slice(-9, -1).map(line).join("; ")}.`] : []),
    "An old forecast is not evidence: what it rested on may have changed.",
  ].join("\n")
}

export interface ThesisCardData {
  id: string
  title: string
  statement: string
  horizon?: string
  kill?: string
  status: string
  notes: string
  file: string
  markets: { ticker: string; name: string; you?: number; market?: number }[]
  claims: { id: string; text: string; ticker?: string; parentId?: string; for: number; against: number }[]
}

export interface ThesisListData {
  theses: { id: string; title: string; status: string; claims: number; markets: number }[]
  dir: string
}

export const thesis: Fn<ThesisCardData | ThesisListData> = {
  name: "thesis",
  title: "Thesis",
  usage: "[name | new <title> | <statement> | close <name>]",
  description: "Your theses: list them, open one, start one on the market in focus, or close one",
  instrument: "none",
  tool: { name: "thesis_get", description: "One of the trader's theses by id or title, with claims, linked markets and evidence counts; or all theses when no id is given." },
  async run({ args }, world) {
    const views = world.views
    const [first, ...rest] = args
    if (!first) {
      const list = views.theses()
      return {
        title: "Theses",
        notice: `${list.length} theses`,
        text: list.length
          ? `The trader's theses:\n${list.map((t) => `${t.id} [${t.status}] ${t.title}: ${t.statement}`).join("\n")}`
          : "The trader has no theses yet.",
        data: {
          theses: list.map((t) => ({ id: t.id, title: t.title, status: t.status, claims: t.claims.length, markets: t.markets.length })),
          dir: views.dir,
        },
      }
    }
    if (first === "close") {
      const closed = views.setStatus(rest.join(" "), "closed")
      return card(world, closed, `Closed ${closed.title}`)
    }
    if (first === "new") {
      const [title, statement] = rest.join(" ").split("|").map((s) => s.trim())
      if (!title || !statement) throw new FnError("Use /thesis new <title> | <statement>")
      const created = views.createThesis({ title, statement })
      return card(world, created, `New thesis ${created.title}`)
    }
    const found = views.thesis(args.join(" "))
    if (!found) throw new FnError(`No thesis called “${args.join(" ")}”. List them with /thesis`)
    return card(world, found)
  },
}

async function card(world: Parameters<Fn["run"]>[1], thesis: Thesis, notice?: string) {
  const views = world.views
  const evidence = views.evidence({ thesisId: thesis.id })
  const markets = await Promise.all(
    thesis.markets.map(async (target) => {
      const described = await views.describe(target)
      const quote = target.startsWith("user:") ? undefined : await world.quote(target).catch(() => undefined)
      return { ticker: described.ticker, name: described.name, you: views.forecasts(target).at(-1)?.probability, market: quote?.mid }
    }),
  )
  const claims = await Promise.all(
    thesis.claims.map(async (c) => ({
      id: c.id,
      text: c.text,
      ticker: c.target ? (await views.describe(c.target)).ticker : undefined,
      parentId: c.parentId,
      for: evidence.filter((e) => e.claimId === c.id && e.direction === "for").length,
      against: evidence.filter((e) => e.claimId === c.id && e.direction === "against").length,
    })),
  )
  const data: ThesisCardData = {
    id: thesis.id,
    title: thesis.title,
    statement: thesis.statement,
    horizon: thesis.horizon,
    kill: thesis.kill,
    status: thesis.status,
    notes: thesis.notes,
    file: thesis.file,
    markets,
    claims,
  }
  return {
    title: thesis.title,
    notice: notice ?? `Thesis ${thesis.title}`,
    text: [
      `Thesis ${thesis.id} [${thesis.status}]: ${thesis.title}. ${thesis.statement}`,
      thesis.horizon ? `Horizon: ${thesis.horizon}.` : "",
      thesis.kill ? `Kill criteria: ${thesis.kill}.` : "",
      markets.length
        ? `Markets: ${markets.map((m) => `${m.ticker} market ${price(m.market)}${m.you !== undefined ? `, trader ${pct(m.you)}` : ""}`).join("; ")}.`
        : "No linked markets.",
      claims.length
        ? `Claims:\n${claims.map((c) => `- ${c.id}: ${c.text}${c.ticker ? ` (${c.ticker})` : ""} — evidence ${c.for} for, ${c.against} against`).join("\n")}`
        : "No claims yet.",
      thesis.notes ? `Notes: ${thesis.notes}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    data,
  }
}

export const claim: Fn<ThesisCardData> = {
  name: "claim",
  title: "Add claim",
  usage: "<thesis> <claim text> [ticker]",
  description: "Add a claim to a thesis, optionally tied to a market",
  instrument: "none",
  async run({ args }, world) {
    const [id, ...rest] = args
    const found = id ? world.views.thesis(id) : undefined
    if (!found) throw new FnError("Use /claim <thesis> <claim text> [ticker]; list theses with /thesis")
    const last = rest.at(-1)
    const target = last ? world.views.target(last) : undefined
    const text = (target ? rest.slice(0, -1) : rest).join(" ")
    if (!text) throw new FnError("Write the claim after the thesis name")
    world.views.addClaim(found.id, { text, target })
    return card(world, world.views.thesis(found.id)!, `Claim added to ${found.title}`)
  },
}

export interface EvidenceData {
  scope: string
  items: { id: number; direction: string; strength: string; summary: string; quote?: string; source?: string; claimId?: string; addedBy: string; at: string }[]
}

export const evidence: Fn<EvidenceData> = {
  name: "evidence",
  title: "Evidence",
  usage: "<thesis | claim> | add <claim> for|against <summary> [url]",
  description: "Evidence for and against a thesis or claim; add your own",
  instrument: "none",
  tool: {
    name: "evidence_list",
    description: "Evidence recorded for a thesis (saved or forming, by id or title) or a claim id (e.g. wet-january/c1): direction, strength, summary, quote, link and date.",
  },
  async run({ args }, world) {
    const views = world.views
    if (args[0] === "add") {
      const [, claimId, direction, ...rest] = args
      if (!claimId || (direction !== "for" && direction !== "against")) throw new FnError("Use /evidence add <claim> for|against <summary> [url]")
      const url = rest.at(-1)?.startsWith("http") ? rest.at(-1) : undefined
      const summary = (url ? rest.slice(0, -1) : rest).join(" ")
      if (!summary) throw new FnError("Say what the evidence is after for/against")
      views.addEvidence({ claimId, direction, strength: "medium", summary, sourceUrl: url, sourceKind: url ? "web" : "note", addedBy: "trader" })
      return list(views, { claimId }, claimId, `Evidence added to ${claimId}`)
    }
    const scope = args.join(" ")
    if (!scope) throw new FnError("Use /evidence <thesis or claim>")
    if (scope.includes("/")) return list(views, { claimId: scope }, scope)
    const found = views.thesis(scope)
    const draft = found ? undefined : views.drafts({}).find((d) => d.id === scope || d.title.toLowerCase() === scope.toLowerCase())
    if (draft) return list(views, { draftId: draft.id }, draft.title)
    if (!found) throw new FnError(`No thesis or claim called “${scope}”`)
    return list(views, { thesisId: found.id }, found.title)
  },
}

/** A saved fact as a later chat reads it: with its words, link and date, so it can be checked and quoted again. */
const evidenceLine = (e: Evidence) =>
  `- [${e.direction}, ${e.strength}${e.sourceRank ? `, ${e.sourceRank} source` : ""}] ${e.summary}${e.quote ? ` — quote: "${e.quote}"` : ""}${e.sourceUrl ? ` (${e.sourceUrl})` : " (no link)"}, seen ${asOf(e.seenAt)} by ${e.addedBy}`

function list(views: Parameters<Fn["run"]>[1]["views"], filter: { thesisId?: string; claimId?: string; draftId?: string }, scope: string, notice?: string) {
  const items = views.evidence(filter)
  return {
    title: `Evidence · ${scope}`,
    notice: notice ?? `${items.length} evidence items for ${scope}`,
    text: items.length
      ? `Evidence for ${scope}:\n${items.map(evidenceLine).join("\n")}`
      : `No evidence for ${scope} yet.`,
    data: {
      scope,
      items: items.map((e) => ({
        id: e.id,
        direction: e.direction,
        strength: e.strength,
        summary: e.summary,
        quote: e.quote,
        source: e.sourceUrl,
        claimId: e.claimId,
        addedBy: e.addedBy,
        at: e.seenAt.toISOString(),
      })),
    },
  }
}

export interface EventData {
  events: { ticker: string; title: string; rule: string; resolveBy?: string; outcome?: string }[]
  changed?: string
}

export const custom: Fn<EventData> = {
  name: "custom",
  title: "Your own events",
  usage: "[new <title> | <rule> | resolve <ticker> yes|no]",
  description: "Events that are not on any venue: create one to forecast it, resolve it when you know",
  instrument: "none",
  async run({ args }, world) {
    const views = world.views
    const [action, ...rest] = args
    const output = (changed?: string) => {
      const events = views.userEvents()
      return {
        title: "Your events",
        notice: changed ?? `${events.length} events`,
        text: events.length
          ? events.map((e) => `${e.ticker}: ${e.title}. Rule: ${e.rule}.${e.outcome ? ` Resolved ${e.outcome.toUpperCase()}.` : ""}`).join("\n")
          : "No events of your own yet.",
        data: {
          events: events.map((e) => ({ ticker: e.ticker, title: e.title, rule: e.rule, resolveBy: e.resolveBy?.toISOString(), outcome: e.outcome })),
          changed,
        },
      }
    }
    if (!action) return output()
    if (action === "new") {
      const [title, rule] = rest.join(" ").split("|").map((s) => s.trim())
      if (!title || !rule) throw new FnError("Use /custom new <title> | <how it resolves>")
      const created = views.createEvent({ title, rule })
      return output(`New event ${created.ticker}`)
    }
    if (action === "resolve") {
      const [ticker, outcome] = rest
      if (!ticker || (outcome !== "yes" && outcome !== "no")) throw new FnError("Use /custom resolve <ticker> yes|no")
      const resolved = views.resolveEvent(ticker, outcome)
      return output(`${resolved.ticker} resolved ${outcome.toUpperCase()}`)
    }
    throw new FnError("Use /custom, /custom new <title> | <rule>, or /custom resolve <ticker> yes|no")
  },
}

export interface RecordData {
  count: number
  pending: number
  brier?: number
  marketBrier?: number
  skill?: number
  recent: { ticker: string; probability: number; marketPrice?: number; outcome: number; brier: number }[]
}

export const record: Fn<RecordData> = {
  name: "record",
  title: "Track record",
  usage: "",
  description: "How your resolved forecasts scored, against the market price at the time",
  instrument: "none",
  tool: {
    name: "track_record",
    description: "The track record, the trader's and the desk's: Brier score (lower is better) against the market's price at the same moments, on resolved markets.",
  },
  async run(_input, world) {
    const result = await world.views.record()
    const recent = await Promise.all(
      result.scored.slice(-10).map(async (s) => ({
        ticker: (await world.views.describe(s.forecast.target)).ticker,
        probability: s.forecast.probability,
        marketPrice: s.forecast.marketPrice,
        outcome: s.outcome,
        brier: s.brier,
      })),
    )
    const fmt = (n?: number) => (n === undefined ? "—" : n.toFixed(3))
    const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined)
    return {
      title: "Track record",
      notice: result.scored.length ? `${result.scored.length} scored, skill vs market ${fmt(result.skill)}` : "No resolved forecasts yet",
      text: [
        result.markets.length
          ? `All forecasts, the one that stood when each market resolved: ${result.markets.length} resolved (${result.open} open), Brier ${fmt(mean(result.markets.map((m) => m.brier)))}, market ${fmt(mean(result.markets.flatMap((m) => m.marketBrier ?? [])))}, better than the market on ${result.beatMarket.better} of ${result.beatMarket.of}.${result.enough ? "" : " Too few to judge below 20."}`
          : `No forecast market has resolved yet; ${result.open} open.`,
        result.own.of
          ? `The desk's own view before blending with the price: Brier ${fmt(result.own.brier)} against the market's ${fmt(result.own.marketBrier)}, better on ${result.own.better} of ${result.own.of}.`
          : "",
        result.scored.length
          ? `The trader's own: track record over ${result.scored.length} resolved forecasts (${result.pending} still open): Brier ${fmt(result.brier)}, market Brier ${fmt(result.marketBrier)}, skill vs market ${fmt(result.skill)} (positive beats the market). Too few to judge below about 30.`
          : `None of the trader's own forecasts has resolved; ${result.pending} waiting on their events.`,
      ]
        .filter(Boolean)
        .join("\n"),
      data: { count: result.scored.length, pending: result.pending, brier: result.brier, marketBrier: result.marketBrier, skill: result.skill, recent },
    }
  },
}
