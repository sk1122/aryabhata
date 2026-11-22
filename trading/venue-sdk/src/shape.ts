/**
 * How a group of related markets is laid out, from its labels alone, so every venue gets the same
 * three layouts the trader reads markets in:
 *   dates    a ladder over time: "by March", "by June" (each later rung is at least as likely)
 *   numbers  a ladder over a value: "↑ $100", "$80–90", "3 or more"
 *   options  separate outcomes: "Hike 25 bps", "No change", or a single yes/no market
 */
export type GroupShape = "dates" | "numbers" | "options"

const MONTH = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b|\bq[1-4]\b|\b20\d\d\b/i
const NUMBER =
  /^(?:[<>≥≤↑↓]|above|below|over|under|at least|more than|less than)?\s*[$€£]?-?\d[\d,.]*\s*(?:k|m|b|bn|%|¢|c|\+)?\s*(?:(?:-|–|to)\s*[$€£]?\d[\d,.]*\s*(?:k|m|b|bn|%|¢|c)?)?\s*(?:or more|or less|or fewer|\+|and above|and below)?$/i

export function groupShape(labels: ReadonlyArray<string | undefined>): GroupShape {
  const named = labels.filter((label): label is string => Boolean(label?.trim()))
  if (named.length < 2) return "options"
  const share = (test: (label: string) => boolean) => named.filter(test).length / named.length
  if (share((label) => NUMBER.test(label.trim())) >= 0.8) return "numbers"
  if (share((label) => MONTH.test(label) && label.split(/\s+/).length <= 4) >= 0.8) return "dates"
  return "options"
}

/** The value a numeric label stands for, for sorting: "↑ $100" → 100, "$80–90" → 80, "2.5k" → 2500. */
export function labelValue(label: string) {
  const match = label.replace(/,/g, "").match(/-?\d+(?:\.\d+)?\s*(k|m|b|bn)?/i)
  if (!match) return undefined
  const scale = { k: 1e3, m: 1e6, b: 1e9, bn: 1e9 }[match[1]?.toLowerCase() as "k" | "m" | "b" | "bn"] ?? 1
  return Number.parseFloat(match[0]) * scale
}
