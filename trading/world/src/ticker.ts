/**
 * Short tickers for instruments, Bloomberg-style: `FED-RATE-CUTS-DEC26.Y`.
 *
 * The base names the event (one market): up to three significant words from its
 * question plus the month and year it ends. The suffix names the outcome: `.Y`
 * and `.N` for yes/no markets, otherwise the outcome's first word. A base is
 * assigned once and stored, so it never changes when the venue edits a title;
 * a clash with another event gets a numeric suffix.
 */

const STOPWORDS = new Set(
  "WILL THE A AN OF IN ON BY TO BE IS ARE FOR AT VS AND OR HAPPEN HAPPENS BEFORE AFTER WITH HOW MANY WHAT WHICH WHO DOES DO DID ANY THAN THIS THAT ITS IT AS FROM INTO OVER UNDER BETWEEN END".split(
    " ",
  ),
)
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
const WORD_LIMIT = 6

export function tickerBase(title: string, endDate?: string | Date) {
  const words = title
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((word) => word && !STOPWORDS.has(word) && !/^(19|20)\d\d$/.test(word))
    .slice(0, 3)
    .map((word) => word.slice(0, WORD_LIMIT))
  const date = endDate ? new Date(endDate) : undefined
  const when = date && !Number.isNaN(date.getTime()) ? `${MONTHS[date.getUTCMonth()]}${String(date.getUTCFullYear()).slice(2)}` : undefined
  return [...(words.length ? words : ["MKT"]), ...(when ? [when] : [])].join("-")
}

/**
 * The code for one outcome, from its name alone so it never depends on which other
 * outcomes are stored: `Y` and `N` for yes/no, otherwise the first word (4 letters).
 */
export function outcomeCode(outcome?: string) {
  if (/^yes$/i.test(outcome ?? "")) return "Y"
  if (/^no$/i.test(outcome ?? "")) return "N"
  const word = (outcome ?? "").toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").trim().split(/\s+/)[0]
  return word ? word.slice(0, 4) : "O"
}

/** Picks a free base: the plain one, or the plain one with -2, -3... */
export function freeBase(base: string, taken: (candidate: string) => boolean) {
  if (!taken(base)) return base
  for (let n = 2; ; n++) if (!taken(`${base}-${n}`)) return `${base}-${n}`
}
