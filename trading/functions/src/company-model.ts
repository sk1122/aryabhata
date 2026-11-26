/**
 * Changing and reading a company's stored model. The desk applies forecast changes itself; each is a new
 * version that can be undone. Values the trader set are theirs: the desk cannot change them unless the
 * trader asks.
 */

import type { World } from "@aryabhata/world"
import type { Company } from "./company"
import { FnError } from "./fn"
import {
  type Assumptions,
  assumptionLabel,
  type Change,
  type Context,
  type Fact,
  forecastQuarters,
  modelData,
  type ModelRow,
  OTHER,
  outputs,
  PACK_LABEL,
  type Pack,
  packOf,
  problems,
  quarterKeys,
  quarterLabel,
  requirementsOf,
  show,
  VALUATION,
  type Version,
} from "./model"
import { definitionOf, PACK_IDS } from "./packs"
import { multipleText } from "./packs/shared"
import type { Period } from "./statements"

export const versionsOf = (world: World, ticker: string) => world.models.versions(ticker) as Version[]

/** The pack, and the segment facts, a company's model is built with. */
export function contextOf(world: World, company: Company): Context {
  return { facts: world.models.facts(company.ticker), pack: packOf(company.ticker, world.models.pack(company.ticker), company.sic) }
}

export function changeModel(
  world: World,
  company: Company,
  input: {
    changes: Change[]
    /** Why the model is changing, for the log. */
    reason: string
    /** The trader stated these values: they become theirs. */
    trader?: boolean
    /** Hands the trader's values back to the desk, as "2026-11.revenue_growth_pct". Only on their word. */
    release?: string[]
    /** Chooses the pack the company is forecast with. */
    pack?: Pack
  },
  now = new Date(),
) {
  const versions = versionsOf(world, company.ticker)
  const current = versions.at(-1)?.assumptions ?? {}
  const release = input.release ?? []
  const context = contextOf(world, company)
  const pack = input.pack
  if (pack !== undefined && !PACK_IDS.includes(pack)) throw new FnError(`Unknown pack ${pack}: the packs are ${PACK_IDS.join(", ")}`)
  const packChanged = pack !== undefined && pack !== context.pack
  if (!input.changes.length && !release.length && !packChanged) throw new FnError("give at least one change")
  const next: Context = { facts: context.facts, pack: pack ?? context.pack }
  const wrong = problems(company, input.changes, next)
  if (wrong.length) throw new FnError(`Nothing was changed:\n${wrong.join("\n")}`)

  const assumptions: Assumptions = structuredClone(current)
  for (const name of release) {
    const [quarter, driver] = name.split(".") as [string, string]
    const held = assumptions[quarter]?.[driver]
    if (!held) throw new FnError(`${name} has no value to release`)
    held.by = "desk"
  }
  const kept: string[] = []
  const moved = input.changes.flatMap((change) => {
    const held = assumptions[change.quarter]?.[change.driver]
    if (held?.by === "trader" && !input.trader) {
      kept.push(`${nameOf(change)} stays at the trader's ${held.base}; your ${change.base} was not applied`)
      return []
    }
    ;(assumptions[change.quarter] ??= {})[change.driver] = {
      low: change.low,
      base: change.base,
      high: change.high,
      why: change.why.trim(),
      source: change.source?.trim() || undefined,
      by: input.trader ? "trader" : "desk",
      at: now.toISOString(),
    }
    return [`${nameOf(change)} ${held ? `${held.base} → ` : ""}${change.base}`]
  })
  if (!moved.length && !release.length && !packChanged) return { saved: false as const, version: versions.at(-1)?.version ?? 0, moved, kept, effects: [] }

  const after = outputs(company, assumptions, next)
  const effects = effectsOf(company, outputs(company, current, context), after)
  const described = [
    ...moved,
    ...release.map((name) => `released ${name}`),
    ...(pack && packChanged ? [`model pack ${PACK_LABEL[pack]}`] : []),
  ]
  if (pack && packChanged) world.models.setPack(company.ticker, pack)
  const version = world.models.save(company.ticker, {
    author: input.trader ? "trader" : "desk",
    summary: `${input.reason.trim()}: ${described.slice(0, 4).join("; ")}${described.length > 4 ? `; ${described.length - 4} more` : ""}`,
    assumptions,
    outputs: after,
  })
  return { saved: true as const, version, moved: described, kept, effects }
}

