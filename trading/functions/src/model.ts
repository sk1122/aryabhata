/**
 * The company model engine. History is what the company reported; the forecast is code applied to a few
 * assumptions per quarter, each with a range, a reason and who set it. Each pack (see ./packs) says which
 * assumptions it has and how they become figures; this file does everything that is the same for every pack.
 * Nothing here asks a model for a number it can calculate, and the same reported figures and assumptions always
 * give the same table.
 */

import type { Company } from "./company"
import { definitionOf, PACK_IDS, PACK_LABEL, PACK_LIST, PACKS } from "./packs"
import { amount, has, money, multipleText, pct, SEGMENT, show } from "./packs/shared"
import type { Applied, DriverDefinition, PackDefinition, Spec, Unit, Values, Latest } from "./packs/types"
import type { Figure, Kind, Period } from "./statements"
import { LINES, LINE_KEYS } from "./statements"

export { PACK_IDS, PACK_LABEL, SEGMENT, show }
export type { Unit, Values }

export const FORECAST_QUARTERS = 4

export type Pack = string

/** The companies that get a pack from their ticker or SIC code unless a pack was chosen for them. */
export function packOf(ticker: string, chosen?: Pack, sic?: number): Pack {
  if (chosen && Object.hasOwn(PACKS, chosen)) return chosen
  const listed = PACK_LIST.find((pack) => pack.tickers.includes(ticker))
  if (listed) return listed.id
  const bySic = sic === undefined ? undefined : PACK_LIST.find((pack) => pack.sic.some(([low, high]) => sic >= low && sic <= high))
  return bySic?.id ?? "general"
}

/** The first pack that has an assumption by this name. A name used by several packs has the same unit and label. */
function driverOf(name: string): DriverDefinition | undefined {
  return PACK_LIST.map((pack) => pack.drivers[name]).find((driver) => driver !== undefined)
}

/** Every assumption any pack has, in pack order. */
export const DRIVER_KEYS = [...new Set(PACK_LIST.flatMap((pack) => Object.keys(pack.drivers)))]
export const isDriver = (key: string) => driverOf(key) !== undefined

/** The valuation multiple by its driver name, from whichever pack has it. */
function multipleOf(name: string) {
  return PACK_LIST.flatMap((pack) => pack.valuation.map((method) => method.multiple)).find((multiple) => multiple.driver === name)
}

/** The assumptions a pack needs, and those it may leave out (a default applies to the second list). */
export function requirementsOf(pack: Pack) {
  const drivers = definitionOf(pack).drivers
  const keys = Object.keys(drivers)
  return {
    required: keys.filter((key) => drivers[key]!.need === "required"),
    optional: keys.filter((key) => {
      const need = drivers[key]!.need
      return need === "optional" || typeof need === "number"
    }),
  }
}

export const OTHER = "Other"

/** The valuation multiples, stored under the pseudo-quarter "valuation". */
export const VALUATION = "valuation"

export interface Driver {
  low: number
  base: number
  high: number
  why: string
  source?: string
  by: "desk" | "trader"
  at: string
}

/** Assumptions by forecast quarter ("2026-11"), and the valuation multiples under "valuation". */
export type Assumptions = Record<string, Record<string, Driver>>

export interface Change {
  quarter: string
  driver: string
  low: number
  base: number
  high: number
  why: string
  source?: string
}

export interface Version {
  version: number
  at: string
  author: "desk" | "trader" | "undo"
  summary: string
  assumptions: Assumptions
  /** What this version forecast, kept to be scored once the quarter is reported. */
  outputs: Outputs
  restored?: number
}

/** Forecast figures by quarter. Money in dollars, ratios as fractions. */
export type Outputs = Record<string, Values>

/** A segment's reported revenue for one quarter, in dollars. */
export interface Fact {
  segment: string
  /** "2026-08" */
  quarter: string
  value: number
  source: string
}

/** What the model is built with besides the company and its versions. */
export interface Context {
  facts?: Fact[]
  pack?: Pack
}

export interface CellDetail {
  /** How the number is made, with the numbers in it: "operating cash flow 17.00 − capital spending 25.00". */
  formula?: string
  /** The assumptions it rests on, already formatted ("22.00", "31.0%"). */
  ranges: { label: string; low: string; base: string; high: string }[]
  /** Other facts, such as ["Why", "..."]. */
  notes: [string, string][]
  source?: { text: string; url?: string }
  /** What "set it yourself" puts in the input, e.g. "Set capital spending for Nov 26 to ". Forecast cells only. */
  set?: string
}

