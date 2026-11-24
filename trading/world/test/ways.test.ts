import { describe, expect, test } from "bun:test"
import { DummyVenue } from "@aryabhata/venue-sdk"
import { World } from "../src"

const setup = () => {
  const world = new World({ path: ":memory:", venues: [new DummyVenue()] })
  const question = world.research.openBranch("chat", { title: "Will pump prices fall?", kind: "question" })
  return { research: world.research, question }
}

describe("ways of looking into a question", () => {
  test("a way already on the list, in other words or under another route, is the same way", () => {
    const { research, question } = setup()
    const first = research.openBranch("chat", { title: "Retailer margins per litre from broker notes", kind: "way", parent: question.id })
    const other = research.openBranch("chat", { title: "Minister statements", kind: "way", parent: question.id, origin: "Jefferies note" })
    expect(research.openBranch("chat", { title: "Broker notes: retailer margins per litre", kind: "way", parent: other.id }).id).toBe(first.id)
    expect(other.origin).toBe("Jefferies note")
  })

  test("numbers keep ways apart, another question keeps its own, and a second go is its own way", () => {
    const { research, question } = setup()
    const a = research.openBranch("chat", { title: "What a 25 point hike does", kind: "way", parent: question.id })
    expect(research.openBranch("chat", { title: "What a 50 point hike does", kind: "way", parent: question.id }).id).not.toBe(a.id)
    const next = research.openBranch("chat", { title: "Another question", kind: "question" })
    expect(research.openBranch("chat", { title: "What a 25 point hike does", kind: "way", parent: next.id }).id).not.toBe(a.id)
    expect(research.openBranch("chat", { title: "What a 25 point hike does", kind: "way", parent: question.id, again: true }).id).not.toBe(a.id)
  })

  test("possibilities are never merged by wording", () => {
    const { research, question } = setup()
    const a = research.openBranch("chat", { title: "Brent ends December below 80", parent: question.id, chance: 0.2 })
    expect(research.openBranch("chat", { title: "December Brent ends below 80", parent: question.id, chance: 0.2 }).id).not.toBe(a.id)
  })
})

describe("angles", () => {
  test("one never looked at, or left to follow up, is a gap; nothing found is not", () => {
    const { research, question } = setup()
    const way = research.openBranch("chat", { title: "Earlier price falls", kind: "way", parent: question.id })
    research.cover("chat", { angle: "precedent", outcome: "nothing_found", note: "searched PPAC for 2014-16", agent: "researcher", branchId: way.id })
    research.cover("chat", { angle: "actors", outcome: "follow_up", note: "search was down", agent: "researcher", branchId: way.id })
    const gaps = () => research.coverage(question.id).gaps.map((g) => g.angle)
    expect(gaps()).not.toContain("precedent")
    expect(gaps()).toContain("actors")
    expect(gaps()).toContain("rules")
    research.cover("chat", { angle: "actors", outcome: "found", note: "Puri, 19 Nov", agent: "researcher", branchId: way.id })
    expect(gaps()).not.toContain("actors")
  })

  test("what a route covers goes to its own question, even after another is opened", () => {
    const { research, question } = setup()
    const way = research.openBranch("chat", { title: "Excise", kind: "way", parent: question.id })
    const next = research.openBranch("chat", { title: "What about gold?", kind: "question" })
    research.cover("chat", { angle: "rules", outcome: "found", note: "gazette", agent: "researcher", branchId: way.id })
    expect(research.coverage(question.id).entries).toHaveLength(1)
    expect(research.coverage(next.id).entries).toHaveLength(0)
    expect(research.question("chat")?.id).toBe(next.id)
  })

  test("each report is kept once under its route, for this chat only", () => {
    const { research, question } = setup()
    const way = research.openBranch("chat", { title: "Excise", kind: "way", parent: question.id })
    expect(research.keepReport(way.id, "m1", "found a lead in the gazette")).toBe(true)
    expect(research.keepReport(way.id, "m1", "again")).toBe(false)
    expect(research.keepReport(way.id, "m2", "a follow-up")).toBe(true)
    expect(research.reports("chat").map((r) => [r.branch.id, r.text])).toEqual([[way.id, "found a lead in the gazette"], [way.id, "a follow-up"]])
    expect(research.reports("other")).toEqual([])
  })

  test("everything already run in the chat can be read back, by route", () => {
    const { research, question } = setup()
    const way = research.openBranch("chat", { title: "Excise", kind: "way", parent: question.id })
    research.addStep(way.id, "search", "India fuel excise")
    research.addStep(way.id, "evidence", "a note")
    expect(research.tried("chat").map((t) => t.step.text)).toEqual(["India fuel excise"])
  })
})