/** What a change is called in the log: a quarter's assumption, or a valuation multiple with no quarter. */
function nameOf(change: Change) {
  if (change.quarter === VALUATION) return assumptionLabel(change.driver)
  return `${quarterLabel(change.quarter)} ${assumptionLabel(change.driver).toLowerCase()}`
}

/**
 * Brings back the assumptions from before the last change. Undoing again goes one change further back.
 * With `since`, everything saved from that moment on is undone together: the desk can answer one message with
 * several versions, and undoing the answer means all of them.
 */
export function undoModel(world: World, company: Company, since?: number) {
  const versions = versionsOf(world, company.ticker)
  const stored = world.models.versions(company.ticker)
  const current = stored.at(-1)
  const from = current && (current.restored ?? current.version)
  if (!current || !from) throw new FnError("There is no change to undo")
  const target = since === undefined ? from - 1 : (versions.findLast((v) => Date.parse(v.at) < since)?.version ?? 0)
  if (target === current.version) throw new FnError("There is no change to undo")
  const context = contextOf(world, company)
  const assumptions = versions.find((v) => v.version === target)?.assumptions ?? {}
  const effects = effectsOf(company, outputs(company, versions.at(-1)!.assumptions, context), outputs(company, assumptions, context))
  const version = world.models.save(company.ticker, {
    author: "undo",
    summary: target ? `Undone: back to version ${target}` : "Undone: back to no assumptions",
    assumptions,
    outputs: outputs(company, assumptions, context),
    restored: target,
  })
  return { version, restored: target, effects }
}

/** The headline figures that moved, before and after. */
function effectsOf(company: Company, before: ReturnType<typeof outputs>, after: ReturnType<typeof outputs>) {
  return forecastQuarters(company).flatMap((quarter) =>
    (
      [
        ["revenue", "revenue", "bn"],
        ["eps", "GAAP EPS", "eps"],
        ["free_cash_flow", "free cash flow", "bn"],
      ] as const
    ).flatMap(([row, name, unit]) => {
      const was = show(before[quarter]?.[row], unit)
      const now = show(after[quarter]?.[row], unit)
      return was === now ? [] : [`${quarterLabel(quarter)} ${name} ${was || "none"} → ${now || "none"}`]
    }),
  )
}

