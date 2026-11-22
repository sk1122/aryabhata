import type { ResolvingCases, World } from "@aryabhata/world"
import { Effect, Option, Schema } from "effect"

/**
 * Resolving cases: plain cases worked out from a market's rules ("Raised 12.5bp, rounds up to 25:
 * Yes"), and the one clause of the rules that decides the market, quoted word for word. One cheap
 * model call per market, stored with a fingerprint of the rules, so a market is worked out again only
 * when the venue changes its rules. A clause that is not found in the rules as written is dropped, and
 * the card then shows the whole rules text instead.
 */

const Cases = Schema.Struct({
  cases: Schema.Array(Schema.Struct({ case: Schema.String, resolves: Schema.Literals(["yes", "no"]) })),
  clause: Schema.optional(Schema.NullOr(Schema.String)),
})
const decodeCases = Schema.decodeUnknownOption(Schema.fromJsonString(Cases))

export type Generate = (prompt: string) => Effect.Effect<string, unknown>

/** The rules text a market's cases are worked out from: the event's rule and the market's description. */
export async function rulesOf(world: World, eventId: string) {
  const event = await world.event(eventId)
  const first = event.instrumentIds[0] ? await world.instrument(event.instrumentIds[0]) : undefined
  const description = typeof first?.terms.description === "string" ? first.terms.description : ""
  // The venue often repeats the rule in the description; keep each text once.
  return [...new Set([event.resolutionRule, description].map((part) => part.trim()).filter(Boolean))].join("\n\n")
}

/** The question a market's Yes answers. Markets in a group share their rules, so the question says which one this is. */
async function questionOf(world: World, eventId: string) {
  const event = await world.event(eventId)
  const first = event.instrumentIds[0] ? await world.instrument(event.instrumentIds[0]) : undefined
  return String(first?.terms.question ?? event.title)
}

export function fingerprint(rules: string) {
  return new Bun.CryptoHasher("sha256").update(rules).digest("hex")
}

/** Whether a clause appears in the rules as written, ignoring only spacing and quote style. */
export function verbatim(rules: string, clause: string) {
  const plain = (text: string) => text.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().toLowerCase()
  const wanted = plain(clause).replace(/^["']|["']$/g, "")
  return wanted.length >= 12 && plain(rules).includes(wanted)
}

/** The stored cases for the market's current rules, working them out first when they are missing or stale. */
export const ensureCases = Effect.fn("ensureCases")(function* (world: World, generate: Generate, eventId: string) {
  const rules = yield* Effect.promise(() => rulesOf(world, eventId))
  if (!rules.trim()) return undefined
  const print = fingerprint(rules)
  const stored = world.research.cases(eventId)
  if (stored?.fingerprint === print) return stored
  const text = yield* generate(prompt(yield* Effect.promise(() => questionOf(world, eventId)), rules))
  const parsed = decodeCases(text.replace(/^```(?:json)?\s*|\s*```$/g, ""))
  if (Option.isNone(parsed)) return stored
  const clause = parsed.value.clause && verbatim(rules, parsed.value.clause) ? parsed.value.clause : undefined
  world.research.saveCases(eventId, { fingerprint: print, cases: parsed.value.cases.slice(0, 6), clause })
  return world.research.cases(eventId) satisfies ResolvingCases | undefined
})

function prompt(question: string, rules: string) {
  return [
    "You read a prediction market's resolution rules and list how THIS market resolves.",
    `This market's question: "${question}". It resolves Yes exactly when the answer to that question is yes.`,
    "The rules may be shared by several related markets (brackets or options); apply them to this market's question only.",
    "Return only JSON, no prose: {\"cases\": [{\"case\": string, \"resolves\": \"yes\" | \"no\"}], \"clause\": string | null}.",
    "- cases: 3 to 6 short, concrete outcomes a trader might wonder about, especially edge cases the rules settle",
    "  (rounding, timing, partial events, cancellations), and for each whether THIS market resolves yes or no.",
    "  Each case under 45 characters. Include at least one case that resolves no.",
    "- clause: the single sentence of the rules that decides this market's Yes, copied exactly, character for character.",
    "  null when no single sentence does (common when the rules are shared by several markets).",
    "Rules:",
    rules,
  ].join("\n")
}
