import path from "path"
import { AGENTS, DEFAULT_AGENT, HIDDEN_AGENTS, REMOVED_AGENTS, rules } from "@aryabhata/agents"
import { defaultRegistry, FnError, type Result, runCommand } from "@aryabhata/functions"
import { PolymarketVenue } from "@aryabhata/venue-polymarket"
import { World } from "@aryabhata/world"
import { ToolFailure } from "@opencode/ai/effect"
import { define } from "@opencode/plugin/effect/plugin"
import { Agent } from "@opencode/schema/agent"
import { Global } from "@opencode/util/global"
import { Effect, Schema, type Scope } from "effect"
import { Definition } from "./rpc"

export { Definition } from "./rpc"

/**
 * Built-in plugin that turns the engine into a trading harness. Registered in
 * packages/core/src/plugin/internal.ts right after the engine's own agent plugin.
 * - Agents: removes the coding agents and installs desk, researcher and analyst.
 * - RPC: the TUI's slash commands run functions here, against world.db.
 * - Tools: the same functions, callable by the agents.
 */
export const TradingPlugin = define<Global.Service | Scope.Scope>({
  id: "aryabhata.trading",
  effect: Effect.fn("TradingPlugin")(function* (ctx) {
    const global = yield* Global.Service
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
          item.color = def.color
          item.system = def.system
          item.permissions.length = 0
          item.permissions.push(...rules(def))
        })
      }

      editor.default(DEFAULT_AGENT)
    })

    const registry = defaultRegistry()
    const world = yield* Effect.acquireRelease(
      Effect.sync(() => new World({ path: path.join(global.data, "world.db"), venues: [new PolymarketVenue()] })),
      (opened) => Effect.sync(() => opened.close()),
    )

    yield* ctx.rpc
      .register(Definition, {
        commands: () =>
          Effect.succeed(
            registry.all().map((fn) => ({ name: fn.name, title: fn.title, usage: fn.usage, description: fn.description })),
          ),
        focus: (input) =>
          Effect.sync(() => {
            world.setFocus(input.sessionID, input.instrumentId)
            return {}
          }),
        run: (input, context) =>
          Effect.tryPromise({
            // RPC output must be plain JSON, so drop undefined fields (missing prices, no focus).
            try: async () => JSON.parse(JSON.stringify(await runCommand(registry, world, input))) as Result,
            catch: (cause) => cause,
          }).pipe(
            Effect.catch((cause) =>
              cause instanceof FnError ? Effect.fail(context.error("invalid", cause.message, {})) : Effect.die(cause),
            ),
          ),
      })
      .pipe(Effect.orDie)

    yield* ctx.tool.transform((editor) => {
      // Agent calls name their ticker explicitly and leave the trader's focus alone.
      const add = <I>(name: string, fn: string, input: Schema.Codec<I>, args: (input: I) => string) =>
        editor.add({
          name,
          description: registry.get(fn)!.tool!.description,
          input,
          execute: (value: I) =>
            Effect.tryPromise({
              try: () => runCommand(registry, world, { name: fn, input: args(value) }),
              catch: (cause) => new ToolFailure({ message: cause instanceof Error ? cause.message : String(cause) }),
            }).pipe(Effect.map((result) => ({ content: result.text }))),
        })
      add("market_search", "search", Schema.Struct({ query: Schema.String.annotate({ description: "Words to search for" }) }), (i) => i.query)
      add("market_details", "market", Schema.Struct({ ticker: Ticker }), (i) => i.ticker)
      add(
        "market_chart",
        "chart",
        Schema.Struct({ ticker: Ticker, range: Schema.optional(Schema.Literals(["1d", "1w", "1m", "all"])) }),
        (i) => `${i.ticker} ${i.range ?? "1w"}`,
      )
      add(
        "market_book",
        "book",
        Schema.Struct({ ticker: Ticker, size: Schema.optional(Schema.Number.annotate({ description: "Shares to price a fill for" })) }),
        (i) => `${i.ticker}${i.size ? ` ${i.size}` : ""}`,
      )
      add("portfolio", "portfolio", Schema.Struct({}), () => "")
    })
  }),
})

const Ticker = Schema.String.annotate({ description: "Market ticker, e.g. FED-CUT-RATES-MAR26.Y; find tickers with market_search" })
