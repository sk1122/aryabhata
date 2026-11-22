import { describe, expect, test } from "bun:test"
import { groupShape, labelValue } from "../src"

describe("group shape", () => {
  test("dates: month and meeting labels make a ladder over time", () => {
    expect(groupShape(["January Meeting", "March Meeting", "June Meeting"])).toBe("dates")
    expect(groupShape(["December 31, 2026", "June 30, 2027"])).toBe("dates")
    expect(groupShape(["Q1 2027", "Q2 2027", "Q3 2027"])).toBe("dates")
  })

  test("numbers: thresholds, ranges and counts make a ladder over values", () => {
    expect(groupShape(["↑ $80", "↑ $100", "↓ $70"])).toBe("numbers")
    expect(groupShape(["$80-90", "$90-100", "$100+"])).toBe("numbers")
    expect(groupShape(["0", "1", "2", "3", "4 or more"])).toBe("numbers")
    expect(groupShape(["<2%", "2.5%", "3%"])).toBe("numbers")
  })

  test("options: anything else, and a single market", () => {
    expect(groupShape(["25 bps increase", "No change", "25 bps decrease", "50+ bps decrease"])).toBe("options")
    expect(groupShape(["Hike-Hike-Hike", "Hike-Pause-Hike"])).toBe("options")
    expect(groupShape(["Will it rain?"])).toBe("options")
    expect(groupShape([undefined])).toBe("options")
  })

  test("label values sort a numeric ladder", () => {
    expect(labelValue("↑ $100")).toBe(100)
    expect(labelValue("$80-90")).toBe(80)
    expect(labelValue("2.5k")).toBe(2500)
    expect(labelValue("1,200")).toBe(1200)
    expect(labelValue("no number")).toBeUndefined()
  })
})
