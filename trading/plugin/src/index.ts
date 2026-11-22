import path from "path"
import { AGENTS, DEFAULT_AGENT, HIDDEN_AGENTS, REMOVED_AGENTS, rules } from "@aryabhata/agents"
import { defaultRegistry, FnError, orderLines, orderOutput, type Result, runCommand } from "@aryabhata/functions"
import { PolymarketVenue } from "@aryabhata/venue-polymarket"
import { World } from "@aryabhata/world"
import { Message, ToolFailure } from "@opencode/ai/effect"
import { define } from "@opencode/plugin/effect/plugin"
import { Agent } from "@opencode/schema/agent"
import { Global } from "@opencode/util/global"
import { Effect, Schema, type Scope } from "effect"
import { contextBlock } from "./context"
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
        state: (input) =>
          Effect.sync(() => {
            const id = world.focus(input.sessionID)
            const listed = id ? world.storedTicker(id) : undefined
            const quote = id ? world.storedQuote(id) : undefined
            const mid = quote?.mid ?? quote?.last
            return listed ? { focus: mid === undefined ? { ticker: listed.ticker } : { ticker: listed.ticker, price: mid } } : {}
          }),
        focus: (input) =>
          Effect.sync(() => {
            world.setFocus(input.sessionID, input.instrumentId)
            return {}
          }),
        run: (input, context) =>
          Effect.tryPromise({
            // RPC output must be plain JSON, so drop undefined fields (missing prices, no focus).
            try: async () => {
              const result = await runCommand(registry, world, input)
              // What the trader did reaches the agent through its context, not as chat messages.
              if (input.sessionID && !input.quiet) world.research.log(input.sessionID, { fn: result.fn, input: input.input, notice: result.notice })
              return JSON.parse(JSON.stringify(result)) as Result
            },
            catch: (cause) => cause,
          }).pipe(
            Effect.catch((cause) =>
              cause instanceof FnError ? Effect.fail(context.error("invalid", cause.message, {})) : Effect.die(cause),
            ),
          ),
      })
      .pipe(Effect.orDie)

    // Every request starts with a short, timed picture of the trader's world (see context.ts). It is
    // added to the request only, before the trader's latest message, and never stored in the chat.
    yield* ctx.session.hook("context", (event) =>
      Effect.sync(() => {
        const last = event.messages.findLastIndex((message) => message.role === "user")
        if (last < 0) return
        const latest = textOf(event.messages[last]!)
        event.messages.splice(last, 0, Message.user(contextBlock(world, event.sessionID, latest)))
      }),
    )

    yield* ctx.tool.transform((editor) => {
      const fail = (cause: unknown) => new ToolFailure({ message: cause instanceof Error ? cause.message : String(cause) })
      // Read tools: the same functions as the slash commands, run in the agent's chat.
      const add = <I>(name: string, fn: string, input: Schema.Codec<I>, args: (input: I) => string) =>
        editor.add({
          name,
          description: registry.get(fn)!.tool!.description,
          input,
          execute: (value: I, context) =>
            Effect.tryPromise({
              try: () => runCommand(registry, world, { name: fn, input: args(value), sessionID: context.sessionID }),
              catch: fail,
            }).pipe(Effect.map((result) => ({ content: result.text }))),
        })
      const write = <I>(name: string, description: string, input: Schema.Codec<I>, run: (input: I, context: { sessionID: string; agent: string }) => string) =>
        editor.add({
          name,
          description,
          input,
          execute: (value: I, context) =>
            Effect.try({ try: () => ({ content: run(value, { sessionID: context.sessionID, agent: String(context.agent) }) }), catch: fail }),
        })

      add("market_search", "search", Schema.Struct({ query: Schema.String.annotate({ description: "Words to search for" }) }), (i) => i.query)
      add("market_details", "market", Schema.Struct({ ticker: Ticker }), (i) => i.ticker)
      add("market_event", "event", Schema.Struct({ ticker: Ticker }), (i) => i.ticker)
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
      add("my_view", "view", Schema.Struct({ ticker: Ticker }), (i) => i.ticker)
      add(
        "thesis_get",
        "thesis",
        Schema.Struct({ id: Schema.optional(Schema.String.annotate({ description: "Thesis id or title; omit to list all" })) }),
        (i) => i.id ?? "",
      )
      add("evidence_list", "evidence", Schema.Struct({ scope: Schema.String.annotate({ description: "Thesis id or claim id" }) }), (i) => i.scope)
      add("track_record", "record", Schema.Struct({}), () => "")
      add("map_read", "map", Schema.Struct({ subject: Subject }), (i) => i.subject)
      add("paper_book", "paper", Schema.Struct({}), () => "")
      add("risk_read", "risk", Schema.Struct({}), () => "")
      add("explore_read", "explored", Schema.Struct({}), () => "")

      // Bookkeeping tools. The agents keep notes, evidence, the map and explorations themselves; the
      // trader is asked only to save a thesis. There is deliberately no tool to record a forecast.
      write(
        "evidence_add",
        "Record one dated, sourced piece of evidence. Attach it to what it bears on: a market ticker, a map link id, a thesis or a claim. A web source must be the article's own address, quoted exactly; never invent one.",
        Schema.Struct({
          ticker: Schema.optional(Ticker),
          link: Schema.optional(Schema.Number.annotate({ description: "Map link id the evidence supports or undercuts" })),
          thesis: Schema.optional(Schema.String),
          claim: Schema.optional(Schema.String),
          direction: Schema.Literals(["for", "against", "context"]),
          strength: Schema.Literals(["weak", "medium", "strong"]),
          summary: Schema.String,
          quote: Schema.optional(Schema.String),
          url: Schema.optional(Schema.String),
          published: Schema.optional(Schema.String.annotate({ description: "When the source was published, ISO date" })),
          script: Schema.optional(Schema.String.annotate({ description: "Path of the analysis script that produced this result" })),
        }),
        (input, context) => {
          const target = input.ticker ? world.views.target(input.ticker) : undefined
          if (input.ticker && !target) throw new Error(`unknown ticker ${input.ticker}`)
          if (input.link !== undefined && !world.research.linkById(input.link)) throw new Error(`no map link ${input.link}`)
          const seen = input.published ? new Date(input.published) : undefined
          world.views.addEvidence({
            claimId: input.claim,
            thesisId: input.thesis,
            target,
            linkId: input.link,
            direction: input.direction,
            strength: input.strength,
            summary: input.summary,
            quote: input.quote,
            sourceUrl: input.url ?? input.script,
            sourceKind: input.script ? "script" : input.url ? "web" : "note",
            seenAt: seen && !Number.isNaN(seen.getTime()) ? seen : undefined,
            addedBy: context.agent,
          })
          return "Saved."
        },
      )
      write(
        "market_note",
        "Add one dated line to the notes on a market (by ticker) or a driver: a resolution trap, what moved it, a fact worth remembering. Only for things worth keeping.",
        Schema.Struct({ subject: Subject, text: Schema.String }),
        (input) => {
          world.research.addNote(input.subject, input.text)
          return "Noted."
        },
      )
      write(
        "map_link",
        "Record on the causal map that one thing moves another: a market or a driver ('US strikes on Iran') raises or lowers another. Only when the link is established with evidence and matters; linking the same pair again updates it. Returns the link id for evidence_add.",
        Schema.Struct({
          from: Subject,
          to: Subject,
          effect: Schema.Literals(["raises", "lowers"]),
          strength: Schema.Literals(["weak", "medium", "strong"]),
          why: Schema.String.annotate({ description: "One sentence: the mechanism" }),
        }),
        (input, context) => {
          const { link, created } = world.research.link({ ...input, by: context.agent })
          return `${created ? "Linked" : "Updated link"} #${link.id}: ${link.from.title} ${link.effect} ${link.to.title}.`
        },
      )
      write(
        "map_retire",
        "Take a link off the causal map when it no longer holds, with the reason.",
        Schema.Struct({ link: Schema.Number, reason: Schema.String }),
        (input) => {
          const link = world.research.retire(input.link, input.reason)
          return `Retired #${link.id}.`
        },
      )
      write(
        "explore_open",
        "Open possibilities to explore in this chat, as children of a parent possibility (omit parent for the question itself). Use for open questions like 'what could happen next', not for lookups. Returns their ids.",
        Schema.Struct({
          parent: Schema.optional(Schema.Number),
          possibilities: Schema.Array(Schema.Struct({ title: Schema.String, ticker: Schema.optional(Ticker) })),
        }),
        (input, context) => {
          const opened = input.possibilities.map((p) =>
            world.research.openBranch(context.sessionID, { title: p.title, parent: input.parent, ticker: p.ticker }),
          )
          return opened.map((b) => `#${b.id} ${b.title}`).join("\n")
        },
      )
      write(
        "explore_settle",
        "Mark a possibility explored, or ruled out with the reason (it has not happened or cannot now), or reopen it.",
        Schema.Struct({
          id: Schema.Number,
          state: Schema.Literals(["explored", "ruled_out", "open"]),
          reason: Schema.optional(Schema.String),
        }),
        (input, context) => {
          const branch = world.research.settleBranch(context.sessionID, input.id, input.state, input.reason)
          return `#${branch.id} ${branch.state.replace("_", " ")}.`
        },
      )

      editor.add({
        name: "paper_order",
        description:
          "Propose a paper trade when the trader asks for one. The trader sees an order card with the live fill price, fees, worst case and any limit it breaks, and chooses Place or Cancel. Never call it unless the trader asked to trade.",
        input: Schema.Struct({
          ticker: Ticker,
          side: Schema.Literals(["buy", "sell"]),
          shares: Schema.optional(Schema.Number),
          usd: Schema.optional(Schema.Number.annotate({ description: "Dollars to spend, instead of shares" })),
          thesis: Schema.optional(Schema.String.annotate({ description: "Thesis id this trade expresses" })),
        }),
        execute: (input, context) =>
          Effect.gen(function* () {
            const instrumentId = world.views.target(input.ticker)
            if (!instrumentId || instrumentId.startsWith("user:")) return yield* fail(new Error(`unknown market ${input.ticker}`))
            const order = { instrumentId, side: input.side, shares: input.shares, usd: input.usd, thesisId: input.thesis ? world.views.thesis(input.thesis)?.id : undefined }
            const preview = yield* Effect.tryPromise({ try: () => world.paper.preview(order), catch: fail })
            yield* ctx.permission.assert({
              sessionID: context.sessionID,
              agent: context.agent,
              action: "order",
              resources: [preview.ticker],
              metadata: { title: `${preview.side === "buy" ? "Buy" : "Sell"} ${preview.ticker}`, lines: orderLines(orderOutput(world, preview, false).data) },
              source: { type: "tool", messageID: context.messageID, id: context.id },
            })
            // The trader saw any breach on the card and chose Place: that is the override.
            const placed = yield* Effect.tryPromise({
              try: () => world.paper.place({ ...order, override: true, by: String(context.agent) }),
              catch: fail,
            })
            return { content: orderOutput(world, placed, true).text }
          }),
      })

      editor.add({
        name: "thesis_save",
        description:
          "Ask the trader to save a view as a thesis, once it has clearly taken shape in the conversation. The trader sees it and chooses Save or Not now. Include the markets it bears on, its claims, and the map link ids it rests on.",
        input: Schema.Struct({
          title: Schema.String,
          statement: Schema.String,
          horizon: Schema.optional(Schema.String),
          kill: Schema.optional(Schema.String.annotate({ description: "What would prove the thesis wrong" })),
          markets: Schema.optional(Schema.Array(Ticker)),
          claims: Schema.optional(Schema.Array(Schema.Struct({ text: Schema.String, ticker: Schema.optional(Ticker) }))),
          links: Schema.optional(Schema.Array(Schema.Number)),
        }),
        execute: (input, context) =>
          Effect.gen(function* () {
            const markets = (input.markets ?? []).flatMap((t) => world.views.target(t) ?? [])
            const links = (input.links ?? []).flatMap((id) => world.research.linkById(id) ?? [])
            yield* ctx.permission.assert({
              sessionID: context.sessionID,
              agent: context.agent,
              action: "thesis",
              resources: [input.title],
              metadata: {
                title: input.title,
                statement: input.statement,
                horizon: input.horizon,
                kill: input.kill,
                markets: (input.markets ?? []).map(String),
                claims: (input.claims ?? []).map((c) => c.text),
                links: links.map((l) => `${l.from.title} ${l.effect} ${l.to.title}`),
              },
              source: { type: "tool", messageID: context.messageID, id: context.id },
            })
            return yield* Effect.try({
              try: () => {
                const thesis = world.views.createThesis({
                  title: input.title,
                  statement: input.statement,
                  horizon: input.horizon,
                  kill: input.kill,
                  markets,
                })
                for (const c of input.claims ?? [])
                  world.views.addClaim(thesis.id, { text: c.text, target: c.ticker ? world.views.target(c.ticker) : undefined })
                world.research.accept(links.map((l) => l.id))
                return { content: `The trader saved the thesis "${thesis.title}" (${thesis.id}).` }
              },
              catch: fail,
            })
          }),
      })
    })
  }),
})

const Ticker = Schema.String.annotate({ description: "Market ticker, e.g. FED-CUT-RATES-MAR26.Y; find tickers with market_search" })
const Subject = Schema.String.annotate({ description: "A market ticker, or a short name for something that is not a market ('US strikes on Iran')" })

/** The plain text of a request message. */
function textOf(message: { content: unknown }) {
  if (typeof message.content === "string") return message.content
  if (!Array.isArray(message.content)) return ""
  return message.content.flatMap((part: { type?: string; text?: string }) => (part.type === "text" && part.text ? [part.text] : [])).join(" ")
}
