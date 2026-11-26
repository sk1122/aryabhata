import type { World } from "@aryabhata/world"
import { killText } from "./cards"
import { readCompany } from "./company"
import { contextOf, versionsOf } from "./company-model"
import { placeholderEnd, search } from "./functions"
import { modelData } from "./model"

/**
 * What the left-column pages show: a thesis, Portfolio's Holdings and Record views. Plain JSON
 * (dates as ISO strings). Home's briefing and first run's starter questions need a model call, so the
 * plugin adds those itself.
 */

export type Page = "thesis" | "holdings" | "record" | "company"

export async function readPage(world: World, input: { page: Page; id?: string }) {
  if (input.page === "company") return companyPage(world, input.id ?? "")
  if (input.page === "thesis") return thesisPage(world, input.id ?? "")
  if (input.page === "holdings") return holdings(world)
  return record(world)
}

/** A company: what is known about it, its model, and the open markets that name it. */
async function companyPage(world: World, ticker: string) {
  const company = await readCompany(ticker)
  // Markets are extra here: the page still draws when the venue cannot be reached.
  const markets = await search
    .run({ args: company.shortName.split(" ") }, world)
    .then((found) => found.data.groups.filter((g) => g.title.toLowerCase().includes(company.shortName.split(" ")[0]!.toLowerCase())))
    .catch(() => [])
  const held = new Set(world.paper.held().map((p) => p.instrumentId))
  const { statements, ...profile } = company
  return {
    page: "company" as const,
    company: profile,
    model: modelData(company, versionsOf(world, company.ticker), contextOf(world, company)),
    markets: await Promise.all(
      markets.map(async (group) => ({
        title: group.title,
        rows: await Promise.all(
          group.rows
            .filter((r) => r.active)
            .slice(0, 6)
            .map(async (r) => {
              const instrumentId = world.resolve(r.ticker)
              return {
                ticker: r.ticker,
                label: r.label,
                yes: r.mid,
                move: instrumentId ? await weekChange(world, instrumentId, r.mid) : undefined,
                holds: instrumentId !== undefined && held.has(instrumentId),
              }
            }),
        ),
      })),
    ),
  }
}

/** How far the Yes price has moved in a week. Absent when the venue's history cannot be read. */
async function weekChange(world: World, instrumentId: string, now?: number) {
  if (now === undefined) return undefined
  const to = new Date()
  const read = await Promise.all([world.instrument(instrumentId), world.history(instrumentId, { from: new Date(to.getTime() - 7 * 86_400_000), to }, "1h")]).catch(() => undefined)
  if (!read) return undefined
  const [instrument, candles] = read
  // A new market's opening 50 cents is a placeholder, not a price it moved from.
  const from = placeholderEnd(instrument.terms, candles) ?? candles[0]
  return from && now - from.close
}

async function thesisPage(world: World, id: string) {
  const thesis = world.views.thesis(id)
  if (!thesis) return { page: "thesis" as const, missing: id }
  const pnl = await world.paper.thesisPnl(thesis.id)
  const positions = await world.paper.positions()
  const resting = world.paper.resting()
  const markets = thesis.markets.map((instrumentId) => {
    const listed = world.storedTicker(instrumentId)
    const quote = world.storedQuote(instrumentId)
    const forecast = world.views.forecastOf(instrumentId)
    const position = positions.find((p) => p.instrumentId === instrumentId && !p.settled)
    return {
      instrumentId,
      eventId: listed?.eventId ?? undefined,
      ticker: listed?.ticker,
      question: listed ? String(listed.terms.question ?? listed.name) : instrumentId,
      yes: quote?.mid ?? quote?.last,
      forecast: forecast && { probability: forecast.probability, by: forecast.by },
      position: position && { shares: position.shares, avgCost: position.avgCost, pnl: position.pnl },
      orders: resting.filter((o) => o.instrumentId === instrumentId).map((o) => ({ id: o.id, side: o.side, shares: o.shares, limitPrice: o.limitPrice })),
    }
  })
  const trades = world.paper
    .orders()
    .filter((o) => o.thesis_id === thesis.id)
    .toReversed()
    .map((o) => ({ side: o.side, shares: o.shares, price: o.avg_price, ticker: world.storedTicker(o.instrument_id)?.ticker, at: new Date(o.created_at).toISOString() }))
  return {
    page: "thesis" as const,
    thesis: {
      id: thesis.id,
      title: thesis.title,
      status: thesis.status,
      kill: thesis.kill ? killText(thesis.kill) : undefined,
      horizon: thesis.horizon,
      body: thesis.notes,
      file: thesis.file,
      createdAt: thesis.createdAt.toISOString(),
      updatedAt: thesis.updatedAt.toISOString(),
      outcome: thesis.outcome,
    },
    pnl,
    markets,
    trades,
  }
}