export interface ModelCell {
  v?: number
  /** "read": a figure the desk read from a filing or release and recorded with its address. */
  basis?: "filed" | "worked" | "read" | "estimate" | "yours" | "consensus"
  /** Moved since the version before this one. */
  changed?: boolean
  detail?: CellDetail
}

export interface ModelRow {
  key: string
  label: string
  unit: Unit
  indent?: boolean
  /** Schedules only: the heading this row sits under, e.g. "BACKLOG". */
  section?: string
  cells: ModelCell[]
}

export interface ModelColumn {
  /** "2026-11" for a quarter, "FY26" for a year. */
  key: string
  label: string
  forecast: boolean
}

export interface ModelSheet {
  columns: ModelColumn[]
  summary: ModelRow[]
  drivers: ModelRow[]
  statements: ModelRow[]
  schedules: ModelRow[]
}

export interface ValuationData {
  price?: number
  /** Why there is no valuation yet, when there is none. */
  missing?: string
  methods: {
    key: string
    label: string
    /** "adjusted EPS, next four quarters: 8.52" */
    basis: string
    multiple: { low: number; base: number; high: number; why: string; by: "desk" | "trader"; unit: "x" | "bn" }
    /** Dollars a share. */
    value: { low: number; base: number; high: number }
  }[]
  sensitivity?: { rowLabel: string; columnLabel: string; columns: string[]; rows: { label: string; values: string[] }[] }
}

export interface ModelData {
  version: number
  updatedAt?: string
  /** The forecast quarters, whether or not they have assumptions yet. */
  forecast: string[]
  quarters: ModelSheet
  years: ModelSheet
  log: { version: number; at: string; author: Version["author"]; summary: string }[]
  /** Earlier forecasts of quarters since reported: what was said last, and what happened. */
  scores: { quarter: string; label: string; row: string; forecast: number; actual: number; consensus?: number }[]
  warnings: string[]
  pack: Pack
  packLabel: string
  /** The summary row opened by default. */
  focus: string
  /** The rows of the overview's last-quarter table. */
  lastQuarter: { key: string; label: string; unit: Unit }[]
  valuation: ValuationData
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** A quarter's name from its end: a week that spills into the next month still belongs to the month before. */
export function quarterKey(end: string) {
  return new Date(Date.parse(end) - 10 * 86_400_000).toISOString().slice(0, 7)
}

/**
 * Each reported quarter's name, counted in whole quarters from the last fiscal year's end, so a company whose
 * quarters run twelve and sixteen weeks keeps every name three months apart.
 */
export function quarterKeys(company: Company) {
  const anchor = (company.statements.years.at(-1) ?? company.statements.quarters.at(-1))?.end
  return (end: string) => (anchor ? shift(quarterKey(anchor), 3 * Math.round((Date.parse(end) - Date.parse(anchor)) / QUARTER_MS)) : quarterKey(end))
}

const QUARTER_MS = 91.31 * 86_400_000

export const quarterLabel = (key: string) => `${MONTHS[Number(key.slice(5)) - 1]} ${key.slice(2, 4)}`

const shift = (key: string, months: number) => {
  const at = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5)) - 1 + months, 1))
  return at.toISOString().slice(0, 7)
}

export function forecastQuarters(company: Company) {
  const last = company.statements.quarters.at(-1)
  if (!last) return []
  return Array.from({ length: FORECAST_QUARTERS }, (_, i) => shift(quarterKeys(company)(last.end), 3 * (i + 1)))
}

/** The pack and facts a model is built with, resolved once. */
interface Resolved {
  pack: Pack
  def: PackDefinition
  facts: Fact[]
  /** The recorded segments and `Other`, when there are facts. */
  names: string[]
}

function resolve(company: Company, extra: Context): Resolved {
  const pack = packOf(company.ticker, extra.pack, company.sic)
  const def = definitionOf(pack)
  const facts = def.segments ? (extra.facts ?? []) : []
  return { pack, def, facts, names: facts.length ? [...new Set(facts.map((f) => f.segment)), OTHER] : [] }
}

/**
 * What a reported quarter (or year) shows on every row, including the assumptions it turned out to have.
 * `perYear` is 4 for a quarter and 1 for a year, so rates read the same in both views.
 */
function actuals(period: Period, yearAgo: Values | undefined, prior: Values | undefined, def: PackDefinition, perYear = 4): Values {
  const v: Values = Object.fromEntries(Object.entries(period.figures).map(([line, figure]) => [line, figure.v]))
  if (has(v, "revenue") && yearAgo?.revenue) v.growth = v.revenue! / yearAgo.revenue - 1
  if (has(v, "operating_income", "revenue") && v.revenue) v.margin = v.operating_income! / v.revenue
  if (has(v, "operating_cash_flow", "capex")) v.free_cash_flow = v.operating_cash_flow! - v.capex!
  if (has(v, "debt")) v.total_debt = v.debt! + (v.debt_current ?? 0)
  if (has(v, "debt", "cash")) v.net_debt = v.total_debt! - v.cash!
  def.reported(v, { yearAgo, prior, perYear })
  return v
}

