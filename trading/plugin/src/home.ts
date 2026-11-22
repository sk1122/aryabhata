import type { World } from "@aryabhata/world"
import { Effect } from "effect"
import type { Generate } from "./cases"

/**
 * Home's briefing ("since you were last here") and first run's starter questions. Each is one cheap
 * model call over facts gathered here; the model only phrases them. Results are kept in memory until
 * the facts change, so opening home again does not call the model again.
 */

const MOVE = 0.02
const cache = new Map<string, { facts: string; text: string }>()
/** The last result for a home or first run, served at once while a newer one is worked out. */
const latest = new Map<string, unknown>()

export const briefingKey = (sessionIDs: string[], since: Date) => `briefing|${sessionIDs.join(",")}|${since.getTime()}`
export const lastBriefing = (sessionIDs: string[], since: Date) => latest.get(briefingKey(sessionIDs, since)) as Briefing | null | undefined
export const lastStarters = () => latest.get("starters") as Starter[] | undefined

export interface Starter {
  question: string
  ticker: string
  market: string
  change24h: number
}

export interface Briefing {
  text: string
  sources: number
  writtenAt: string
}

/** What moved in a study's markets since a moment, and the evidence filed since then, in three sentences. */
/** Works out the briefing; any outcome, including none or a failure, is remembered so reads stop asking. */
export const briefing = (world: World, generate: Generate, sessionIDs: string[], since: Date) =>
  writeBriefing(world, generate, sessionIDs, since).pipe(Effect.tapError(() => Effect.sync(() => latest.set(briefingKey(sessionIDs, since), null))))

const writeBriefing = Effect.fn("briefing")(function* (world: World, generate: Generate, sessionIDs: string[], since: Date) {
  const events = [...new Set(sessionIDs.flatMap((id) => world.research.chatMarkets(id)).map((c) => c.eventId))]
  const moves = (yield* Effect.promise(() => Promise.all(events.map((eventId) => moveSince(world, eventId, since))))).flat()
  const filed = sessionIDs.flatMap((id) => world.views.evidence({ sessionID: id })).filter((e) => e.createdAt > since)
  if (moves.length === 0 && filed.length === 0) {
    latest.set(briefingKey(sessionIDs, since), null)
    return undefined
  }
  const facts = [
    ...moves.map((m) => `${m.question} moved from ${cents(m.from)} to ${cents(m.to)}.`),
    ...filed.slice(0, 8).map((e) => `Evidence (${e.direction}): ${e.summary}`),
  ].join("\n")
  const key = briefingKey(sessionIDs, since)
  const text = yield* cached(key, facts, generate, briefingPrompt(facts))
  const result = { text, sources: filed.length, writtenAt: new Date().toISOString() } satisfies Briefing
  latest.set(key, result)
  return result
})

/** Three questions built from the markets that moved most in the last day, each with its market. */
export const starters = (world: World, generate: Generate) =>
  writeStarters(world, generate).pipe(Effect.tapError(() => Effect.sync(() => latest.set("starters", []))))

const writeStarters = Effect.fn("starters")(function* (world: World, generate: Generate) {
  const movers = yield* Effect.promise(() => world.movers(3).catch(() => []))
  if (movers.length === 0) {
    latest.set("starters", [])
    return [] as Starter[]
  }
  const facts = movers.map((m) => `${question(m.instrument)} | ${m.change24h >= 0 ? "+" : ""}${(m.change24h * 100).toFixed(1)} points today`).join("\n")
  // With no model yet the movers are still real: each falls back to a plain question below.
  const text = yield* cached("starters", facts, generate, startersPrompt(facts)).pipe(Effect.orElseSucceed(() => ""))
  const lines = text.split("\n").map((l) => l.replace(/^[-*\d.\s]+/, "").trim()).filter(Boolean)
  const result: Starter[] = movers.map((m, i) => ({
    question: lines[i] ?? "Why did this market move today?",
    ticker: m.instrument.ticker,
    market: question(m.instrument),
    change24h: m.change24h,
  }))
  latest.set("starters", result)
  return result
})

const cached = Effect.fn("cached")(function* (key: string, facts: string, generate: Generate, prompt: string) {
  const hit = cache.get(key)
  if (hit?.facts === facts) return hit.text
  const text = (yield* generate(prompt)).trim()
  cache.set(key, { facts, text })
  return text
})

async function moveSince(world: World, eventId: string, since: Date) {
  const event = await world.event(eventId)
  const yes = event.instrumentIds.flatMap((id) => world.storedTicker(id) ?? []).find((i) => /^yes$/i.test(i.outcome ?? ""))
  if (!yes) return []
  const quote = world.storedQuote(yes.id)
  const to = quote?.mid ?? quote?.last
  const from = world.storedHistory(yes.id, { from: since, to: new Date() }, "1h")[0]?.close
  return to !== undefined && from !== undefined && Math.abs(to - from) >= MOVE ? [{ question: question(yes), from, to }] : []
}

function briefingPrompt(facts: string) {
  return [
    "Write a short briefing for a prediction-market trader returning to their desk.",
    "Three sentences at most, plain and specific. Use only the facts below; name each market as written.",
    "No advice, no greeting, no bullet points.",
    "Facts:",
    facts,
  ].join("\n")
}

function startersPrompt(facts: string) {
  return [
    "For each market below, write one short question a trader might ask a research desk about why it moved.",
    "One question per line, in the same order, each under 60 characters. No numbering, no other text.",
    "Markets:",
    facts,
  ].join("\n")
}

const question = (instrument: { name: string; terms: Record<string, unknown> }) =>
  String(instrument.terms.question ?? instrument.name.replace(/\s+—\s+[^—]+$/, ""))
const cents = (p: number) => `${(p * 100).toFixed(1)}¢`
