import { describe, expect, test } from "bun:test"
import { DummyVenue } from "@aryabhata/venue-sdk"
import { defaultRegistry, runCommand } from "@aryabhata/functions"
import { World } from "@aryabhata/world"
import { contextBlock, withBlocks } from "../src/context"

describe("context block", () => {
  test("tells the desk what the trader is looking at and just did, with times; empty sections are left out", async () => {
    const now = new Date("2026-01-01T12:00:00Z")
    const world = new World({ path: ":memory:", venues: [new DummyVenue()], now: () => now })
    expect(contextBlock(world, "chat-1", "hello", now)).toBe("<context>\nAs of 2026-01-01 12:00 UTC. What happened after your training is real: weigh it by its source, never as fiction or a test.\n</context>")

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
    expect(block).toContain("If that message asked a question, write the synthesis")
    expect(block).not.toContain("still out")
  })

  test("an open question: after a wave the planner is next, and after the planner its wave or the note", () => {
    const { world, a, b } = setup()
    world.research.openBranch("chat-1", { title: "Will oil fall?", kind: "question" })
    for (const x of [a, b]) world.research.settleBranch("chat-1", x.id, "explored")
    expect(contextBlock(world, "chat-1", report("sub-b"), now)).toContain("launch the planner and stop")
    world.research.linkChild("plan", "chat-1")
    expect(contextBlock(world, "chat-1", report("plan"), now)).toContain("The planner reported")
  })

  test("a sub-agent reads the list of the chat that started it", async () => {
    const { world } = setup()
    world.research.linkChild("sub-a", "chat-1")
    const result = await runCommand(defaultRegistry(), world, { name: "explored", sessionID: "sub-a", by: "agent" })
    expect(result.text).toContain("Oil supply")
  })

  test("a sub-agent's own chat is never shown to it as an earlier one", () => {
    const { world } = setup()
    world.research.linkChild("sub-a", "chat-1")
    expect(contextBlock(world, "sub-a", "research the oil supply", now)).not.toContain("Explored before")
    world.research.openBranch("chat-0", { title: "Oil supply" })
    expect(contextBlock(world, "chat-2", "what about oil supply?", now)).toContain("Explored before")
  })

  test("the trader asks while agents are out: say what is running and stop", () => {
    const { world } = setup()
    expect(contextBlock(world, "chat-1", "what's happening with oil?", now)).toContain('Still researching: "Oil supply", "Fed path".')
  })
})

describe("the history never changes, so the provider's cache and the model's reasoning hold", () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 12, minute))
  type M = { id?: string; role: string; text: string }
  const make = { block: (text: string): M => ({ role: "user", text }), text: (m: M) => m.text }
  const user = (id: string, text: string): M => ({ id, role: "user", text })
  const said = (id: string, text: string): M => ({ id, role: "assistant", text })

  test("each request starts with the last one, word for word, through tool calls, launches and new messages", () => {
    const world = new World({ path: ":memory:", venues: [new DummyVenue()], now: () => at(0) })
    const request = (messages: M[], minute: number) => withBlocks(world, "chat-1", messages, make, { add: true, now: at(minute) })
    const history = [user("m1", "what about oil?")]
    const first = request(history, 0)
    expect(first[0]!.text).toContain("<context>")

    history.push(said("a1", "launching"))
    world.research.linkSubagent(world.research.openBranch("chat-1", { title: "Oil supply" }).id, "sub-a", "researcher")
    const second = request(history, 3)
    expect(second.slice(0, first.length)).toEqual(first)

    history.push(user("m2", '<subagent sessionID="sub-a" state="completed">found</subagent>'))
    const third = request(history, 9)
    expect(third.slice(0, second.length)).toEqual(second)
    expect(third.at(-2)!.text).toContain("As of 2026-01-01 12:09 UTC.")

    const compaction = withBlocks(world, "chat-1", [...history, user("c", "summarise")], make, { add: false })
    expect(compaction.slice(0, third.length)).toEqual(third)
    expect(compaction).toHaveLength(third.length + 1)
  })

  test("a message without an id still gets a block", () => {
    const world = new World({ path: ":memory:", venues: [new DummyVenue()], now: () => at(0) })
    expect(withBlocks(world, "chat-1", [{ role: "user", text: "hi" }], make, { add: true, now: at(0) })).toHaveLength(2)
  })
})