/** Segment revenue as recorded for one quarter; Other is what is left of revenue once every segment is recorded. */
function segmentsOf(key: string, frame: Resolved, revenue: number | undefined): Values {
  const mine = frame.facts.filter((f) => f.quarter === key)
  const v: Values = Object.fromEntries(mine.map((f) => [`${SEGMENT}${f.segment}`, f.value]))
  const named = frame.names.filter((n) => n !== OTHER)
  if (revenue !== undefined && named.length && named.every((n) => v[`${SEGMENT}${n}`] !== undefined))
    v[`${SEGMENT}${OTHER}`] = revenue - named.reduce((sum, n) => sum + v[`${SEGMENT}${n}`]!, 0)
  return v
}

/** Growth a year on year for each segment that has a value now and a year ago. */
function segmentGrowth(v: Values, yearAgo: Values | undefined, names: string[]) {
  for (const n of names) {
    const now = v[`${SEGMENT}${n}`]
    const was = yearAgo?.[`${SEGMENT}${n}`]
    if (now !== undefined && was) v[`segment_growth:${n}`] = (now / was - 1) * 100
  }
}

/** The default an assumption takes while none is given, when its pack says so with a number. */
function defaultOf(def: PackDefinition, key: string) {
  const need = def.drivers[key]?.need
  return typeof need === "number" ? need : undefined
}

/** One forecast quarter from its assumptions, the same quarter a year before, and the quarter before it. */
function forecast(drivers: Record<string, Driver>, yearAgo: Values | undefined, prior: Values | undefined, frame: Resolved): Values {
  const def = frame.def
  const at = (key: string) => drivers[key]?.base ?? defaultOf(def, key)
  const v: Values = {}
  for (const [key, d] of Object.entries(drivers)) v[key.startsWith(SEGMENT) ? `segment_growth:${key.slice(SEGMENT.length)}` : key] = d.base
  for (const n of frame.names) {
    const growth = at(`${SEGMENT}${n}`)
    const was = yearAgo?.[`${SEGMENT}${n}`]
    if (growth !== undefined && was !== undefined) v[`${SEGMENT}${n}`] = was * (1 + growth / 100)
  }
  const covered = frame.names.length > 0 && frame.names.every((n) => v[`${SEGMENT}${n}`] !== undefined)
  const growth = at("revenue_growth_pct")
  if (covered) v.revenue = frame.names.reduce((sum, n) => sum + v[`${SEGMENT}${n}`]!, 0)
  else if (growth !== undefined && yearAgo?.revenue !== undefined) v.revenue = yearAgo.revenue * (1 + growth / 100)
  if (v.revenue !== undefined && yearAgo?.revenue) v.growth = v.revenue / yearAgo.revenue - 1

  def.forecast(v, { at, yearAgo, prior })
  if (v.revenue && v.operating_income !== undefined) v.margin = v.operating_income / v.revenue
  return v
}

/** Every quarter's values, reported ones first, with each forecast built on the quarters before it. */
function series(company: Company, assumptions: Assumptions, frame: Resolved) {
  const values = new Map<string, Values>()
  const previous = () => [...values.values()].at(-1)
  const keyOf = quarterKeys(company)
  for (const period of company.statements.quarters) {
    const key = keyOf(period.end)
    const yearAgo = values.get(shift(key, -12))
    const v = actuals(period, yearAgo, previous(), frame.def)
    Object.assign(v, segmentsOf(key, frame, v.revenue))
    segmentGrowth(v, yearAgo, frame.names)
    values.set(key, v)
  }
  for (const key of forecastQuarters(company)) values.set(key, forecast(assumptions[key] ?? {}, values.get(shift(key, -12)), previous(), frame))
  return values
}

export function outputs(company: Company, assumptions: Assumptions, extra: Context = {}): Outputs {
  const values = series(company, assumptions, resolve(company, extra))
  return Object.fromEntries(forecastQuarters(company).map((key) => [key, values.get(key)!]))
}

/**
 * What stops a version being saved. Ranges are wide on purpose: they catch a wrong unit or a swapped
 * figure, not a bold view.
 */
