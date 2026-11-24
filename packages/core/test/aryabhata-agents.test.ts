// aryabhata: the trading agents replace the coding agents, and the engine's own
// permission evaluation enforces each agent's tool limits.
import { mkdtempSync } from "fs"
import os from "os"
import path from "path"
import { describe, expect } from "bun:test"
import { Effect, Layer } from "effect"
import { makeTradingPlugin } from "@aryabhata/plugin"
import { Agent } from "@opencode/core/agent"
import { Bus } from "@opencode/core/bus"
import { AppNodeBuilder } from "@opencode/core/effect/app-node-builder"
import { Location } from "@opencode/core/location"
import { Permission } from "@opencode/core/permission"
import { AgentPlugin } from "@opencode/core/plugin/agent"
import { AbsolutePath } from "@opencode/core/schema"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { Global } from "@opencode/util/global"
import { location } from "./fixture/location"
import { testEffect } from "./lib/effect"
import { agentHost, host } from "./plugin/host"

const testLocation = location({ directory: AbsolutePath.make("/project") })
const locationLayer = Layer.succeed(Location.Service, Location.Service.of(testLocation))
const data = mkdtempSync(path.join(os.tmpdir(), "aryabhata-agents-"))
const global = Global.make({ data, config: "/config", tmp: "/tmp/aryabhata" })
const globalLayer = Layer.succeed(Global.Service, Global.Service.of(global))

const it = testEffect(
  AppNodeBuilder.build(LayerNode.group([Agent.node, Bus.node, Location.node]), [
    Global.node.replace(globalLayer),
    Location.node.replace(locationLayer),
  ]) as unknown as Layer.Layer<unknown, never>,
)

/** What the trading plugin registered besides agents: its RPC handlers and its tools. */
const registered = {
  handlers: undefined as undefined | Record<string, (input: unknown, context: unknown) => Effect.Effect<unknown, unknown>>,
  tools: [] as { name: string }[],
  hooks: [] as string[],
}

const tradingHost = (agent: Agent.Interface) =>
  host({
    agent: agentHost(agent),
    rpc: Object.assign(
      () => {
        throw new Error("unused rpc.client")
      },
      {
        register: (_definition: unknown, handlers: typeof registered.handlers) =>
          Effect.sync(() => {
            registered.handlers = handlers
            return { dispose: Effect.void, events: { emit: () => Effect.void } }
          }),
      },
    ) as never,
    tool: {
      transform: (update: (editor: unknown) => void) =>
        Effect.sync(() => {
          registered.tools = []
          update({ add: (tool: { name: string }) => registered.tools.push(tool) })
        }),
      reload: () => Effect.die("unused tool.reload"),
      list: () => Effect.die("unused tool.list"),
      hook: ((name: string) =>
        Effect.sync(() => {
          registered.hooks.push(`tool.${name}`)
          return { dispose: Effect.void }
        })) as never,
    } as never,
    session: {
      hook: ((name: string) =>
        Effect.sync(() => {
          registered.hooks.push(name)
          return { dispose: Effect.void }
        })) as never,
    },
  })

const load = Effect.gen(function* () {
  const agent = yield* Agent.Service
  // Same order as the built-in plugin list: the engine's agents first, then ours.
  yield* AgentPlugin.Plugin.effect(host({ agent: agentHost(agent) }))
  yield* makeTradingPlugin({ panel: Effect.succeed(false) }).effect(tradingHost(agent)).pipe(Effect.provideService(Global.Service, Global.Service.of(global)))
  return agent
})

const effect = (info: Agent.Info | undefined, action: string, resource = "*") =>
  Permission.evaluate(action, resource, info?.permissions ?? []).effect

