import { expect, test } from "bun:test"
import { liquidityLines, openingNote } from "../src/functions"

test("says what traded and whether makers are paid, and nothing when the venue does not say", () => {
  expect(liquidityLines({})).toEqual([])
  expect(liquidityLines({ tradedUsd: 0 })[0]).toContain("Nothing has traded")
  expect(liquidityLines({ tradedUsd: 60, makerRewardUsd: 40 })[0]).toContain("$60.00 traded in this market since it was listed. The venue pays makers $40 a day")
})

test("a new market's opening 50 cents is flagged; an old market or a real opening is not", () => {
  const at = (hour: number, close: number) => ({ time: new Date(Date.UTC(2026, 10, 23, hour)), close })
  const listed = { listedAt: "2026-11-23T02:22:13Z" }
  expect(openingNote(listed, [at(3, 0.5), at(5, 0.855)])).toContain("such as 85.5")
  expect(openingNote(listed, [at(3, 0.86), at(5, 0.85)])).not.toContain("placeholder")
  expect(openingNote({ listedAt: "2026-01-01T00:00:00Z" }, [at(3, 0.5), at(5, 0.855)])).toBe("")
  expect(openingNote({}, [at(3, 0.5)])).toBe("")
})