export function problems(company: Company, changes: Change[], extra: Context = {}): string[] {
  const frame = resolve(company, extra)
  const quarters = forecastQuarters(company)
  const shares = company.statements.quarters.findLast((q) => q.figures.shares)?.figures.shares?.v
  const revenue = company.statements.quarters.findLast((q) => q.figures.revenue)?.figures.revenue?.v
  const latest: Latest = { revenue, shares }
  return changes.flatMap((change) => {
    const name = `${change.quarter} ${change.driver}`
    if (change.quarter === VALUATION) {
      const multiple = frame.def.valuation.find((method) => method.multiple.driver === change.driver)?.multiple
      if (!multiple) return [`${name}: the valuation takes ${frame.def.valuation.map((method) => method.multiple.driver).join(" or ")}`]
      return rangeProblems(name, change, multiple.range)
    }
    if (multipleOf(change.driver)) return [`${name}: ${change.driver} belongs to the "valuation" quarter`]
    if (!quarters.includes(change.quarter)) return [`${name}: forecast quarters are ${quarters.join(", ")}`]
    if (!appliesTo(frame, change.driver)) return [`${name}: assumptions are ${assumptionsOf(frame).join(", ")}`]
    return rangeProblems(name, change, limitOf(frame, change.driver, latest))
  })
}

function appliesTo(frame: Resolved, key: string) {
  if (key.startsWith(SEGMENT)) return frame.names.includes(key.slice(SEGMENT.length))
  return Object.hasOwn(frame.def.drivers, key)
}

function assumptionsOf(frame: Resolved) {
  return [...Object.keys(frame.def.drivers), ...frame.names.map((n) => `${SEGMENT}${n}`)]
}

function rangeProblems(name: string, change: Change, [low, high]: [number, number]): string[] {
  return [
    ...([change.low, change.base, change.high].some((n) => !Number.isFinite(n) || n < low || n > high)
      ? [`${name}: ${change.low}, ${change.base}, ${change.high} falls outside ${round(low)} to ${round(high)}. Percentages are in percent, money and shares in billions.`]
      : []),
    ...(change.low <= change.base && change.base <= change.high ? [] : [`${name}: low, base and high must be in that order`]),
    ...(change.why.trim() ? [] : [`${name}: give the reason`]),
  ]
}

function limitOf(frame: Resolved, key: string, latest: Latest): [number, number] {
  if (key.startsWith(SEGMENT)) return [-90, 1000]
  const range = frame.def.drivers[key]?.range
  if (range === undefined) return [-1000, 1000]
  return typeof range === "function" ? range(latest) : range
}

/** Forecasts far from the company's own record: allowed, and pointed out. The pack adds its own warnings. */
function warningsOf(company: Company, values: Map<string, Values>, assumptions: Assumptions, frame: Resolved) {
  const reported = company.statements.quarters.map((q) => values.get(quarterKeys(company)(q.end))!)
  const far = frame.def.checks.flatMap(([key, name, room]) => {
    const past = reported.slice(-4).flatMap((v) => v[key] ?? [])
    if (!past.length) return []
    const mean = past.reduce((a, b) => a + b, 0) / past.length
    return forecastQuarters(company).flatMap((quarter) => {
      const base = assumptions[quarter]?.[key]?.base
      return base !== undefined && Math.abs(base - mean) > room ? [`${quarterLabel(quarter)} ${name} of ${round(base)}% is far from the last four quarters' average of ${round(mean)}%.`] : []
    })
  })
  const quarters = forecastQuarters(company).map((quarter) => ({ label: quarterLabel(quarter), v: values.get(quarter)!, assumed: assumptions[quarter] }))
  const gaps = forecastQuarters(company).flatMap((quarter) => {
    const before = shift(quarter, -12)
    return assumptions[quarter] && values.get(quarter)?.revenue === undefined && values.get(before)?.revenue === undefined
      ? [`No revenue is read for ${quarterLabel(before)}, so ${quarterLabel(quarter)} figures that grow from a year earlier are blank.`]
      : []
  })
  return [...gaps, ...far, ...(frame.def.warnings?.({ quarters, reported }) ?? [])]
}

const CONSENSUS: Spec = { key: "consensus", label: "Wall Street", unit: "eps", indent: true }

/** The summary rows, with the Wall Street row after adjusted EPS (or after GAAP EPS). */
function summaryRows(def: PackDefinition): Spec[] {
  const found = def.summary.findIndex((s) => s.key === "eps_adjusted")
  const at = found >= 0 ? found : def.summary.findIndex((s) => s.key === "eps")
  if (at < 0) return def.summary
  return [...def.summary.slice(0, at + 1), CONSENSUS, ...def.summary.slice(at + 1)]
}

const FORMULAS_FOR_YEARS = "the year's four quarters, reported and forecast, put together"

