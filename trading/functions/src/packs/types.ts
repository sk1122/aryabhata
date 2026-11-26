import type { Kind } from "../statements"

export type Unit = "bn" | "pct" | "eps" | "shares" | "num"
export type Values = Record<string, number | undefined>
/** The latest reported size of the company, for sensible limits: dollars and a share count. */
export interface Latest {
  revenue?: number
  shares?: number
}

export interface DriverDefinition {
  label: string
  unit: Unit
  /** "required", "optional", or the number the forecast assumes while none is given. */
  need: "required" | "optional" | number
  /** Allowed values, in the driver's own unit. */
  range: [number, number] | ((latest: Latest) => [number, number])
}

export interface Spec {
  key: string
  label: string
  unit: Unit
  indent?: boolean
  section?: string
}

/** What a valuation method applies its multiple to: the amount, and the value a share at a multiple. */
export interface Applied {
  basis: string
  amountLabel: string
  /** What the sensitivity table's rows move, when not the amount over the next four quarters. */
  rowLabel?: string
  amount: number
  amountText(amount: number): string
  perShare(multiple: number, amount: number): number
}

export interface ValuationMethod {
  /** "pe", "ev_ebitda" */
  key: string
  /** "Price / earnings" */
  label: string
  /** The assumption that holds the multiple, stored under the "valuation" quarter. `unit` is "x" (times) by default. */
  multiple: { driver: string; label: string; range: [number, number]; unit?: "x" | "bn" }
  /**
   * What the multiple applies to. `ahead` is the next four forecast quarters, `latest` the newest reported quarter.
   * Undefined when an input is missing (or earnings are not positive).
   */
  apply(input: { ahead: Values[]; latest: Values }): Applied | undefined
}

export interface PackDefinition {
  id: string
  /** "Bank model" */
  label: string
  /** SEC industry (SIC) code ranges, inclusive, and tickers that get this pack whatever their code. */
  sic: [number, number][]
  tickers: string[]
  /** One sentence for the desk: what drives this model. */
  about: string
  /** Whether revenue is built from recorded segments (model_facts) and their growth. */
  segments?: boolean
  /** Reported lines this pack needs beyond the shared ones. Keys are prefixed with the pack id: "bank_deposits". */
  lines: Record<string, readonly [label: string, kind: Kind, tags: readonly string[]]>
  drivers: Record<string, DriverDefinition>
  /** Adds what can be derived from a reported period's figures, including each driver's history. Mutates `v`. */
  reported(v: Values, input: { yearAgo?: Values; prior?: Values; /** 4 for a quarter, 1 for a year */ perYear: number }): void
  /**
   * Fills one forecast quarter from its assumptions. Mutates `v`, which holds the assumptions' values and, for a
   * segmented pack, the revenue the engine has already worked out. `at` gives an assumption, or its default.
   */
  forecast(v: Values, input: { at(driver: string): number | undefined; yearAgo?: Values; prior?: Values }): void
  /** Summary rows. The engine adds the Wall Street row after `eps_adjusted` (or after `eps`); do not list it. */
  summary: Spec[]
  schedules: Spec[]
  /** Assumptions a calculated forecast row rests on, most important first. A driver row rests on itself. */
  rests: Record<string, string[]>
  /** The arithmetic of a forecast row with its numbers ("revenue 21.04 × margin 31.5%"). */
  formula(row: string, input: { v: Values; yearAgo?: Values; prior?: Values }): string | undefined
  /** For fiscal years: rows added over four quarters, taken from the first, from the last; then ratios of the year. */
  year: { sum: string[]; opening: string[]; closing: string[]; ratios(v: Values, yearAgo?: Values): void }
  /** Drivers compared with the last four reported quarters: [driver, words, how far is far]. */
  checks: [driver: string, name: string, room: number][]
  /**
   * Further things to point out, such as cash going below zero. `reported` is every reported quarter, oldest first;
   * `assumed` is undefined for a quarter with no assumptions at all.
   */
  warnings?(input: { quarters: { label: string; v: Values; assumed: Record<string, unknown> | undefined }[]; reported: Values[] }): string[]
  valuation: ValuationMethod[]
  /** What a reported figure in this row rests on, when it needs saying, such as a part that was not filed. */
  note?(row: string, v: Values): string | undefined
  /** Rows of the overview's last-quarter table, in order (at most five). */
  lastQuarter: string[]
  /** The summary row opened by default. */
  focus: string
}
