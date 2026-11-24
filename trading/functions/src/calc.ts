/**
 * Sums the agents must not do in their heads: fees, payoffs, the odds of touching a level, and whether a
 * set of odds holds together. Exact, and worded so the side and what it pays can't be misread.
 */

/** Rounding in stated odds: a full set may add up to 98-102%. */
export const ODDS_TOLERANCE = 0.02

export interface TradeMath {
  /** All-in cost of one share, fee included. */
  cost: number
  fee: number
  win: number
  loss: number
  /** The chance this side must have to pay for itself. */
  breakEven: number
  /** Expected profit per share at the given chance that this side pays. */
  ev?: number
}

/** One share bought at `price`, held to resolution. `feePerShare` is the venue's taker fee at that price. */
export function tradeMath(price: number, feePerShare: number, chance?: number): TradeMath {
  if (!(price > 0 && price < 1)) throw new Error("price is between 0 and 1")
  if (chance !== undefined && !(chance >= 0 && chance <= 1)) throw new Error("chance is between 0 and 1")
  const cost = price + feePerShare
  return { cost, fee: feePerShare, win: 1 - cost, loss: cost, breakEven: cost, ev: chance === undefined ? undefined : chance - cost }
}

/**
 * The chance a price touches `level` at any time before the end, and the chance it ends beyond it, for a
 * price with no drift and constant volatility (the reflection formula).
 */
export function touchMath(input: { spot: number; level: number; vol: number; days: number; daysPerYear: number }) {
  const { spot, level, vol, days, daysPerYear } = input
  if (!(spot > 0 && level > 0 && vol > 0 && days > 0 && daysPerYear > 0)) throw new Error("spot, level, volatility and days must be above 0")
  if (spot === level) return { touch: 1, end: 0.5 }
  const years = days / daysPerYear
  const spread = vol * Math.sqrt(years)
  const a = Math.log(level / spot)
  // A price with no drift has a log-price drifting at -vol²/2.
  const drift = (-vol * vol) / 2
  const side = a < 0 ? 1 : -1
  const end = normal((side * (a - drift * years)) / spread)
  const touch = end + Math.exp((2 * drift * a) / (vol * vol)) * normal((side * (a + drift * years)) / spread)
  return { touch: Math.min(1, touch), end }
}

export interface OddsGroup {
  name: string
  /**
   * all: exactly one happens, so they add to 100%. some: at most one happens, so they add to 100% or less.
   * ladder: each implies the next (by March, by June), so they never fall.
   */
  kind: "all" | "some" | "ladder"
  odds: { label: string; chance: number }[]
}

/** What is wrong with a set of odds, in words; empty when it holds together. */
export function oddsProblems(group: OddsGroup) {
  const pct = (p: number) => `${Math.round(p * 100)}%`
  const total = group.odds.reduce((sum, o) => sum + o.chance, 0)
  const range = group.odds.filter((o) => !(o.chance >= 0 && o.chance <= 1)).map((o) => `"${o.label}" at ${pct(o.chance)} is not a chance`)
  if (group.kind === "ladder")
    return [
      ...range,
      ...group.odds.flatMap((o, i) => {
        const before = group.odds[i - 1]
        return before && before.chance - o.chance > 1e-9 ? [`"${o.label}" (${pct(o.chance)}) can't be less likely than "${before.label}" (${pct(before.chance)}), which implies it`] : []
      }),
    ]
  if (total > 1 + ODDS_TOLERANCE + 1e-9) return [...range, `they add up to ${pct(total)}, but ${group.kind === "all" ? "exactly" : "at most"} one can happen`]
  if (group.kind === "all" && total < 1 - ODDS_TOLERANCE - 1e-9) return [...range, `they add up to ${pct(total)}: an outcome is missing or too low`]
  return range
}

/** The standard normal distribution function (Abramowitz and Stegun 7.1.26, error below 1e-7). */
function normal(x: number) {
  const z = Math.abs(x) / Math.SQRT2
  const t = 1 / (1 + 0.3275911 * z)
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-z * z)
  return x >= 0 ? (1 + erf) / 2 : (1 - erf) / 2
}

const FUNCTIONS: Record<string, (...values: number[]) => number> = {
  sqrt: Math.sqrt,
  ln: Math.log,
  exp: Math.exp,
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  sum: (...values) => values.reduce((a, b) => a + b, 0),
  mean: (...values) => values.reduce((a, b) => a + b, 0) / values.length,
}

/**
 * Plain sums, in order; a later one can use an earlier one by its name. Numbers may carry thousands commas, a leading $
 * and a percent sign, so figures can be put in as they were read: 5% is 0.05.
 */
export function sums(lines: readonly { name: string; expression: string }[]) {
  const known = new Map<string, number>()
  return lines.map((line) => {
    const value = evaluate(line.expression, known)
    if (!Number.isFinite(value)) throw new Error(`"${line.expression}" has no finite value`)
    known.set(line.name, value)
    return { ...line, value }
  })
}

function evaluate(expression: string, known: ReadonlyMap<string, number>) {
  // A comma followed by three digits inside a number groups thousands; any other separates values.
  const tokens = expression.match(/\$?\d{1,3}(?:,\d{3})+(?:\.\d+)?|\$?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[A-Za-z_]\w*|[-+*/^(),%]|\S/gi) ?? []
  const fail = (at: string | undefined) => new Error(at === undefined ? `"${expression}" is not finished` : `"${expression}": did not expect "${at}"`)
  const peek = (): string | undefined => tokens[0]
  const next = () => tokens.shift()
  const expect = (token: string) => {
    const got = next()
    if (got !== token) throw fail(got)
  }
  const add = (): number => {
    let value = multiply()
    while (peek() === "+" || peek() === "-") value = next() === "+" ? value + multiply() : value - multiply()
    return value
  }
  const multiply = (): number => {
    let value = sign()
    while (peek() === "*" || peek() === "/") value = next() === "*" ? value * sign() : value / sign()
    return value
  }
  // -2^2 is -(2^2), as written on paper.
  const sign = (): number => {
    if (peek() === "-") return next(), -sign()
    if (peek() === "+") return next(), sign()
    return power()
  }
  const power = (): number => {
    const base = percent()
    return peek() === "^" ? (next(), base ** sign()) : base
  }
  const percent = (): number => {
    const value = atom()
    return peek() === "%" ? (next(), value / 100) : value
  }
  const atom = (): number => {
    const token = next()
    if (token === undefined) throw fail(token)
    if (token === "(") {
      const value = add()
      expect(")")
      return value
    }
    if (/^[$\d.]/.test(token) && Number.isFinite(Number(token.replace(/[$,]/g, "")))) return Number(token.replace(/[$,]/g, ""))
    if (!/^[A-Za-z_]/.test(token)) throw fail(token)
    if (peek() !== "(") {
      const value = known.get(token)
      if (value === undefined) throw new Error(`"${expression}": no earlier sum is named "${token}"`)
      return value
    }
    const fn = Object.hasOwn(FUNCTIONS, token.toLowerCase()) ? FUNCTIONS[token.toLowerCase()]! : undefined
    if (!fn) throw new Error(`"${expression}": there is no "${token}"; there are ${Object.keys(FUNCTIONS).join(", ")}`)
    next()
    const values = [add()]
    while (peek() === ",") {
      next()
      values.push(add())
    }
    expect(")")
    return fn(...values)
  }
  const value = add()
  if (tokens.length) throw fail(peek())
  return value
}