/** Assumptions a calculated row rests on. A forecast cell opens with these, the most important first. */
function restsOf(frame: Resolved, row: string, column: Column): string[] {
  if (isDriver(row) || row.startsWith(SEGMENT)) return [row]
  const segmented = frame.names.length > 0 && frame.names.every((n) => column.values[`${SEGMENT}${n}`] !== undefined)
  if (segmented && (row === "revenue" || row === "growth")) return frame.names.map((n) => `${SEGMENT}${n}`)
  return frame.def.rests[row] ?? []
}

/** The arithmetic of a forecast row, with its numbers, or undefined where there is nothing to show. */
function formulaOf(frame: Resolved, row: string, column: Column): string | undefined {
  const v = column.values
  const ya = column.yearAgo
  if (row.startsWith(SEGMENT)) {
    const name = row.slice(SEGMENT.length)
    const was = ya?.[row]
    const growth = v[`segment_growth:${name}`]
    return was !== undefined && growth !== undefined ? `${name} a year earlier ${money(was)} × (1 + growth ${pct(growth)})` : undefined
  }
  if (row === "revenue") {
    if (frame.names.length && frame.names.every((n) => v[`${SEGMENT}${n}`] !== undefined)) return frame.names.map((n) => `${n} ${money(v[`${SEGMENT}${n}`])}`).join(" + ")
    if (ya?.revenue !== undefined && v.revenue_growth_pct !== undefined) return `revenue a year earlier ${money(ya.revenue)} × (1 + growth ${pct(v.revenue_growth_pct)})`
  }
  if (row === "growth") return v.revenue !== undefined && ya?.revenue ? `revenue ${money(v.revenue)} ÷ a year earlier ${money(ya.revenue)} − 1` : undefined
  return frame.def.formula(row, { v, yearAgo: ya, prior: column.prior })
}

/** A row's assumption as a label, in the words the trader and the desk use. */
export function assumptionLabel(name: string) {
  if (name.startsWith(SEGMENT)) return `${name.slice(SEGMENT.length)} growth`
  const driver = driverOf(name)
  if (driver) return driver.label
  return multipleOf(name)?.label ?? name
}

function unitOf(name: string): Unit {
  return driverOf(name)?.unit ?? "pct"
}

function sourceOf(source: string): { text: string; url?: string } {
  const url = URL.parse(source)
  if (!url || !/^https?:$/.test(url.protocol)) return { text: source }
  return { text: url.hostname.replace(/^www\./, ""), url: url.href }
}

function filingOf(company: Company, figure: Figure) {
  const text = `${figure.form} filed ${Number(figure.filed.slice(8, 10))} ${MONTHS[Number(figure.filed.slice(5, 7)) - 1]}`
  const url = company.filings.find((f) => f.filed === figure.filed && f.form === figure.form)?.url
  return url ? { text, url } : { text }
}

/** One column of a sheet: the quarter or fiscal year, its values, and the values it is measured against. */
interface Column {
  key: string
  values: Values
  yearAgo?: Values
  prior?: Values
  before?: Values
  /** Set for a reported column: the filing its figures came from. */
  period?: Period
  forecast: boolean
  /** A fiscal year that adds up its four quarters. */
  yearly?: boolean
  yours?: boolean
  assumptions: Record<string, Driver>
}

interface Frame extends Resolved {
  company: Company
  /** The model has been changed since its first version, so "changed" is meaningful. */
  revised: boolean
}

type Table = "summary" | "drivers" | "statements" | "schedules"

function cellOf(frame: Frame, table: Table, row: string, column: Column): ModelCell {
  if (row === "consensus") {
    const said = column.forecast && !column.yearly ? frame.company.consensus.find((c) => c.quarter === column.key) : undefined
    return said
      ? {
          v: said.eps,
          basis: "consensus",
          detail: {
            ranges: [],
            notes: [["Basis", "Can differ from GAAP and from the company's adjusted figure: check its guidance before comparing"]],
            source: { text: `Zacks consensus via Nasdaq, ${said.analysts} analysts` },
          },
        }
      : {}
  }
  // A driver row shows the growth of a segment, which the values hold under its own key.
  const lookup = table === "drivers" && row.startsWith(SEGMENT) ? `segment_growth:${row.slice(SEGMENT.length)}` : row
  const v = column.values[lookup]
  if (v === undefined) return {}
  if (column.yearly) return { v, basis: column.yours ? "yours" : "estimate", detail: { ranges: [], notes: [], formula: FORMULAS_FOR_YEARS } }
  if (!column.forecast) return reportedCell(frame, table, row, v, column)
  return forecastCell(frame, table, row, lookup, v, column)
}

