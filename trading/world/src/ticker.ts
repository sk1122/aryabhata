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

export function tickerBase(title: string, endDate?: string | Date) {
  const words = title
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((word) => word && !STOPWORDS.has(word) && !/^(19|20)\d\d$/.test(word))
    .slice(0, 3)
    .map(abbreviate)
  // Venues often end a market at midnight of the next day (Dec 31 ends 2027-01-01T05:00Z),
  // so the month is taken half a day before the end.
  const date = endDate ? new Date(new Date(endDate).getTime() - 12 * 3_600_000) : undefined
  const when = date && !Number.isNaN(date.getTime()) ? `${MONTHS[date.getUTCMonth()]}${String(date.getUTCFullYear()).slice(2)}` : undefined
  return [...(words.length ? words : ["MKT"]), ...(when ? [when] : [])].join("-")
}

/** Long words keep their first letter and following consonants: COUNTER → CNTR, TOMORROW → TMRW. */
function abbreviate(word: string) {
  if (word.length <= 5 || /\d/.test(word)) return word.slice(0, 6)
  const consonants = word
    .slice(1)
    .replace(/[AEIOUY]/g, "")
    .replace(/(.)\1+/g, "$1")
  const short = word[0] + consonants.slice(0, 3)
  return short.length >= 3 ? short : word.slice(0, 4)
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