describe("aryabhata agents", () => {
  it.effect("replaces the coding agents; build stays only as a hidden agent", () =>
    Effect.gen(function* () {
      const agent = yield* load
      const ids = (yield* agent.list()).map((item) => String(item.id)).sort()
      expect(ids).toEqual(["analyst", "build", "compaction", "desk", "planner", "researcher", "skeptic", "summary", "supervisor", "title"])
      expect((yield* agent.get(Agent.ID.make("build")))?.hidden).toBe(true)
    }),
  )

  it.effect("desk is the default agent and carries the trading prompt", () =>
    Effect.gen(function* () {
      const agent = yield* load
      const selected = yield* agent.select()
      expect(String(selected.id)).toBe("desk")
      expect(selected.info?.mode).toBe("primary")
      expect(selected.info?.system).toContain("research desk for one trader")
    }),
  )

  it.effect("desk cannot run shell commands or edit files", () =>
    Effect.gen(function* () {
      const desk = yield* agent("desk")
      for (const action of ["shell", "edit", "write", "patch", "automation_create"]) expect(effect(desk, action)).toBe("deny")
      expect(effect(desk, "read", "/project/notes.md")).toBe("deny")
      expect(effect(desk, "webfetch")).toBe("allow")
      expect(effect(desk, "subagent", "researcher")).toBe("allow")
      expect(effect(desk, "subagent", "analyst")).toBe("allow")
      expect(effect(desk, "subagent", "skeptic")).toBe("allow")
      expect(effect(desk, "subagent", "general")).toBe("deny")
    }),
  )

  it.effect("researcher reads the web but cannot run code", () =>
    Effect.gen(function* () {
      const researcher = yield* agent("researcher")
      expect(researcher?.mode).toBe("subagent")
      expect(effect(researcher, "webfetch")).toBe("allow")
      expect(effect(researcher, "websearch")).toBe("allow")
      for (const action of ["shell", "edit", "write", "patch", "subagent"]) expect(effect(researcher, action)).toBe("deny")
    }),
  )

  it.effect("skeptic reads the web and explores routes but cannot run code, trade or save theses", () =>
    Effect.gen(function* () {
      const skeptic = yield* agent("skeptic")
      expect(skeptic?.mode).toBe("subagent")
      for (const action of ["webfetch", "websearch", "explore_open", "explore_settle", "explore_if", "evidence_add"])
        expect(effect(skeptic, action)).toBe("allow")
      for (const action of ["shell", "edit", "write", "subagent", "paper_order", "thesis_save", "desk_forecast"])
        expect(effect(skeptic, action)).toBe("deny")
    }),
  )

  it.effect("supervisor searches to settle disagreements but cannot run code, trade or record forecasts", () =>
    Effect.gen(function* () {
      expect(effect(yield* agent("desk"), "subagent", "supervisor")).toBe("allow")
      const supervisor = yield* agent("supervisor")
      expect(supervisor?.mode).toBe("subagent")
      for (const action of ["webfetch", "websearch", "market_details", "evidence_add", "trade_math", "touch_math", "odds_check"])
        expect(effect(supervisor, action)).toBe("allow")
      for (const action of ["shell", "edit", "write", "subagent", "order", "portfolio", "thesis_save", "desk_forecast"])
        expect(effect(supervisor, action)).toBe("deny")
    }),
  )

  it.effect("planner reads and adds to the list of ways and can do nothing else", () =>
    Effect.gen(function* () {
      expect(effect(yield* agent("desk"), "subagent", "planner")).toBe("allow")
      const planner = yield* agent("planner")
      for (const action of ["explore_read", "explore_tried", "explore_reports", "explore_open"]) expect(effect(planner, action)).toBe("allow")
      for (const action of ["websearch", "webfetch", "shell", "subagent", "read", "my_view", "explore_settle", "desk_forecast"])
        expect(effect(planner, action)).toBe("deny")
    }),
  )

  it.effect("analyst runs code but cannot reach the web", () =>
    Effect.gen(function* () {
      const analyst = yield* agent("analyst")
      expect(analyst?.mode).toBe("subagent")
      expect(effect(analyst, "shell")).toBe("allow")
      expect(effect(analyst, "write")).toBe("allow")
      expect(effect(analyst, "webfetch")).toBe("deny")
      expect(effect(analyst, "websearch")).toBe("deny")
      expect(effect(analyst, "subagent")).toBe("deny")
    }),
  )

  it.effect("agents that read files still ask before reading secrets", () =>
    Effect.gen(function* () {
      for (const id of ["researcher", "analyst"]) {
        const info = yield* agent(id)
        expect(effect(info, "read", "/project/.env")).toBe("ask")
        expect(effect(info, "read", "/project/.env.example")).toBe("allow")
      }
    }),
  )

  it.effect("every agent can read back large tool output saved under the data folder", () =>
    Effect.gen(function* () {
      const saved = "/home/u/.local/share/aryabhata/tool-output/abc123"
      for (const id of ["desk", "researcher", "analyst"]) {
        const info = yield* agent(id)
        expect(effect(info, "external_directory", saved)).toBe("allow")
        expect(effect(info, "read", saved)).toBe("allow")
      }
    }),
  )
})