function reportedCell(frame: Frame, table: Table, row: string, v: number, column: Column): ModelCell {
  const figure = column.period?.figures[row]
  if (figure)
    return {
      v,
      basis: figure.basis,
      detail: { ranges: [], notes: figure.basis === "worked" ? [["How", "worked out from the year to date"]] : [], source: filingOf(frame.company, figure) },
    }
  if (row.startsWith(SEGMENT) && table !== "drivers") {
    const name = row.slice(SEGMENT.length)
    const fact = frame.facts.find((f) => f.segment === name && f.quarter === column.key)
    if (fact) return { v, basis: "read", detail: { ranges: [], notes: [["How", "read by the desk"]], source: sourceOf(fact.source) } }
    return { v, basis: "worked", detail: { ranges: [], notes: [], formula: "reported revenue less the segments above" } }
  }
  const note = frame.def.note?.(row, column.values)
  return { v, basis: "worked", detail: { ranges: [], notes: note ? [["Note", note]] : [], formula: "calculated from reported figures" } }
}

function forecastCell(frame: Frame, table: Table, row: string, lookup: string, v: number, column: Column): ModelCell {
  const found = restsOf(frame, row, column).flatMap((name) => (column.assumptions[name] ? [[name, column.assumptions[name]] as const] : []))
  const [first] = found
  const trader = found.some(([, d]) => d.by === "trader")
  const was = column.before?.[lookup]
  const changed = was === undefined ? frame.revised : Math.abs(was - v) > Math.abs(v) * 1e-9
  return {
    v,
    basis: trader ? "yours" : "estimate",
    changed,
    detail: {
      formula: table === "drivers" ? undefined : formulaOf(frame, row, column),
      ranges: found.map(([name, d]) => ({ label: assumptionLabel(name), low: amount(unitOf(name), d.low), base: amount(unitOf(name), d.base), high: amount(unitOf(name), d.high) })),
      notes: first ? [["Why", first[1].why], ...(first[1].by === "trader" ? [["Set by", "you"] as [string, string]] : [])] : [],
      source: first?.[1].source ? sourceOf(first[1].source) : undefined,
      set: first ? `Set ${assumptionLabel(first[0]).toLowerCase()} for ${quarterLabel(column.key)} to ` : undefined,
    },
  }
}

function rowsOf(frame: Frame, table: Table, specs: Spec[], columns: Column[]): ModelRow[] {
  return specs.flatMap((spec) => {
    const cells = columns.map((column) => cellOf(frame, table, spec.key, column))
    return cells.some((c) => c.v !== undefined) ? [{ key: spec.key, label: spec.label, unit: spec.unit, indent: spec.indent, section: spec.section, cells }] : []
  })
}

function driverSpecs(frame: Resolved): Spec[] {
  const drivers = Object.entries(frame.def.drivers).map(([key, d]): Spec => ({ key, label: d.label, unit: d.unit }))
  return [...drivers, ...frame.names.map((n): Spec => ({ key: `${SEGMENT}${n}`, label: `${n} growth`, unit: "pct" }))]
}

function unitOfKind(kind: Kind): Unit {
  return kind === "perShare" ? "eps" : kind === "shares" ? "shares" : "bn"
}

function statementSpecs(def: PackDefinition): Spec[] {
  return [
    ...LINE_KEYS.map((line): Spec => ({ key: line, label: LINES[line][0], unit: unitOfKind(LINES[line][1]) })),
    ...Object.entries(def.lines).map(([line, [label, kind]]): Spec => ({ key: line, label, unit: unitOfKind(kind) })),
  ]
}

/** The schedules: segment revenue when recorded, then the pack's own blocks, each rolling one balance forward. */
function scheduleSpecs(frame: Resolved): Spec[] {
  const row = (section: string, key: string, label: string): Spec => ({ section, key, label, unit: "bn" })
  const revenue = frame.names.length ? [...frame.names.map((n) => row("REVENUE", `${SEGMENT}${n}`, n)), row("REVENUE", "revenue", "Revenue")] : []
  return [...revenue, ...frame.def.schedules]
}

