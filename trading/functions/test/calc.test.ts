import { describe, expect, test } from "bun:test"
import { oddsProblems, sums, touchMath, tradeMath } from "../src/calc"

describe("trade maths", () => {
  test("a 28 cent share with the venue's 5% p(1-p) fee breaks even just over 29%", () => {
    const fee = 0.05 * 0.28 * 0.72
    const m = tradeMath(0.28, fee, 0.35)
    expect(m.breakEven).toBeCloseTo(0.29008)
    expect(m.win).toBeCloseTo(0.70992)
    expect(m.ev).toBeCloseTo(0.05992)
  })
})

describe("the chance of touching a level", () => {
  test("WTI at 79.76 touching 75 in five sessions, checked against a simulation", () => {
    const touch = touchMath({ spot: 79.76, level: 75, vol: 0.4, days: 5, daysPerYear: 252 })
    expect(touch.touch).toBeCloseTo(0.2796, 2)
    expect(touch.end).toBeLessThan(touch.touch)
  })

  test("a level below and one above both work, and a far level is out of reach", () => {
    expect(touchMath({ spot: 100, level: 101, vol: 0.4, days: 21, daysPerYear: 252 }).touch).toBeGreaterThan(0.85)
    expect(touchMath({ spot: 100, level: 60, vol: 0.2, days: 5, daysPerYear: 252 }).touch).toBeLessThan(0.001)
  })
})

describe("odds that hold together", () => {
  const odds = (...chances: number[]) => chances.map((chance, i) => ({ label: `o${i}`, chance }))

  test("a full set may be off by rounding, 98 to 102%, but no more", () => {
    expect(oddsProblems({ name: "x", kind: "all", odds: odds(0.51, 0.51) })).toEqual([])
    expect(oddsProblems({ name: "x", kind: "all", odds: odds(0.85, 0.25) })[0]).toContain("110%")
    expect(oddsProblems({ name: "x", kind: "all", odds: odds(0.5, 0.3) })[0]).toContain("80%")
    expect(oddsProblems({ name: "x", kind: "some", odds: odds(0.5, 0.3) })).toEqual([])
  })

  test("a later date can't be less likely than an earlier one", () => {
    expect(oddsProblems({ name: "x", kind: "ladder", odds: odds(0.2, 0.5, 0.4) })[0]).toContain("can't be less likely")
  })
})

describe("plain sums", () => {
  const value = (expression: string) => sums([{ name: "x", expression }])[0]!.value

  test("figures as they are read, in the order written on paper", () => {
    expect(value("7.0 - 4.65")).toBeCloseTo(2.35)
    expect(value("$1,234.5 + 1,000,000")).toBeCloseTo(1001234.5)
    expect(value("7% - 4.65%")).toBeCloseTo(0.0235)
    expect(value("2 + 3 * 4 ^ 2 / 8")).toBe(8)
    expect(value("-2^2")).toBe(-4)
    expect(value("2^-1")).toBe(0.5)
    expect(value("2^3^2")).toBe(512)
    expect(value("(1.76 + 2.39 + 2.46 + 2.70)")).toBeCloseTo(9.31)
    expect(value("mean(39, 51, 77) - min(1, 2)")).toBeCloseTo(54.6667, 3)
    expect(value("10 - 3 - 2")).toBe(5)
  })

  test("a later sum uses an earlier one", () => {
    const [, second] = sums([
      { name: "spread", expression: "7 - 4.65" },
      { name: "wider", expression: "(spread - 2) * 100" },
    ])
    expect(second!.value).toBeCloseTo(35)
  })

  test("anything it can't read exactly is refused, never guessed, and nothing is run", () => {
    for (const bad of ["1 +", "2 3", "(1", "1 / 0", "later * 2", "process.exit(1)", "constructor(1)", "1;2", "ln(0)", "1,23 + 1", ""]) expect(() => value(bad)).toThrow()
  })
})
