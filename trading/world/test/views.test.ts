import { describe, expect, test } from "bun:test"
import { mkdtempSync, readFileSync, utimesSync, writeFileSync } from "fs"
import os from "os"
import path from "path"
import { DummyVenue } from "@aryabhata/venue-sdk"
import { parseThesisFile, World } from "../src"

function setup() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "aryabhata-views-"))
  const clock = { now: new Date("2026-01-01T00:00:00Z") }
  const world = new World({ path: ":memory:", venues: [new DummyVenue()], now: () => clock.now, thesesDir: dir })
  return { world, views: world.views, dir, clock }
}

describe("forecasts", () => {
  test("a forecast stores the market price at that moment", async () => {
    const { world, views } = setup()
    await world.search("rain")
    const forecast = await views.forecast({ target: "dummy:RAIN.Y", probability: 0.62 })
    expect(forecast).toMatchObject({ target: "dummy:RAIN.Y", probability: 0.62, marketPrice: 0.42, marketSource: "dummy:quotes" })
    expect(forecast.marketAsOf).toBeInstanceOf(Date)
  })

  test("forecasts and evidence can be neither changed nor deleted", async () => {
    const { world, views } = setup()
    await views.forecast({ target: "dummy:RAIN.Y", probability: 0.5 })
    views.addEvidence({ target: "dummy:RAIN.Y", direction: "for", strength: "weak", summary: "clouds", sourceKind: "note", addedBy: "trader" })
    const db = (world as unknown as { db: import("bun:sqlite").Database }).db
    expect(() => db.run("update forecast set probability = 0.9")).toThrow("append-only")
    expect(() => db.run("delete from forecast")).toThrow("append-only")
    expect(() => db.run("update evidence set summary = 'x'")).toThrow("append-only")
    expect(() => db.run("delete from evidence")).toThrow("append-only")
  })

  test("probabilities outside 0..1 are refused", async () => {
    const { views } = setup()
    await expect(views.forecast({ target: "dummy:RAIN.Y", probability: 1.2 })).rejects.toThrow("between 0 and 1")
  })
})

describe("evidence for a thesis still forming", () => {
  test("is kept with its question, joins the forming thesis, and goes with it when saved", () => {
    const { world, views } = setup()
    const question = world.research.openBranch("chat", { title: "Where does the AI build-out lead?", kind: "question" })
    const base = { direction: "for" as const, lr: 1.5, sourceKind: "note" as const, addedBy: "researcher", sessionID: "chat" }
    const fact = views.addEvidence({ ...base, summary: "Alphabet bought back nothing", branchId: question.id, sourceRank: "primary" })
    expect(fact.sourceRank).toBe("primary")
    const other = views.addEvidence({ ...base, summary: "something else", branchId: question.id })
    const draft = views.saveDraft({ sessionID: "chat", title: "Claims re-rank", statement: "s", markets: [], body: "b" })
    views.linkDraftEvidence(draft.id, [fact.id, fact.id])
    expect(views.evidence({ draftId: draft.id }).map((e) => e.id)).toEqual([fact.id])
    const thesis = views.createThesis({ title: "Claims re-rank", statement: "s", markets: [] })
    expect(views.evidence({ thesisId: thesis.id })).toEqual([])
    views.settleDraft(draft.id, "saved", thesis.id)
    expect(views.evidence({ thesisId: thesis.id }).map((e) => e.id)).toEqual([fact.id])
    expect(views.evidence({ thesisId: thesis.id, sessionID: "elsewhere" })).toEqual([])
    expect(other.id).not.toBe(fact.id)
  })
})

describe("the desk's forecast history", () => {
  test("keeps why and how each number was worked out", async () => {
    const { world, views } = setup()
    await world.search("rain")
    await views.addDeskForecast({ target: "dummy:RAIN.Y", probability: 0.3, rationale: "dry", because: "gauge", method: "rain.py, 20-day window" })
    expect(views.deskForecasts("dummy:RAIN.Y")[0]).toMatchObject({ own: 0.3, because: "gauge", method: "rain.py, 20-day window" })
  })
})

