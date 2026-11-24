import { describe, expect, test } from "bun:test"
import { oddsProblems, touchMath, tradeMath } from "../src/calc"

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
