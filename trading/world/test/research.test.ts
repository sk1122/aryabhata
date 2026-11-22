import { describe, expect, test } from "bun:test"
import { mkdtempSync } from "fs"
import os from "os"
import path from "path"
import { DummyVenue, type Instrument, type Quote } from "@aryabhata/venue-sdk"
import { World } from "../src"

/** A venue with one event of three markets (a ladder over dates), and prices that can move. */
class LadderVenue extends DummyVenue {
  readonly prices: Record<string, number> = { "dummy:MAR": 0.1, "dummy:JUN": 0.3, "dummy:SEP": 0.5 }
  private readonly ladder: Instrument[] = (["MAR", "JUN", "SEP"] as const).map((month, index) => ({
    id: `dummy:${month}`,
    venue: "dummy",
    type: "outcome",
    symbol: month,
    name: `Fed cut by ${month}? — Yes`,
    quoteCurrency: "USD",
    eventId: `dummy:event-${month}`,
    outcome: "Yes",
    terms: { question: `Fed cut by ${month}?`, endDate: `2027-0${3 * index + 3}-30T00:00:00Z` },
    active: true,
    group: { id: "dummy:group:cut", title: "Fed rate cut by…?", label: `${month} Meeting`, exclusive: false, volume: 1_000_000 },
  }))

  override async search() {
    return this.ladder
  }
  override async instrument(id: string) {
    return this.ladder.find((i) => i.id === id)!
  }
  override async quotes(ids: string[]): Promise<Quote[]> {
    return ids.map((id) => ({ instrumentId: id, mid: this.prices[id], bid: this.prices[id], ask: this.prices[id], asOf: new Date(), source: "dummy:quotes" }))
  }
}

function setup() {
  const venue = new LadderVenue()
  const clock = { now: new Date("2026-11-22T12:00:00Z") }
  const world = new World({
    path: ":memory:",
    venues: [venue],
    now: () => clock.now,
    freshness: { quote: 0 },
    thesesDir: mkdtempSync(path.join(os.tmpdir(), "aryabhata-research-")),
  })
  return { world, research: world.research, venue, clock }
}

describe("groups", () => {
  test("a search stores each event's markets with their labels, in venue order", async () => {
    const { world } = setup()
    await world.search("fed")
    const group = world.group("dummy:group:cut")!
    expect(group).toMatchObject({ title: "Fed rate cut by…?", exclusive: false, volume: 1_000_000 })
    expect(group.members.map((m) => m.label)).toEqual(["MAR Meeting", "JUN Meeting", "SEP Meeting"])
    expect(world.groupOf("dummy:JUN")).toBe("dummy:group:cut")
  })
})

describe("notes", () => {
  test("notes are dated lines per market; the same line is not added twice", async () => {
    const { world, research } = setup()
    await world.search("fed")
    const ticker = world.storedTicker("dummy:JUN")!.ticker
    research.addNote(ticker, "An announced cut that is later reversed still counts.")
    research.addNote(ticker, "An announced cut that is later reversed still counts.")
    research.addNote(ticker, "Moved 8 pts on the November CPI print.")
    expect(research.note("dummy:JUN")!.body).toBe(
      "- 2026-11-22: An announced cut that is later reversed still counts.\n- 2026-11-22: Moved 8 pts on the November CPI print.",
    )
  })
})

describe("causal map", () => {
  test("links join markets and drivers; linking a pair again updates it", async () => {
    const { world, research } = setup()
    await world.search("fed")
    const ticker = world.storedTicker("dummy:JUN")!.ticker
    const first = research.link({ from: "Sticky core inflation", to: ticker, effect: "lowers", strength: "medium", why: "Keeps the Fed on hold.", by: "desk" })
    expect(first.created).toBe(true)
    expect(first.link).toMatchObject({ status: "proposed", from: { kind: "driver", title: "Sticky core inflation" }, to: { kind: "market", title: "Fed cut by JUN?" } })
    const again = research.link({ from: "sticky core inflation", to: `"${ticker}"`, effect: "lowers", strength: "strong", why: "Core PCE 3.1%.", by: "desk" })
    expect(again).toMatchObject({ created: false, link: { id: first.link.id, strength: "strong" } })
    expect(research.links()).toHaveLength(1)
  })

  test("accepting, retiring and reading around a market", async () => {
    const { world, research } = setup()
    await world.search("fed")
    const jun = world.storedTicker("dummy:JUN")!.ticker
    const sep = world.storedTicker("dummy:SEP")!.ticker
    const a = research.link({ from: "Sticky core inflation", to: jun, effect: "lowers", strength: "medium", why: "hold", by: "desk" }).link
    const b = research.link({ from: jun, to: sep, effect: "raises", strength: "strong", why: "same cycle", by: "desk" }).link
    research.accept([a.id])
    research.retire(b.id, "Markets decoupled after the guidance change.")
    const around = research.around(jun)!
    expect(around.causes.map((l) => [l.from.title, l.status])).toEqual([["Sticky core inflation", "accepted"]])
    expect(around.effects).toEqual([])
    // Linking a retired pair brings it back as a proposal.
    expect(research.link({ from: jun, to: sep, effect: "raises", strength: "weak", why: "again", by: "desk" }).link.status).toBe("proposed")
  })
})

