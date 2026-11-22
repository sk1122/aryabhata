import { AGENTS, DEFAULT_AGENT, HIDDEN_AGENTS, REMOVED_AGENTS, rules } from "@aryabhata/agents"
import { define } from "@opencode/plugin/effect/plugin"
import { Agent } from "@opencode/schema/agent"
import { Effect } from "effect"

/**
 * Built-in plugin that turns the engine into a trading harness. Registered in
 * packages/core/src/plugin/internal.ts right after the engine's own agent plugin,
 * so it can remove the coding agents and install ours.
 *
 * Later steps attach here too: hook("context") for the per-turn context blocks,
 * ctx.tool.transform for function tools, and TUI slots for widgets.
 */
export const TradingPlugin = define({
  id: "aryabhata.trading",
  effect: Effect.fn("TradingPlugin")(function* (ctx) {
    yield* ctx.agent.transform((editor) => {
      for (const id of REMOVED_AGENTS) editor.remove(id)
      for (const id of HIDDEN_AGENTS) {
        if (editor.get(id))
          editor.update(id, (item) => {
            item.hidden = true
          })
      }

      for (const def of AGENTS) {
        editor.update(def.id, (item) => {
          item.name = Agent.Name.make(def.name)
          item.description = def.description
          item.mode = def.mode
          item.system = def.system
          item.permissions.length = 0
          item.permissions.push(...rules(def))
        })
      }

      editor.default(DEFAULT_AGENT)
    })
  }),
})