describe("user events and the track record", () => {
  test("the desk's own view is scored on what stood at resolution, and outcomes are stored as they come", async () => {
    const { world, views, clock } = setup()
    await world.search("rain")
    const db = (world as unknown as { db: import("bun:sqlite").Database }).db
    const record = (at: string, own: number, blend: number) =>
      db.run("insert into desk_forecast (target, probability, rationale, market_price, created_at, own) values ('dummy:RAIN.Y', ?, 'x', 0.42, ?, ?)", [blend, new Date(at).getTime(), own])
    record("2026-01-01T00:00:00Z", 0.8, 0.55)
    // Recorded after the event was decided: it can't count.
    record("2026-01-03T00:00:00Z", 1, 0.99)
    clock.now = new Date("2026-01-04T00:00:00Z")
    expect(await views.settle()).toBe(0)
    const venue = (world as unknown as { venues: Map<string, DummyVenue> }).venues.get("dummy")!
    venue.resolution = async (id) => ({ instrumentId: id, outcome: "Yes", payout: 1, resolvedAt: new Date("2026-01-02T00:00:00Z"), asOf: clock.now, source: "test" })
    expect(await views.settle()).toBe(1)
    expect(await views.settle()).toBe(0)
    const result = await views.record()
    expect(result.markets[0]).toMatchObject({ probability: 0.55, own: 0.8 })
    expect(result.own).toMatchObject({ of: 1, better: 1 })
    expect(result.own.brier).toBeCloseTo(0.04, 10)
    expect(result.open).toBe(0)
  })

  test("scores resolved forecasts against the market price at the time", async () => {
    const { world, views } = setup()
    await world.search("rain")
    // Market at 0.42 on the dummy venue; the trader says 0.8 and the event resolves YES.
    await views.forecast({ target: "dummy:RAIN.Y", probability: 0.8 })
    const own = views.createEvent({ title: "BTC above 120k on 31 Mar", rule: "Coinbase BTC-USD close at 2026-03-31 00:00 UTC > 120000" })
    expect(own.ticker).toBe("U:BTC-ABOVE-120K-ON-31-MAR")
    await views.forecast({ target: own.id, probability: 0.3 })

    // Nothing resolved yet: the dummy venue reports no resolution, the user event is open.
    expect((await views.record()).pending).toBe(2)

    views.resolveEvent(own.slug, "no")
    const record = await views.record()
    expect(record.scored).toHaveLength(1)
    expect(record.scored[0]!.brier).toBeCloseTo(0.09, 10) // (0.3 - 0)^2
    expect(record.scored[0]!.marketBrier).toBeUndefined() // a user event has no market price
    expect(record.pending).toBe(1)
    expect(() => views.resolveEvent(own.slug, "yes")).toThrow("already resolved")
  })

  test("skill is the market's Brier minus the trader's, over forecasts with a market price", async () => {
    const { world, views } = setup()
    await world.search("rain")
    await views.forecast({ target: "dummy:RAIN.Y", probability: 0.8 })
    // Resolve the dummy market YES by storing its resolution, as the venue would report it.
    const db = (world as unknown as { db: import("bun:sqlite").Database }).db
    db.run("insert into resolution (instrument_id, outcome, payout, resolved_at, source) values ('dummy:RAIN.Y', 'Yes', 1, 0, 'test')")
    const record = await views.record()
    expect(record.brier).toBeCloseTo(0.04, 10) // (0.8 - 1)^2
    expect(record.marketBrier).toBeCloseTo(0.3364, 10) // (0.42 - 1)^2
    expect(record.skill).toBeCloseTo(0.2964, 10)
  })
})

