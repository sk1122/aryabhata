import { describe, expect, test } from "bun:test"
import { DummyVenue } from "@aryabhata/venue-sdk"
import { World } from "@aryabhata/world"
import { contextBlock } from "../src/context"

describe("context block", () => {
  test("tells the desk what the trader is looking at and just did, with times; empty sections are left out", async () => {
    const now = new Date("2026-01-01T12:00:00Z")
    const world = new World({ path: ":memory:", venues: [new DummyVenue()], now: () => now })
    expect(contextBlock(world, "chat-1", "hello", now)).toBe("<context>\nNow: 2026-01-01 12:00 UTC.\n</context>")

    await world.search("rain")
    await world.quote("dummy:RAIN.Y")
    world.setFocus("chat-1", "dummy:RAIN.Y")
    world.research.log("chat-1", { fn: "chart", notice: "RAIN-TMRW-JAN26.Y 1w: 40.0¢ → 42.0¢" })
    world.research.openBranch("chat-1", { title: "Rain tomorrow in the city" })
    world.research.openBranch("chat-0", { title: "Rain and city flooding" })
    const block = contextBlock(world, "chat-1", "will the rain cause city flooding?", now)
    expect(block).toContain('Looking at: RAIN-TMRW-JAN26.Y "Will it rain tomorrow?" 42.0¢')
    expect(block).toContain("The trader just did: RAIN-TMRW-JAN26.Y 1w: 40.0¢ → 42.0¢ (2026-01-01 12:00 UTC).")
    expect(block).toContain("This chat's exploration: 0 explored, 1 open, 0 ruled out.")
    expect(block).toContain('Explored before in other chats: "Rain and city flooding"')
    expect(block).not.toContain("Book")
  })
})

describe("waking the desk as sub-agents report", () => {
  const now = new Date("2026-01-01T12:00:00Z")
  const report = (sessionID: string) => `<subagent sessionID="${sessionID}" state="completed" description="x">\nfound things\n</subagent>`
  const setup = () => {
    const world = new World({ path: ":memory:", venues: [new DummyVenue()], now: () => now })
    const a = world.research.openBranch("chat-1", { title: "Oil supply" })
    const b = world.research.openBranch("chat-1", { title: "Fed path" })
    world.research.linkSubagent(a.id, "sub-a", "researcher")
    world.research.linkSubagent(b.id, "sub-b", "researcher")
    return { world, a, b }
  }

  test("an agent reports while another is out: one line, no synthesis yet", () => {
    const { world } = setup()
    const block = contextBlock(world, "chat-1", report("sub-a"), now)
    expect(block).toContain('An agent just reported; still out: "Fed path".')
    expect(block).not.toContain("last agent out")
  })

  test("the last agent reports: write the synthesis across every report", () => {
    const { world, a } = setup()
    world.research.settleBranch("chat-1", a.id, "explored")
    const block = contextBlock(world, "chat-1", report("sub-b"), now)
    expect(block).toContain("That was the last agent out. Now write the synthesis")
    expect(block).not.toContain("still out")
  })

  test("the trader asks while agents are out: say what is running and stop", () => {
    const { world } = setup()
    expect(contextBlock(world, "chat-1", "what's happening with oil?", now)).toContain('Still researching: "Oil supply", "Fed path".')
  })
})