/** Fiscal years: the reported ones, then the current one when its remaining quarters are all forecast. */
function yearsOf(frame: Frame, values: Map<string, Values>, assumptions: Assumptions): ModelSheet {
  const { company, def } = frame
  const label = (end: string) => `FY${quarterKey(end).slice(2, 4)}`
  const history = company.statements.years
  const annual = new Map<string, Values>()
  const periods = new Map<string, Period>()
  history.forEach((period, i) => {
    const prior = i ? annual.get(label(history[i - 1]!.end)) : undefined
    annual.set(label(period.end), actuals(period, prior, prior, def, 1))
    periods.set(label(period.end), period)
  })
  const last = history.at(-1)
  const ahead = last ? [3, 6, 9, 12].map((months) => shift(quarterKey(last.end), months)) : []
  const quarters = ahead.map((key) => values.get(key))
  const next = last && `FY${shift(quarterKey(last.end), 12).slice(2, 4)}`
  const whole = quarters.every((q) => q?.revenue !== undefined)
  if (next && whole) annual.set(next, yearOf(def, quarters as Values[], annual.get(label(last.end))))
  const yours = ahead.some((key) => Object.values(assumptions[key] ?? {}).some((d) => d.by === "trader"))
  const columns: Column[] = [
    ...[...annual.keys()]
      .filter((key) => periods.has(key))
      .map((key) => {
        const i = history.findIndex((p) => label(p.end) === key)
        const prior = i ? annual.get(label(history[i - 1]!.end)) : undefined
        return { key, values: annual.get(key)!, yearAgo: prior, prior, period: periods.get(key), forecast: false, assumptions: {} }
      }),
    ...(next && whole ? [{ key: next, values: annual.get(next)!, yearAgo: last && annual.get(label(last.end)), prior: last && annual.get(label(last.end)), forecast: true, yearly: true, yours, assumptions: {} }] : []),
  ]
  return {
    columns: columns.map((c) => ({ key: c.key, label: c.key, forecast: c.forecast })),
    summary: rowsOf(frame, "summary", def.summary, columns),
    drivers: rowsOf(frame, "drivers", driverSpecs(frame), columns),
    statements: rowsOf(frame, "statements", statementSpecs(def), columns),
    schedules: rowsOf(frame, "schedules", scheduleSpecs(frame), columns),
  }
}

/** A fiscal year: lines added over its four quarters, openings from the first, balances from the last. */
function yearOf(def: PackDefinition, quarters: Values[], yearAgo: Values | undefined): Values {
  const first = quarters[0]!
  const last = quarters.at(-1)!
  const v: Values = {}
  for (const key of def.year.sum) if (quarters.every((q) => q[key] !== undefined)) v[key] = quarters.reduce((sum, q) => sum + q[key]!, 0)
  for (const key of def.year.opening) if (first[key] !== undefined) v[key] = first[key]
  for (const key of def.year.closing) if (last[key] !== undefined) v[key] = last[key]
  def.year.ratios(v, yearAgo)
  return v
}

const SCORED: [string, string][] = [
  ["revenue", "Revenue"],
  ["eps", "EPS, GAAP"],
  ["free_cash_flow", "Free cash flow"],
]

/** For each reported quarter some version forecast: the last such forecast against what was filed. */
function scores(company: Company, versions: Version[], values: Map<string, Values>) {
  return company.statements.quarters
    .toReversed()
    .flatMap((period) => {
      const key = quarterKeys(company)(period.end)
      const filed = Object.values(period.figures)
        .map((f) => f.filed)
        .toSorted()[0]
      const said = versions.findLast((v) => v.outputs[key] && Object.keys(v.outputs[key]).length && (!filed || v.at.slice(0, 10) < filed))
      if (!said) return []
      return SCORED.flatMap(([row, name]) => {
        const forecast = said.outputs[key]![row]
        const actual = values.get(key)?.[row]
        return forecast === undefined || actual === undefined ? [] : [{ quarter: quarterLabel(key), label: name, row, forecast, actual }]
      })
    })
    .slice(0, 12)
}

/**
 * The pack's valuation methods, applied to the next four quarters. A method is shown only when its multiple is set
 * and its inputs exist. The first method shown gives the sensitivity table.
 */
function valuationOf(company: Company, frame: Resolved, values: Map<string, Values>, assumptions: Assumptions): ValuationData {
  const ahead = forecastQuarters(company).map((key) => values.get(key) ?? {})
  const reported = company.statements.quarters.map((p) => quarterKeys(company)(p.end))
  const latest = values.get(reported.at(-1) ?? "") ?? {}
  const multiples = assumptions[VALUATION] ?? {}
  const methods: ValuationData["methods"] = []
  let sensitivity: ValuationData["sensitivity"]
  for (const method of frame.def.valuation) {
    const multiple = multiples[method.multiple.driver]
    const applied = multiple ? method.apply({ ahead, latest }) : undefined
    if (!multiple || !applied) continue
    const unit = method.multiple.unit ?? "x"
    const value = (m: number) => applied.perShare(m, applied.amount)
    methods.push({
      key: method.key,
      label: method.label,
      basis: applied.basis,
      multiple: { low: multiple.low, base: multiple.base, high: multiple.high, why: multiple.why, by: multiple.by, unit },
      value: { low: value(multiple.low), base: value(multiple.base), high: value(multiple.high) },
    })
    sensitivity ??= sensitivityOf(applied.rowLabel ?? `${applied.amountLabel}, next four quarters`, method.multiple.label, unit, multiple, applied)
  }
  const names = frame.def.valuation.map((method) => method.multiple.label.replace(/ multiple$/, "")).join(" or ")
  return {
    price: company.price?.last,
    missing: methods.length
      ? undefined
      : frame.def.valuation.some((method) => multiples[method.multiple.driver])
        ? "A multiple is set, but what it applies to is not there yet: forecast all four quarters, with earnings above zero."
        : frame.def.valuation.length
          ? `Set a ${names} multiple: ask the desk.`
          : "This pack has no valuation yet: ask the desk.",
    methods,
    sensitivity,
  }
}