describe("explorations", () => {
  test("a chat opens possibilities, rules some out with a reason, and sees when a market moved", async () => {
    const { world, research, venue } = setup()
    await world.search("fed")
    await world.quotes(["dummy:JUN"])
    const root = research.openBranch("chat-1", { title: "What does the Fed do next year?" })
    const cut = research.openBranch("chat-1", { title: "Cut by June", parent: root.id, ticker: world.storedTicker("dummy:JUN")!.ticker })
    research.openBranch("chat-1", { title: "Hike again", parent: root.id })
    expect(research.openBranch("chat-1", { title: "cut by june", parent: root.id }).id).toBe(cut.id)
    expect(() => research.settleBranch("chat-1", cut.id, "ruled_out")).toThrow("say why")
    research.settleBranch("chat-1", cut.id, "explored")
    expect(research.tree("chat-1").find((b) => b.id === cut.id)!.stale).toBe(false)
    venue.prices["dummy:JUN"] = 0.4
    await world.quotes(["dummy:JUN"])
    expect(research.tree("chat-1").find((b) => b.id === cut.id)!.stale).toBe(true)
    expect(() => research.settleBranch("chat-2", cut.id, "open")).toThrow("no branch")
  })

  test("another chat on the same topic finds the earlier exploration", () => {
    const { research } = setup()
    research.openBranch("chat-1", { title: "Iran situation and Hormuz shipping" })
    expect(research.related("what is going on with Iran and Hormuz now?", "chat-2")).toEqual([
      expect.objectContaining({ sessionID: "chat-1", explored: 0, open: 1 }),
    ])
    expect(research.related("bitcoin halving", "chat-2")).toEqual([])
    expect(research.related("Iran Hormuz", "chat-1")).toEqual([])
  })
})

describe("evidence rules", () => {
  test("evidence must bear on something, cite the article itself, and is not stored twice", async () => {
    const { world } = setup()
    await world.search("fed")
    const base = { direction: "for" as const, strength: "medium" as const, summary: "Core PCE 3.1% in October", sourceKind: "web" as const, addedBy: "desk" }
    expect(() => world.views.addEvidence({ ...base, sourceUrl: "https://bea.gov/news/pce" })).toThrow("must bear on something")
    expect(() => world.views.addEvidence({ ...base, target: "dummy:JUN", sourceUrl: "https://www.cbsnews.com" })).toThrow("home page")
    const saved = world.views.addEvidence({ ...base, target: "dummy:JUN", sourceUrl: "https://bea.gov/news/2026/pce-october" })
    expect(world.views.addEvidence({ ...base, target: "dummy:JUN", sourceUrl: "https://bea.gov/news/2026/pce-october" }).id).toBe(saved.id)
    const link = world.research.link({ from: "Sticky core inflation", to: "dummy:JUN", effect: "lowers", strength: "medium", why: "hold", by: "desk" }).link
    world.views.addEvidence({ ...base, linkId: link.id, sourceUrl: "https://bea.gov/news/2026/pce-october" })
    expect(world.research.linkById(link.id)!.evidence).toBe(1)
  })
})

describe("evidence sources", () => {
  test("a search-engine page is not a source", async () => {
    const { world } = setup()
    await world.search("fed")
    expect(() =>
      world.views.addEvidence({
        target: "dummy:JUN",
        direction: "for",
        strength: "weak",
        summary: "headline",
        sourceUrl: "https://news.google.com/rss/search?q=Mojtaba+Khamenei",
        sourceKind: "web",
        addedBy: "researcher",
      }),
    ).toThrow("search page")
  })
})
