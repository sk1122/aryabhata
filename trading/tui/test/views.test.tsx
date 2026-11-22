/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import type { Result } from "@aryabhata/functions"
import { parseThemeDocument, resolveThemeDocument } from "@opencode/theme/tui"
import { testRender } from "@opentui/solid"
import opencode from "../../../packages/tui/src/theme/assets/v2/aryabhata.json" with { type: "json" }
import { Widget } from "../src/widgets"

const theme = resolveThemeDocument(parseThemeDocument(opencode), "dark")

async function draw(result: Result, width: number) {
  const app = await testRender(
    () => <Widget result={result} width={width} height={36} theme={theme} act={{ run: () => {} }} />,
    { width, height: 40 },
  )
  await app.renderOnce()
  const frame = app.captureCharFrame()
  app.renderer.destroy()
  return frame
}

const at = "2026-11-22T06:50:00.000Z"
const result = (fn: string, data: unknown): Result => ({ fn, title: fn, notice: "", text: "", data })

const thesis = result("thesis", {
  id: "wet-january",
  title: "Wet January",
  statement: "January is wetter than the market thinks",
  horizon: "Jan 2026",
  kill: "A dry first week",
  status: "draft",
  notes: "",
  file: "/data/theses/wet-january.md",
  markets: [{ ticker: "RAIN-TMRW-JAN26.Y", name: "Will it rain tomorrow? — Yes", you: 0.62, market: 0.42 }],
  claims: [
    { id: "wet-january/c1", text: "A storm by the 3rd", ticker: "RAIN-TMRW-JAN26.Y", for: 2, against: 1 },
    { id: "wet-january/c2", text: "The front stalls over the coast", parentId: "wet-january/c1", for: 0, against: 0 },
  ],
})

const view = result("view", {
  ticker: "RAIN-TMRW-JAN26.Y",
  name: "Will it rain tomorrow? — Yes",
  forecasts: [{ probability: 0.62, marketPrice: 0.42, at }],
  prices: [0.4, 0.41, 0.43, 0.42, 0.45].map((p, i) => ({ t: new Date(Date.UTC(2026, 10, 15 + i)).toISOString(), p })),
  theses: [{ id: "wet-january", title: "Wet January", status: "active" }],
  evidence: [{ direction: "for", strength: "strong", summary: "Model shows a front", source: "https://example.com/x", at }],
  market: 0.45,
})

const record = result("record", {
  count: 3,
  pending: 2,
  brier: 0.12,
  marketBrier: 0.2,
  skill: 0.08,
  recent: [{ ticker: "RAIN-TMRW-JAN26.Y", probability: 0.8, marketPrice: 0.42, outcome: 1, brier: 0.04 }],
})

describe.each([80, 160])("view widgets at %i columns", (width) => {
  test("thesis card: status, statement, markets with your number, claims as a tree with evidence counts", async () => {
    const frame = await draw(thesis, width)
    expect(frame).toContain("● draft")
    expect(frame).toContain("January is wetter than the market thinks")
    expect(frame).toContain("wrong if A dry first week")
    expect(frame).toMatch(/42\.0¢\s+you\s+62%/)
    expect(frame).toContain("• A storm by the 3rd")
    expect(frame).toContain("+2")
    expect(frame).toContain("−1")
    expect(frame).toContain("  └ The front stalls over the coast")
  })

  test("my view: you against the market, the dotted forecast line, theses and evidence", async () => {
    const frame = await draw(view, width)
    expect(frame).toContain("You 62%   Market 45.0¢   +17.0 pts")
    expect(frame).toContain("┄")
    expect(frame).toContain("Wet January")
    expect(frame).toContain("▲ Model shows a front")
    expect(frame).toContain("example.com")
  })

  test("track record leads with skill against the market", async () => {
    const frame = await draw(record, width)
    expect(frame).toContain("Skill vs market  0.080")
    expect(frame).toContain("Your Brier 0.120 · market 0.200 · 3 scored · 2 open")
    expect(frame).toContain("Too few to judge yet")
  })

  test("no line is wider than the panel", async () => {
    for (const r of [thesis, view, record]) {
      const frame = await draw(r, width)
      expect(frame.split("\n").every((line) => line.trimEnd().length <= width)).toBe(true)
    }
  })
})