/** Dollars a share at the low, base and high multiples, for the earnings at −10%, as modelled and +10%. */
function sensitivityOf(rowLabel: string, columnLabel: string, unit: "x" | "bn", multiple: Driver, applied: Applied): NonNullable<ValuationData["sensitivity"]> {
  const multiples = [multiple.low, multiple.base, multiple.high]
  const dollars = (x: number) => `${x < 0 ? "−" : ""}$${Math.abs(Math.round(x))}`
  const rows: [number, string][] = [
    [-0.1, "−10%"],
    [0, "as modelled"],
    [0.1, "+10%"],
  ]
  return {
    rowLabel,
    columnLabel,
    columns: multiples.map((m) => multipleText(m, unit)),
    rows: rows.map(([change, name]) => {
      const e = applied.amount * (1 + change)
      return { label: `${name}: ${applied.amountText(e)}`, values: multiples.map((m) => dollars(applied.perShare(m, e))) }
    }),
  }
}

/** The headline rows the last-quarter table shows, with their labels and units from the summary or the statements. */
function lastQuarterOf(def: PackDefinition): ModelData["lastQuarter"] {
  const specs = [...def.summary, ...statementSpecs(def)]
  return def.lastQuarter.flatMap((key) => {
    const spec = specs.find((s) => s.key === key)
    return spec ? [{ key, label: spec.label, unit: spec.unit }] : []
  })
}

export function modelData(company: Company, versions: Version[], extra: Context = {}): ModelData {
  const resolved = resolve(company, extra)
  const def = resolved.def
  const current = versions.at(-1)
  const assumptions = current?.assumptions ?? {}
  const values = series(company, assumptions, resolved)
  // What "just changed" is measured against: the last version whose figures differ, so a later edit of a reason
  // alone doesn't hide the change before it.
  const figures = (map: Map<string, Values>) => JSON.stringify(forecastQuarters(company).map((key) => map.get(key)))
  const before = versions
    .slice(0, -1)
    .toReversed()
    .map((v) => series(company, v.assumptions, resolved))
    .find((map) => figures(map) !== figures(values))
  const frame: Frame = { ...resolved, company, revised: before !== undefined }
  const periods = new Map(company.statements.quarters.map((p) => [quarterKeys(company)(p.end), p]))
  const ahead = forecastQuarters(company)
  const reported = company.statements.quarters.map((p) => quarterKeys(company)(p.end)).slice(-8)
  const keys = [...reported, ...ahead]
  const order = [...values.keys()]
  const columnOf = (key: string): Column => {
    const i = order.indexOf(key)
    return {
      key,
      values: values.get(key) ?? {},
      yearAgo: values.get(shift(key, -12)),
      prior: i > 0 ? values.get(order[i - 1]!) : undefined,
      before: before?.get(key),
      period: periods.get(key),
      forecast: ahead.includes(key),
      assumptions: assumptions[key] ?? {},
    }
  }
  const columns = keys.map(columnOf)
  const quarters: ModelSheet = {
    columns: keys.map((key) => ({ key, label: quarterLabel(key), forecast: ahead.includes(key) })),
    summary: rowsOf(frame, "summary", summaryRows(def), columns),
    drivers: rowsOf(frame, "drivers", driverSpecs(resolved), columns),
    statements: rowsOf(frame, "statements", statementSpecs(def), columns),
    schedules: rowsOf(frame, "schedules", scheduleSpecs(resolved), columns),
  }
  return {
    version: current?.version ?? 0,
    updatedAt: current?.at,
    forecast: ahead,
    quarters,
    years: yearsOf(frame, values, assumptions),
    log: versions.toReversed().map((v) => ({ version: v.version, at: v.at, author: v.author, summary: v.summary })),
    scores: scores(company, versions, values),
    warnings: warningsOf(company, values, assumptions, resolved),
    pack: resolved.pack,
    packLabel: def.label,
    focus: def.focus,
    lastQuarter: lastQuarterOf(def),
    valuation: valuationOf(company, resolved, values, assumptions),
  }
}

const round = (n: number) => Math.round(n * 100) / 100
