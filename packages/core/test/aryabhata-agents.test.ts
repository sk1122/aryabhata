// aryabhata: the trading agents replace the coding agents, and the engine's own
// permission evaluation enforces each agent's tool limits.
import { describe, expect } from "bun:test"
import { Effect, Layer } from "effect"
import { TradingPlugin } from "@aryabhata/plugin"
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
const global = Global.make({ data: "/home/u/.local/share/aryabhata", config: "/config", tmp: "/tmp/aryabhata" })
const globalLayer = Layer.succeed(Global.Service, Global.Service.of(global))

const it = testEffect(
  AppNodeBuilder.build(LayerNode.group([Agent.node, Bus.node, Location.node]), [
    Global.node.replace(globalLayer),
    Location.node.replace(locationLayer),
  ]) as unknown as Layer.Layer<unknown, never>,
)

const load = Effect.gen(function* () {
  const agent = yield* Agent.Service
  // Same order as the built-in plugin list: the engine's agents first, then ours.
  yield* AgentPlugin.Plugin.effect(host({ agent: agentHost(agent) }))
  yield* TradingPlugin.effect(host({ agent: agentHost(agent) }))
  return agent
})

const effect = (info: Agent.Info | undefined, action: string, resource = "*") =>
  Permission.evaluate(action, resource, info?.permissions ?? []).effect

describe("aryabhata agents", () => {
  it.effect("replaces the coding agents; build stays only as a hidden agent", () =>
    Effect.gen(function* () {
      const agent = yield* load
      const ids = (yield* agent.list()).map((item) => String(item.id)).sort()
      expect(ids).toEqual(["analyst", "build", "compaction", "desk", "researcher", "summary", "title"])
      expect((yield* agent.get(Agent.ID.make("build")))?.hidden).toBe(true)
    }),
  )

  it.effect("desk is the default agent and carries the trading prompt", () =>
    Effect.gen(function* () {
      const agent = yield* load
      const selected = yield* agent.select()
      expect(String(selected.id)).toBe("desk")
      expect(selected.info?.mode).toBe("primary")
      expect(selected.info?.system).toContain("trading desk assistant")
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
      const saved = `${global.data}/tool-output/abc123`
      for (const id of ["desk", "researcher", "analyst"]) {
        const info = yield* agent(id)
        expect(effect(info, "external_directory", saved)).toBe("allow")
        expect(effect(info, "read", saved)).toBe("allow")
      }
    }),
  )
})

function agent(id: string) {
  return Effect.gen(function* () {
    const service = yield* load
    return yield* service.get(Agent.ID.make(id))
  })
}