describe("aryabhata market tools and commands", () => {
  it.effect("registers the market and bookkeeping tools; desk may use all, saving a thesis asks", () =>
    Effect.gen(function* () {
      const desk = yield* agent("desk")
      const researcher = yield* agent("researcher")
      const analyst = yield* agent("analyst")
      const names = registered.tools.map((tool) => tool.name).sort()
      expect(names).toEqual([
        "calc",
        "data_read",
        "desk_forecast",
        "evidence_add",
        "evidence_list",
        "explore_cover",
        "explore_if",
        "explore_open",
        "explore_read",
        "explore_reports",
        "explore_settle",
        "explore_tried",
        "map_link",
        "map_read",
        "map_retire",
        "market_book",
        "market_chart",
        "market_details",
        "market_event",
        "market_note",
        "market_search",
        "my_view",
        "not_found",
        "odds_check",
        "order",
        "paper_book",
        "paper_order",
        "portfolio",
        "priced_in",
        "risk_read",
        "thesis_draft",
        "thesis_get",
        "thesis_save",
        "touch_math",
        "track_record",
        "trade_math",
      ])
      // The trader's forecasts are theirs: the only forecast tool records the desk's own, and only the desk has it.
      expect(names.filter((name) => name.includes("forecast"))).toEqual(["desk_forecast"])
      expect(effect(researcher, "desk_forecast")).toBe("deny")
      expect(effect(analyst, "desk_forecast")).toBe("deny")
      for (const name of names.filter((name) => name !== "order")) expect(effect(desk, name)).toBe("allow")
      expect(effect(researcher, "market_search")).toBe("allow")
      expect(effect(researcher, "data_read")).toBe("allow")
      expect(effect(researcher, "calc")).toBe("allow")
      expect(effect(analyst, "data_read")).toBe("allow")
      expect(effect(researcher, "evidence_add")).toBe("allow")
      expect(effect(desk, "thesis")).toBe("ask")
      expect(effect(desk, "order")).toBe("ask")
      expect(effect(researcher, "paper_order")).toBe("deny")
      expect(effect(analyst, "paper_order")).toBe("deny")
      expect(effect(researcher, "thesis_save")).toBe("deny")
      expect(effect(researcher, "map_link")).toBe("allow")
      expect(effect(researcher, "portfolio")).toBe("deny")
      expect(effect(analyst, "evidence_add")).toBe("allow")
      expect(effect(analyst, "market_chart")).toBe("deny")
    }),
  )

  it.effect("serves the slash commands over RPC", () =>
    Effect.gen(function* () {
      yield* load
      const commands = (yield* registered.handlers!.commands!({}, {})) as { name: string }[]
      expect(commands.map((c) => c.name)).toEqual([
        "search",
        "market",
        "chart",
        "pricedin",
        "book",
        "event",
        "view",
        "map",
        "explored",
        "forecast",
        "thesis",
        "claim",
        "evidence",
        "custom",
        "record",
        "buy",
        "sell",
        "paper",
        "risk",
        "portfolio",
        "account",
        "alias",
      ])
      const result = (yield* registered.handlers!.run!({ name: "account" }, {})) as { text: string }
      expect(result.text).toBe("No accounts added.")
      const failure = yield* Effect.flip(
        registered.handlers!.run!({ name: "chart" }, { error: (name: string, message: string) => ({ name, message }) }),
      )
      expect(failure).toMatchObject({ name: "invalid", message: expect.stringContaining("Pick a market first") })
    }),
  )
})

function agent(id: string) {
  return Effect.gen(function* () {
    const service = yield* load
    return yield* service.get(Agent.ID.make(id))
  })
}