describe("theses", () => {
  test("a thesis is written to a Markdown file with its claims and markets", async () => {
    const { world, views } = setup()
    await world.search("rain")
    const thesis = views.createThesis({
      title: "Wet January",
      statement: "January is wetter than the market thinks",
      horizon: "Jan 2026",
      kill: "A dry first week",
      markets: ["dummy:RAIN.Y"],
    })
    views.addClaim(thesis.id, { text: "A storm arrives by the 3rd", target: "dummy:RAIN.Y" })
    const text = readFileSync(thesis.file, "utf8")
    const parsed = parseThesisFile(text)!
    expect(parsed).toMatchObject({ title: "Wet January", horizon: "Jan 2026", kill: "A dry first week", status: "active" })
    expect(parsed.markets).toEqual(["RAIN-TMRW-JAN26"])
    expect(parsed.claims).toEqual([{ id: "wet-january/c1", text: "A storm arrives by the 3rd", market: "RAIN-TMRW-JAN26", parent: undefined }])
  })

  test("an edit made to the file in another editor is read back", async () => {
    const { world, views } = setup()
    await world.search("rain")
    const thesis = views.createThesis({ title: "Wet January", statement: "wet" })
    const edited = readFileSync(thesis.file, "utf8")
      .replace("statement: wet", "statement: very wet")
      .replace("Notes go here.", "Watch the Tuesday forecast.")
      .replace("claims: []", "claims:\n  - text: Rain on the 2nd\n    market: RAIN-TMRW-JAN26.N")
    writeFileSync(thesis.file, edited)
    // Make sure the file's time differs from the one the harness recorded.
    const later = new Date(Date.now() + 5_000)
    utimesSync(thesis.file, later, later)
    const read = views.thesis("wet-january")!
    expect(read.statement).toBe("very wet")
    expect(read.notes).toBe("Watch the Tuesday forecast.")
    expect(read.claims.map((c) => [c.text, c.target])).toEqual([["Rain on the 2nd", "dummy:RAIN.N"]])
  })

  test("a new file dropped in the folder becomes a thesis", () => {
    const { views, dir } = setup()
    writeFileSync(path.join(dir, "hand-written.md"), "---\ntitle: Hand written\nstatement: from my editor\n---\n\nnotes\n")
    expect(views.thesis("hand-written")).toMatchObject({ title: "Hand written", statement: "from my editor", notes: "notes" })
  })

  test("evidence attaches to a claim and its thesis", async () => {
    const { world, views } = setup()
    await world.search("rain")
    const thesis = views.createThesis({ title: "Wet January", statement: "wet" })
    const claim = views.addClaim(thesis.id, { text: "Storm by the 3rd", target: "dummy:RAIN.Y" })
    views.addEvidence({ claimId: claim.id, direction: "for", strength: "strong", summary: "Model run shows a front", sourceUrl: "https://example.com/front", sourceKind: "web", addedBy: "researcher" })
    expect(views.evidence({ thesisId: thesis.id })).toEqual([
      expect.objectContaining({ claimId: claim.id, thesisId: thesis.id, target: "dummy:RAIN.Y", direction: "for", addedBy: "researcher" }),
    ])
    expect(() => views.addEvidence({ claimId: "nope/c9", direction: "for", strength: "weak", summary: "x", sourceKind: "note", addedBy: "t" })).toThrow("no claim")
  })

  test("theses are found by id or title, and the ones that include a market", async () => {
    const { world, views } = setup()
    await world.search("rain")
    const thesis = views.createThesis({ title: "Wet January", statement: "wet", markets: ["dummy:RAIN.Y"] })
    expect(views.thesis("Wet January")?.id).toBe(thesis.id)
    expect(views.thesesFor("dummy:RAIN.Y").map((t) => t.id)).toEqual([thesis.id])
    expect(views.setStatus(thesis.id, "closed").status).toBe("closed")
  })
})

describe("revising a thesis", () => {
  test("updates it in place, and a new wrong-if clears the old trigger", () => {
    const world = new World({ path: ":memory:", venues: [new DummyVenue()] })
    const thesis = world.views.createThesis({ title: "2027 inflection", statement: "the Fed hikes into a slowdown", kill: "core PCE ≤3.2%" })
    world.views.markKill(thesis.id, new Date())
    const updated = world.views.updateThesis(thesis.id, { kill: "core PCE m/m ≤0.2%" })
    expect(updated).toMatchObject({ id: thesis.id, title: "2027 inflection", statement: "the Fed hikes into a slowdown", kill: "core PCE m/m ≤0.2%" })
    expect(world.views.thesis(thesis.id)!.killTriggeredAt).toBeUndefined()
    expect(world.views.theses()).toHaveLength(1)
  })
})