async function holdings(world: World) {
  const book = await world.paper.book()
  const measure = await world.paper.measure(book)
  const theses = new Map(world.views.theses().map((t) => [t.id, t.title]))
  const rows = [
    ...book.positions
      .filter((p) => !p.settled)
      .map((p) => ({
        kind: "position" as const,
        ticker: p.ticker,
        question: questionOf(world, p.instrumentId),
        shares: p.shares,
        side: outcomeOf(world, p.instrumentId),
        avgCost: p.avgCost,
        now: p.mark,
        pnl: p.pnl,
        thesis: p.thesisIds.map((id) => theses.get(id) ?? id)[0],
      })),
    ...world.paper.resting().map((o) => ({
      kind: "order" as const,
      id: o.id,
      ticker: world.storedTicker(o.instrumentId)?.ticker,
      question: questionOf(world, o.instrumentId),
      shares: o.shares,
      side: outcomeOf(world, o.instrumentId),
      action: o.side,
      limitPrice: o.limitPrice,
      now: world.storedQuote(o.instrumentId)?.mid,
      thesis: o.thesisId ? (theses.get(o.thesisId) ?? o.thesisId) : undefined,
    })),
  ]
  const markets = (await world.paper.pnlByMarket())
    .toSorted((a, b) => b.lastAt - a.lastAt)
    .map((m) => ({
      ticker: world.storedTicker(m.instrumentId)?.ticker,
      question: questionOf(world, m.instrumentId),
      side: outcomeOf(world, m.instrumentId),
      status: m.status,
      payout: m.payout,
      open: m.open,
      realised: m.realised,
      total: m.open === undefined ? undefined : m.open + m.realised,
      trades: m.trades,
    }))
  return {
    page: "holdings" as const,
    account: "paper" as const,
    value: book.equity,
    cash: book.cash,
    today: book.equity - book.dayStartEquity,
    sinceStart: book.pnl,
    open: markets.reduce((sum, m) => sum + (m.open ?? 0), 0),
    realised: markets.reduce((sum, m) => sum + m.realised, 0),
    limits: measure,
    rows,
    markets,
  }
}

async function record(world: World) {
  const record = await world.views.record()
  const resolved = await Promise.all(
    world.views
      .theses()
      .filter((t) => t.outcome)
      .map(async (t) => {
        const pnl = await world.paper.thesisPnl(t.id)
        return {
          id: t.id,
          title: t.title,
          outcome: t.outcome,
          pnl: pnl.open + pnl.realised,
          held: t.status !== "closed",
          closedAt: t.status === "closed" ? t.updatedAt.toISOString() : undefined,
          killTriggeredAt: t.killTriggeredAt?.toISOString(),
        }
      }),
  )
  return {
    page: "record" as const,
    forecast: {
      beatMarket: record.beatMarket,
      brier: mean(record.markets.map((m) => m.brier)),
      marketBrier: mean(record.markets.flatMap((m) => (m.marketBrier === undefined ? [] : [m.marketBrier]))),
      resolved: record.markets.length,
      enough: record.enough,
      bands: record.bands,
      overrides: record.overrides,
    },
    entries: world.paper.entries(),
    theses: { resolved, of: world.views.theses().length },
  }
}

function questionOf(world: World, instrumentId: string) {
  const listed = world.storedTicker(instrumentId)
  return listed ? String(listed.terms.question ?? listed.name) : instrumentId
}

function outcomeOf(world: World, instrumentId: string) {
  return world.storedTicker(instrumentId)?.outcome ?? undefined
}

function mean(values: number[]) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined
}