/** The model as the desk reads it: the pack, the figures, each assumption with its reason, then the record. */
export function modelText(world: World, company: Company) {
  const versions = versionsOf(world, company.ticker)
  const context = contextOf(world, company)
  const data = modelData(company, versions, context)
  const columns = data.quarters.columns
  const from = Math.max(0, columns.findIndex((c) => c.forecast) - 5)
  const cells = (row: ModelRow) => row.cells.slice(from).map((c) => `${show(c.v, row.unit, row.key)}${c.basis === "yours" ? " (trader's)" : ""}`).join(" | ")
  const table = (rows: ModelRow[]) =>
    rows.flatMap((row, i) => [...(row.section && row.section !== rows[i - 1]?.section ? [row.section] : []), `${row.label} | ${cells(row)}`])
  const head = `| ${columns.slice(from).map((c) => `${c.label}${c.forecast ? " forecast" : ""}`).join(" | ")}`
  const assumptions = versions.at(-1)?.assumptions ?? {}
  const requirements = requirementsOf(data.pack)
  const def = definitionOf(data.pack)
  const segments = [...new Set(context.facts?.map((f) => f.segment) ?? [])]
  const segmentLines =
    segments.length
      ? [`Segment revenue recorded with model_facts: ${segments.join(", ")}. Set each one's growth as segment:<name>, and segment:${OTHER} for what is left; revenue is then their sum and revenue_growth_pct is not needed.`]
      : def.segments
        ? ["Record the company's segment revenue with model_facts (the last five quarters, from its results releases), then set segment growth."]
        : []
  const v = data.valuation
  return [
    `Model of ${company.name} (${company.ticker}), version ${data.version}. Money in billions of dollars, EPS in dollars. The page shows the trader this model.`,
    `Pack: ${data.packLabel}. ${def.about}`,
    `Forecast quarters (use these names): ${data.forecast.join(", ")}.`,
    `This pack requires: ${requirements.required.join(", ")}. Optional, or a default when absent: ${requirements.optional.join(", ")}.`,
    ...(def.valuation.length ? [`Valuation multiples: ${def.valuation.map((m) => `${m.multiple.driver} (${m.multiple.label})`).join(", ")}.`] : []),
    ...segmentLines,
    ...company.notes,
    head,
    ...table(data.quarters.summary),
    "",
    "Assumptions, with the reported history of each:",
    head,
    ...table(data.quarters.drivers),
    "",
    "Schedules, with the reported history of each: a closing is the opening plus the flows in, less the flows out (capital spending, depreciation and dividends are shown as amounts):",
    head,
    ...table(data.quarters.schedules),
    "",
    ...[...data.forecast, VALUATION].flatMap((quarter) =>
      Object.entries(assumptions[quarter] ?? {}).map(
        ([key, d]) => `${quarter} ${key} = ${d.base} (${d.low} to ${d.high}), ${d.by === "trader" ? "TRADER'S, do not change unless they ask" : "yours"}: ${d.why}${d.source ? ` [${d.source}]` : ""}`,
      ),
    ),
    ...(v.price !== undefined ? [`Valuation at a price of $${v.price}:`] : ["Valuation:"]),
    ...v.methods.map((m) => {
      const times = (n: number) => (m.multiple.unit === "bn" ? multipleText(n, "bn") : `${n}x`)
      return `${m.label} on ${m.basis}: multiple ${times(m.multiple.low)} to ${times(m.multiple.high)}, base ${times(m.multiple.base)} (set by ${m.multiple.by === "trader" ? "the trader" : "the desk"}: ${m.multiple.why}). $${Math.round(m.value.low * 100) / 100} to $${Math.round(m.value.high * 100) / 100} a share, base $${Math.round(m.value.base * 100) / 100}.`
    }),
    ...(v.missing ? [v.missing] : []),
    ...(data.version ? [] : [`No assumptions yet. To build the model give, for each forecast quarter, ${requirements.required.join(", ")}, and where the company reports them ${requirements.optional.join(", ")}.`]),
    ...data.warnings.map((w) => `Check: ${w}`),
    ...data.scores.map((s) => `Scored ${s.quarter} ${s.label}: forecast ${show(s.forecast, s.row === "eps" ? "eps" : "bn")}, reported ${show(s.actual, s.row === "eps" ? "eps" : "bn")}.`),
    data.log.length ? `Changes, newest first: ${data.log.slice(0, 6).map((l) => `v${l.version} ${l.at.slice(0, 10)} ${l.summary}`).join(" || ")}` : "",
  ]
    .filter((line, i, all) => line !== "" || all[i - 1] !== "")
    .join("\n")
}

/** A segment's reported revenue as the desk gives it: billions, its quarter, and the address it was read from. */
export interface FactInput {
  segment: string
  /** "2026-08" */
  quarter: string
  /** Billions of dollars. */
  value: number
  source: string
}

/**
 * Records reported segment revenue. Nothing is saved unless every entry is valid, and the segments of a quarter
 * may not add up to more than the revenue the company reported for it.
 */
export function recordFacts(world: World, company: Company, input: FactInput[]) {
  const reported = new Map(company.statements.quarters.map((p) => [quarterKeys(company)(p.end), p]))
  const facts: Fact[] = input.map((f) => ({ segment: f.segment.trim(), quarter: f.quarter.trim(), value: f.value * 1e9, source: f.source.trim() }))
  const wrong = facts.flatMap((fact) => factProblems(fact, reported))
  const merged = new Map(world.models.facts(company.ticker).map((f) => [`${f.quarter} ${f.segment}`, f] as const))
  for (const fact of facts) merged.set(`${fact.quarter} ${fact.segment}`, fact)
  const over = [...new Set(facts.map((f) => f.quarter))].flatMap((quarter) => {
    const revenue = reported.get(quarter)?.figures.revenue?.v
    const total = [...merged.values()].filter((f) => f.quarter === quarter).reduce((sum, f) => sum + f.value, 0)
    return revenue !== undefined && total > revenue * 1.005
      ? [`${quarter}: the segments add to ${(total / 1e9).toFixed(2)} billion, more than the ${(revenue / 1e9).toFixed(2)} billion revenue reported for it`]
      : []
  })
  if (wrong.length || over.length) throw new FnError(`Nothing was saved:\n${[...wrong, ...over].join("\n")}`)
  world.models.setFacts(company.ticker, facts)
  return { saved: facts.length }
}

function factProblems(fact: Fact, reported: Map<string, Period>): string[] {
  const name = `${fact.segment || "(no name)"} ${fact.quarter}`
  const url = URL.parse(fact.source)
  return [
    ...(reported.has(fact.quarter) ? [] : [`${fact.quarter} is not a reported quarter: ${[...reported.keys()].join(", ")}`]),
    ...(Number.isFinite(fact.value) && fact.value > 0 ? [] : [`${name}: the value must be above zero, in billions`]),
    ...(url && /^https?:$/.test(url.protocol) ? [] : [`${name}: give the address of the filing or release it was read from (http or https)`]),
    ...(fact.segment ? [] : [`${name}: give the segment's name`]),
    ...(fact.segment.length > 40 ? [`${name}: a segment's name is at most 40 characters`] : []),
    ...(fact.segment.toLowerCase() === OTHER.toLowerCase() ? [`${name}: "${OTHER}" is worked out from the segments, not recorded`] : []),
    ...(/[:.]/.test(fact.segment) ? [`${name}: a segment's name cannot contain ":" or "."`] : []),
  ]
}

/** The company itself as the desk reads it. */
export function companyText(company: Company) {
  return [
    `${company.name} (${company.ticker}${company.exchange ? `, ${company.exchange}` : ""}), CIK ${company.cik}${company.industry ? `, ${company.industry}` : ""}${company.fiscalYearEnd ? `, fiscal year ends ${company.fiscalYearEnd}` : ""}. Read ${company.readAt.slice(0, 16).replace("T", " ")} UTC.`,
    company.price ? `Price $${company.price.last} on ${company.price.on}, ${(company.price.change * 100).toFixed(1)}% on the day; 52 weeks $${company.price.low} to $${company.price.high}; one month ${(company.price.monthChange * 100).toFixed(1)}%.` : "",
    ...company.notes,
    ...company.dates.map((d) => `${d.on}: ${d.what}${d.note ? ` (${d.note})` : ""}`),
    company.consensus.length ? `Wall Street EPS (Zacks, read from Nasdaq; its basis can differ from both GAAP and the company's adjusted figure, so check guidance before comparing): ${company.consensus.slice(0, 4).map((c) => `${c.quarter} ${c.eps} (${c.analysts} analysts)`).join("; ")}.` : "",
    "Filings, newest first:",
    ...company.filings.slice(0, 15).map((f) => `${f.filed} ${f.form} ${f.what} ${f.url}`),
    company.news.length ? "Headlines (read the article before relying on one):" : "",
    ...company.news.slice(0, 10).map((n) => `${n.on.slice(0, 10)} ${n.title} ${n.url}`),
  ]
    .filter(Boolean)
    .join("\n")
}
