import path from "path"
import { AGENTS, DEFAULT_AGENT, HIDDEN_AGENTS, REMOVED_AGENTS, rules } from "@aryabhata/agents"
import { defaultRegistry, FnError, liveAccount, liveImpact, livePage, liveSetup, orderCard, orderLines, orderOutput, readPage, readTab, type Result, runCommand, thesisCard } from "@aryabhata/functions"
import { cancelOrder, openOrders, placeOrder, reconnect, walletStatus } from "@aryabhata/signer"
import { PolymarketVenue } from "@aryabhata/venue-polymarket"
import { type OrderPreview, parseThesisFile, slugify, World } from "@aryabhata/world"
import { Message, ToolFailure } from "@opencode/ai/effect"
import { define } from "@opencode/plugin/effect/plugin"
import { Agent } from "@opencode/schema/agent"
import type { Tool } from "@opencode/schema/tool"
import { Global } from "@opencode/util/global"
import { Effect, Schedule, Schema, Scope } from "effect"
import { ensureCases, type Generate } from "./cases"
import { contextBlock } from "./context"
import { briefing, briefingKey, lastBriefing, lastStarters, starters } from "./home"
import { Definition } from "./rpc"

export { Definition } from "./rpc"

/** Tools whose calls, made by a subagent exploring a route, are logged as that route's steps. */
/** Our agents; the engine's coding instructions are kept out of their requests. */
const TRADING_AGENTS = new Set<string>(AGENTS.map((agent) => agent.id))

const STEP_TOOLS: Record<string, "search" | "fetch" | "evidence"> = {
  market_search: "search",
  websearch: "search",
  webfetch: "fetch",
  evidence_add: "evidence",
}

/**
 * Built-in plugin that turns the engine into a trading harness. Registered in
 * packages/core/src/plugin/internal.ts right after the engine's own agent plugin.
 * - Agents: removes the coding agents and installs desk, researcher, analyst and skeptic.
 * - RPC: the TUI's slash commands, tabs and pages read here, against world.db.
 * - Tools: the same functions, callable by the agents, and the desk's bookkeeping.
 * - Hooks: routes are tied to the subagents exploring them, with a log of their steps.
 *
 * `panel` says whether the new right panel is on (the `trading_panel` flag). The engine passes it
 * in, so this package never imports the engine's core.
 */
export function makeTradingPlugin<R>(options: { panel: Effect.Effect<boolean, never, R> }) {
  return define<Global.Service | Scope.Scope | R>({
  id: "aryabhata.trading",
  effect: Effect.fn("TradingPlugin")(function* (ctx) {
    const global = yield* Global.Service
    const scope = yield* Effect.scope
    // Read once at start: flags come from the environment and config the server started with.
    const panel = yield* options.panel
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

    /** Home and first-run work running in the background, one per key, so reads never pile up jobs. */
    const homeWork = new Set<string>()
    const generate: Generate = (prompt) => ctx.experimental.generate.text({ prompt }).pipe(Effect.map((result) => result.text))
    const json = <T>(value: T) => JSON.parse(JSON.stringify(value)) as T

    const registration = yield* ctx.rpc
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
              if (input.sessionID && !input.quiet && result.named && result.focus) markChat(input.sessionID, result.focus, "trader")
              return JSON.parse(JSON.stringify(result)) as Result
            },
            catch: (cause) => cause,
          }).pipe(
            Effect.catch((cause) =>
              cause instanceof FnError ? Effect.fail(context.error("invalid", cause.message, {})) : Effect.die(cause),
            ),
          ),
        tab: (input) =>
          Effect.gen(function* () {
            const result = yield* Effect.promise(() => readTab(world, { ...input, scope: { ...input.scope } as never }))
            // Resolving cases are worked out once per market, after the first read that needs them; the
            // tab shows the rules meanwhile and refreshes on the "cases" change.
            if (input.tab === "markets" && input.open) yield* refreshCases(input.open).pipe(Effect.forkIn(scope))
            return json(result)
          }),
        page: (input) =>
          Effect.gen(function* () {
            if (input.page === "live") return json(yield* Effect.promise(() => readLive()))
            if (input.page !== "home") return json(yield* Effect.promise(() => readPage(world, { page: input.page as "thesis" | "holdings" | "record", id: input.id })))
            const sessionIDs = [...(input.sessionIDs ?? [])]
            const since = new Date(input.since ?? Date.now() - 24 * 60 * 60 * 1000)
            const firstRun = sessionIDs.length === 0 && world.views.theses().length === 0
            // The read never waits for the model: it answers with the last briefing (or starters) and works
            // out a newer one in the background, then says "home" changed so the TUI reads again.
            const refresh = (key: string, work: Effect.Effect<unknown, unknown>) =>
              homeWork.has(key)
                ? Effect.void
                : Effect.sync(() => homeWork.add(key)).pipe(
                    Effect.andThen(() => work),
                    Effect.ignore,
                    Effect.ensuring(Effect.sync(() => homeWork.delete(key))),
                    Effect.andThen(() => changed({ kind: "home" })),
                    Effect.forkIn(scope),
                  )
            const brief = lastBriefing(sessionIDs, since)
            if (!firstRun && brief === undefined) yield* refresh(briefingKey(sessionIDs, since), briefing(world, generate, sessionIDs, since))
            const questions = firstRun ? lastStarters() : undefined
            if (firstRun && questions === undefined) yield* refresh("starters", starters(world, generate))
            return json({ page: "home" as const, briefing: brief ?? undefined, firstRun, starters: questions ?? [], pending: firstRun ? questions === undefined : brief === undefined })
          }),
        header: () =>
          Effect.gen(function* () {
            const book = yield* Effect.promise(() => world.paper.book())
            return { account: "paper" as const, equity: book.equity, pnl: book.pnl, panel }
          }),
        live: (input, context) =>
          Effect.tryPromise({
            try: async (): Promise<unknown> => {
              if (input.action === "status") return json(await walletStatus())
              if (input.action === "connect") {
                // The TUI has just saved, replaced or removed the key in the keychain: read it again, and
                // make its Polymarket wallet the live account.
                reconnect()
                const status = await walletStatus()
                if (status.state === "ready") await liveSetup(world, status.wallet)
                if (status.state === "none") world.accounts().filter((a) => a.label === "live").forEach((a) => world.addAccount({ venue: a.venue, ref: a.ref }))
                return json(status)
              }
              await cancelOrder(input.orderId)
              return { cancelled: input.orderId }
            },
            catch: (cause) => cause,
          }).pipe(
            Effect.tap((result) => (input.action === "status" ? Effect.void : changed({ kind: "live" }))),
            Effect.catch((cause) => Effect.fail(context.error("invalid", cause instanceof Error ? cause.message : String(cause), {}))),
          ),
        limit: (input, context) =>
          Effect.try({ try: () => world.paper.cancel(input.id), catch: (cause) => cause }).pipe(
            Effect.andThen(() => changed({ kind: "paper" })),
            Effect.as({}),
            Effect.catch((cause) => Effect.fail(context.error("invalid", cause instanceof Error ? cause.message : String(cause), {}))),
          ),
      })
      .pipe(Effect.orDie)

    /** Tells the TUI what changed, so it refreshes only that tab or page. */
    const changed = (data: { sessionID?: string; kind: "markets" | "theses" | "routes" | "evidence" | "map" | "paper" | "cases" | "home" | "live" }): Effect.Effect<void> =>
      registration.events.emit("changed", data).pipe(Effect.ignore)

    /** Portfolio's Live view: the account from public data, plus the wallet's state and open orders. */
    const readLive = async () => {
      const wallet = await walletStatus()
      // A wallet set up earlier is the live account, even if the account row was lost or never labelled.
      if (wallet.state === "ready" && !liveAccount(world)) await liveSetup(world, wallet.wallet)
      const page = await livePage(world)
      const orders = wallet.state === "ready" ? await openOrders().catch(() => []) : []
      return {
        ...page,
        wallet,
        orders: orders.map((o) => {
          const listed = world.storedTicker(`polymarket:${o.tokenId}`)
          return { ...o, ticker: listed?.ticker, question: listed ? String(listed.terms.question ?? listed.name) : o.tokenId, outcome: listed?.outcome ?? undefined }
        }),
      }
    }

    /** Records that a chat touched a market, with its Yes price the first time. */
    const markChat = (sessionID: string, instrumentId: string, via: "trader" | "desk") => {
      const eventId = world.storedTicker(instrumentId)?.eventId
      if (!eventId) return
      const chat = world.research.chatOf(sessionID)
      const quote = world.storedQuote(instrumentId)
      world.research.markChat(chat, eventId, via, quote?.mid ?? quote?.last)
      Effect.runFork(changed({ sessionID: chat, kind: "markets" }))
      // Resolving cases are worked out when an agent or the trader first looks at a market, and again when its rules change.
      Effect.runFork(refreshCases(eventId))
    }

    /** Works out a market's resolving cases unless they match its current rules; one call per market at a time. */
    const working = new Set<string>()
    const refreshCases = (eventId: string) =>
      working.has(eventId)
        ? Effect.void
        : Effect.sync(() => working.add(eventId)).pipe(
            Effect.andThen(() => {
              const before = world.research.cases(eventId)?.createdAt.getTime()
              return ensureCases(world, generate, eventId).pipe(
                Effect.andThen((after) => (after && after.createdAt.getTime() !== before ? changed({ kind: "cases" }) : Effect.void)),
              )
            }),
            Effect.ignore,
            Effect.ensuring(Effect.sync(() => working.delete(eventId))),
          )

    // Resting paper limit orders fill when the book reaches them: checked every 30 seconds while the
    // server runs, so a fill can lag the real cross by up to that long.
    yield* Effect.promise(() => world.paper.sweep().catch(() => 0)).pipe(
      Effect.tap((filled) => (filled > 0 ? changed({ kind: "paper" }) : Effect.void)),
      Effect.repeat(Schedule.spaced("30 seconds")),
      Effect.forkIn(scope),
    )

    // A route explored by a subagent: tie the route to the child chat when the subagent starts, and
    // log what the child searches and reads as the route's steps.
    yield* ctx.tool.hook("execute.after", (event) =>
      Effect.sync(() => {
        if (event.status !== "completed") return
        if (event.tool === "subagent") {
          const input = event.input as { description?: string; agent?: string; sessionID?: string }
          const routeId = routeOf(input.description ?? "")
          const output = event.result.output as { sessionID?: string } | undefined
          if (output?.sessionID) world.research.linkChild(output.sessionID, event.sessionID)
          // A follow-up to a running sub-agent keeps its route; a new one always gets a route, the one it
          // names or a new route titled by its brief, under the route its parent is exploring.
          if (!output?.sessionID || input.sessionID) return
          const route =
            routeId ??
            world.research.openBranch(world.research.chatOf(event.sessionID), {
              title: input.description?.trim() || `${input.agent ?? "researcher"} task`,
              parent: world.research.branchForSession(event.sessionID)?.id,
            }).id
          world.research.linkSubagent(route, output.sessionID, input.agent ?? "researcher")
          Effect.runFork(changed({ sessionID: event.sessionID, kind: "routes" }))
          return
        }
        const kind = STEP_TOOLS[event.tool]
        const branch = kind ? world.research.branchForSession(event.sessionID) : undefined
        if (!kind || !branch) return
        world.research.addStep(branch.id, kind, stepText(event.tool, event.input))
        Effect.runFork(changed({ sessionID: branch.sessionID, kind: "routes" }))
      }).pipe(Effect.ignore),
    )

    // When a subagent's chat goes idle, the route it was exploring is explored, unless it settled it itself.
    yield* ctx.session.hook("experimental.idle", (event) =>
      Effect.sync(() => {
        const branch = world.research.branchForSession(event.sessionID)
        if (!branch || branch.state !== "exploring" || event.background.length) return
        world.research.settleBranch(branch.sessionID, branch.id, "explored")
        Effect.runFork(changed({ sessionID: branch.sessionID, kind: "routes" }))
      }).pipe(Effect.ignore),
    )

    // Every request starts with a short, timed picture of the trader's world (see context.ts). It is
    // added to the request only, before the trader's latest message, and never stored in the chat.
    yield* ctx.session.hook("context", (event) =>
      Effect.sync(() => {
        // The engine adds the project's coding instructions (AGENTS.md), the skills list, code
        // references and the working directory for its coding agents. None of it is about markets and
        // it drowned out our prompts, so trading agents keep only the date.
        if (TRADING_AGENTS.has(event.agent))
          event.system = event.system.flatMap((part) => {
            const sources = (part.metadata?.experimental as { instructions?: { key: string; text: string }[] } | undefined)?.instructions
            if (!sources) return [part]
            const kept = sources.filter((source) => source.key === "core/date")
            return kept.length ? [{ ...part, text: kept.map((source) => source.text).join("\n\n") }] : []
          })
        const last = event.messages.findLastIndex((message) => message.role === "user")
        if (last < 0) return
        const latest = textOf(event.messages[last]!)
        // A sub-agent's report settles its route. The idle hook above misses agents that end in an error
        // (a provider's content filter, say), which otherwise stay "exploring" for good.
        const report = /^\s*<subagent sessionID="([^"]+)" state="([^"]+)"/.exec(latest)
        const route = report ? world.research.branchForSession(report[1]!) : undefined
        if (route?.state === "exploring") {
          const failed = report![2] !== "completed"
          world.research.settleBranch(route.sessionID, route.id, failed ? "open" : "explored", failed ? `its ${route.agent ?? "agent"} stopped with an error before reporting; run it again` : undefined)
          Effect.runFork(changed({ sessionID: route.sessionID, kind: "routes" }))
        }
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
              try: () => runCommand(registry, world, { name: fn, input: args(value), sessionID: context.sessionID, by: "agent" }),
              catch: fail,
            }).pipe(
              Effect.tap((result) => Effect.sync(() => (result.named && result.focus ? markChat(context.sessionID, result.focus, "desk") : undefined))),
              Effect.map((result) => ({ content: result.text })),
            ),
        })
      const write = <I, E>(
        name: string,
        description: string,
        input: Schema.Codec<I, E>,
        run: (input: I, context: { sessionID: string; agent: string }) => string | Promise<string>,
        kind?: "markets" | "theses" | "routes" | "evidence" | "map",
      ) =>
        editor.add({
          name,
          description,
          input,
          execute: (value: I, context) =>
            Effect.tryPromise({ try: async () => ({ content: await run(value, { sessionID: context.sessionID, agent: String(context.agent) }) }), catch: fail }).pipe(
              // Evidence, links, routes and forecasts all change the map's beliefs.
              Effect.tap(() => (kind ? Effect.sync(() => world.research.saveBeliefs()) : Effect.void)),
              Effect.tap(() => (kind ? changed({ sessionID: world.research.chatOf(context.sessionID), kind }) : Effect.void)),
            ),
        })

      const IncludeClosed = Schema.optional(
        Schema.Boolean.annotate({ description: "Also show closed, resolved or expired markets. Only when the trader explicitly asks for them." }),
      )
      add(
        "market_search",
        "search",
        Schema.Struct({
          query: Schema.String.annotate({ description: "Words to search for" }),
          tags: Schema.optional(
            Schema.Array(Schema.String).annotate({
              description: "Keep events with any of these topic tags, as shown on results (e.g. Politics, Crypto, Economy, Geopolitics, Commodities)",
            }),
          ),
          include_closed: IncludeClosed,
        }),
        (i) => [i.query, ...(i.tags ?? []).map((t) => `#${t.trim().replace(/\s+/g, "-")}`), i.include_closed ? "--closed" : ""].filter(Boolean).join(" "),
      )
      add("market_details", "market", Schema.Struct({ ticker: Ticker }), (i) => i.ticker)
      add("market_event", "event", Schema.Struct({ ticker: Ticker, include_closed: IncludeClosed }), (i) => `${i.ticker}${i.include_closed ? " --closed" : ""}`)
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
      add(
        "priced_in",
        "pricedin",
        Schema.Struct({
          ticker: Ticker,
          news_at: Schema.String.annotate({ description: "When the news first became public, ISO time in UTC" }),
          first_leak_at: Schema.optional(Schema.String.annotate({ description: "When an earlier rumour or leak appeared, ISO UTC" })),
        }),
        (i) => [i.ticker, i.news_at, i.first_leak_at].filter(Boolean).join(" "),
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
      // What a sub-agent is exploring: its route, so what it files lands on that route.
      const routeOfSession = (sessionID: string) => world.research.branchForSession(sessionID)
      const placeOf = (input: { ticker?: string | null; driver?: string | null }) => {
        if (input.ticker) {
          const target = world.views.target(input.ticker)
          if (!target) throw new Error(`unknown ticker ${input.ticker}`)
          return target
        }
        if (input.driver) {
          const node = world.research.node(input.driver)
          if (node.kind !== "driver") throw new Error(`"${input.driver}" is a market; give it as ticker`)
          return node.id
        }
        return undefined
      }
      write(
        "evidence_add",
        [
          "Record one dated, sourced fact about the world that changes how likely something is. Attach it to a market ticker (relative to its Yes),",
          "a driver ('Hot October PCE'), a map link id, a thesis or a claim. Market prices, spreads and model outputs are not evidence: put those in a note.",
          "likelihood: how many times more likely you would be to see this report if the direction you give is true than if it is not",
          "(1.2x barely diagnostic, 2x clear, 3x strong, 5x+ near-decisive; most news is 1.2x-2x). sure: how likely the report itself is accurate",
          "(0.95 primary or official, 0.85 reputable outlet, 0.65 single unconfirmed source). A web source is the article's own address; never invent one.",
        ].join(" "),
        Schema.Struct({
          ticker: Schema.optional(Schema.NullOr(Ticker)),
          driver: Schema.optional(Schema.NullOr(Schema.String.annotate({ description: "A driver on the map, by name" }))),
          link: Schema.optional(Schema.NullOr(Id.annotate({ description: "Map link id the evidence supports or undercuts" }))),
          thesis: Schema.optional(Schema.NullOr(Schema.String)),
          claim: Schema.optional(Schema.NullOr(Schema.String)),
          direction: Schema.Literals(["for", "against", "context"]).annotate({
            description: "for: makes Yes on the ticker (or the driver happening, or the link holding) more likely; against: less likely; context: background that moves nothing",
          }),
          likelihood: Schema.optional(Schema.Literals(LIKELIHOODS)),
          sure: Schema.optional(Num.annotate({ description: "How likely the report is accurate, 0.5 to 1" })),
          resolutive: Schema.optional(Schema.Boolean.annotate({ description: "True when this is the event the market resolves on, not background" })),
          summary: Schema.String,
          quote: Schema.optional(Schema.String),
          url: Schema.optional(Schema.String),
          published: Schema.optional(Schema.String.annotate({ description: "When the source was published, ISO date" })),
          script: Schema.optional(Schema.String.annotate({ description: "Path of the analysis script that produced this result" })),
        }),
        (input, context) => {
          if (input.link != null && !world.research.linkById(input.link)) throw new Error(`no map link ${input.link}`)
          if (input.direction !== "context" && !input.likelihood) throw new Error("give a likelihood: how much more likely this report is if it is true")
          const seen = input.published ? new Date(input.published) : undefined
          const evidence = world.views.addEvidence({
            claimId: input.claim ?? undefined,
            thesisId: input.thesis ?? undefined,
            target: placeOf(input),
            linkId: input.link ?? undefined,
            direction: input.direction,
            strength: input.likelihood ? undefined : "weak",
            lr: input.likelihood ? Number(input.likelihood.slice(0, -1)) : undefined,
            pTrue: input.sure,
            resolutive: input.resolutive,
            summary: input.summary,
            quote: input.quote,
            sourceUrl: input.url ?? input.script,
            sourceKind: input.script ? "script" : input.url ? "web" : "note",
            seenAt: seen && !Number.isNaN(seen.getTime()) ? seen : undefined,
            addedBy: context.agent,
            // Filed in this chat; when a subagent exploring a route files it, it belongs to that route
            // and to the chat the route is in.
            sessionID: world.research.chatOf(context.sessionID),
            branchId: routeOfSession(context.sessionID)?.id,
          })
          return `Saved #${evidence.id}.`
        },
        "evidence",
      )
      write(
        "not_found",
        [
          "Record a search that found nothing. Not finding a report is not evidence against it: it moves nothing unless it is diagnostic,",
          "meaning the report would almost certainly exist and be findable if the thing were true (say why), in which case give a likelihood.",
        ].join(" "),
        Schema.Struct({
          ticker: Schema.optional(Schema.NullOr(Ticker)),
          driver: Schema.optional(Schema.NullOr(Schema.String)),
          looked_for: Schema.String.annotate({ description: "What you searched for" }),
          where: Schema.String.annotate({ description: "Queries and sources searched" }),
          diagnostic: Schema.optional(Schema.String.annotate({ description: "Why it would surely have been found if true; omit when it might simply be unreported" })),
          likelihood: Schema.optional(Schema.Literals(LIKELIHOODS)),
        }),
        (input, context) => {
          if (input.diagnostic && !input.likelihood) throw new Error("a diagnostic search needs a likelihood")
          if (input.likelihood && !input.diagnostic) throw new Error("say why the search is diagnostic, or leave out the likelihood")
          const target = placeOf(input)
          if (!target) throw new Error("say which market or driver the search bears on")
          world.views.addEvidence({
            target,
            direction: input.diagnostic ? "against" : "context",
            strength: input.likelihood ? undefined : "weak",
            lr: input.likelihood ? Number(input.likelihood.slice(0, -1)) : undefined,
            kind: "not_found",
            summary: `Not found: ${input.looked_for} (searched ${input.where})${input.diagnostic ? `. Diagnostic: ${input.diagnostic}` : ""}`,
            sourceKind: "note",
            addedBy: context.agent,
            sessionID: world.research.chatOf(context.sessionID),
            branchId: routeOfSession(context.sessionID)?.id,
          })
          return input.diagnostic ? "Recorded as diagnostic: it counts against." : "Recorded. It moves nothing; say so when you report."
        },
        "evidence",
      )
      write(
        "market_note",
        "Add one dated line to the notes on a market (by ticker) or a driver: a resolution trap, what moved it, how the book trades, a fact worth remembering.",
        Schema.Struct({ subject: Subject, text: Schema.String }),
        (input) => {
          world.research.addNote(input.subject, input.text)
          return "Noted."
        },
      )
      write(
        "map_link",
        [
          "Record on the causal map that one thing moves another: a market or a driver ('US strikes on Iran') raises or lowers another.",
          "weight, from -1 to 1: how much of a move in `from` (in log-odds) carries to `to`; about 0.15 weak, 0.35 medium, 0.6 strong, near 1 when one",
          "nearly decides the other. Give a new driver its base rate (how likely before today's news). Linking the same pair again updates it.",
          "The map turns links, evidence and the desk's forecasts into a probability for every market. Returns the link id for evidence_add.",
        ].join(" "),
        Schema.Struct({
          from: Subject,
          to: Subject,
          effect: Schema.Literals(["raises", "lowers"]),
          strength: Schema.Literals(["weak", "medium", "strong"]),
          weight: Schema.optional(Num),
          from_base_rate: Schema.optional(Num.annotate({ description: "When `from` is a driver: how likely it was before the news, 0 to 1" })),
          why: Schema.String.annotate({ description: "One sentence: the mechanism" }),
        }),
        (input, context) => {
          const { link, created } = world.research.link({ ...input, by: context.agent })
          if (input.from_base_rate !== undefined) world.research.setPrior(input.from, input.from_base_rate, input.why)
          return `${created ? "Linked" : "Updated link"} #${link.id}: ${link.from.title} ${link.effect} ${link.to.title}.`
        },
        "map",
      )
      write(
        "map_retire",
        "Take a link off the causal map when it no longer holds, with the reason.",
        Schema.Struct({ link: Id, reason: Schema.String }),
        (input) => {
          const link = world.research.retire(input.link, input.reason)
          return `Retired #${link.id}.`
        },
        "map",
      )
      write(
        "explore_open",
        [
          "Open possibilities (routes) to explore, as children of a parent route; a sub-agent's routes go under the route it is exploring unless",
          "it names another. Use for what could happen and for new questions your findings raise, not for lookups. chance: how likely the",
          "possibility is to happen. Mark stance 'against' when it works against the view the chat leans to. Returns their ids.",
        ].join(" "),
        Schema.Struct({
          parent: Schema.optional(Schema.NullOr(Id)),
          possibilities: Schema.Array(
            Schema.Struct({
              title: Schema.String,
              ticker: Schema.optional(Schema.NullOr(Ticker)),
              stance: Schema.optional(Schema.NullOr(Schema.Literals(["against", "for"]))),
              chance: Num.annotate({ description: "How likely this possibility is to happen, 0 to 1" }),
            }),
          ),
        }),
        (input, context) => {
          const session = world.research.chatOf(context.sessionID)
          const parent = input.parent ?? routeOfSession(context.sessionID)?.id
          const opened = input.possibilities.map((p) =>
            world.research.openBranch(session, { title: p.title, parent, ticker: p.ticker ?? undefined, stance: p.stance ?? undefined, chance: p.chance }),
          )
          return opened.map((b) => `#${b.id} ${b.title}`).join("\n")
        },
        "routes",
      )
      write(
        "explore_settle",
        "Mark a route explored, or ruled out with the reason (it has not happened or cannot now), or reopen it.",
        Schema.Struct({
          id: Id,
          state: Schema.Literals(["explored", "ruled_out", "open"]),
          reason: Schema.optional(Schema.String),
        }),
        (input, context) => {
          const session = world.research.chatOf(context.sessionID)
          const branch = world.research.settleBranch(session, input.id, input.state, input.reason)
          return `#${branch.id} ${branch.state.replace("_", " ")}.`
        },
        "routes",
      )
      write(
        "explore_if",
        "Record what a market would be if a route comes true (e.g. if the ceasefire holds, the hike market falls to about 35%), and how likely the route is (chance).",
        Schema.Struct({ id: Id.annotate({ description: "Route id" }), ticker: Ticker, probability: Num, chance: Schema.optional(Num) }),
        (input) => {
          const branch = world.research.setIf(input.id, input.ticker, input.probability, input.chance)
          return `#${branch.id}: if it happens, ${input.ticker} at ${Math.round(input.probability * 100)}%.`
        },
        "routes",
      )
      // The desk's own view stands unblended only on near-decisive news that a fresh priced-in check shows the
      // market has not reacted to. Everything here is checked so a wish can't pass for an unpriced fact.
      const unpricedCheck = (target: string, evidenceId: number, own: number) => {
        const evidence = world.views.evidence({}).find((e) => e.id === evidenceId)
        if (!evidence || evidence.kind === "not_found") throw new Error(`no evidence #${evidenceId}`)
        if (!((evidence.lr ?? 0) >= 5 || evidence.resolutive)) throw new Error(`evidence #${evidenceId} is not near-decisive (5x or more, or the resolving event); the blend stands`)
        const event = world.storedTicker(target)?.eventId
        const bears =
          evidence.target !== undefined &&
          (world.storedTicker(evidence.target)?.eventId === event || (world.research.around(evidence.target)?.effects.some((l) => l.to.id === event) ?? false))
        if (!bears) throw new Error(`evidence #${evidenceId} is not on this market or on a driver linked into it`)
        const check = world.research.latestPricedIn(target)
        if (!check || Date.now() - check.checkedAt.getTime() > 6 * 60 * 60 * 1000) throw new Error("run priced_in on this market for that news first (within the last 6 hours)")
        const isNo = world.storedTicker(target)?.outcome === "No"
        const from = isNo ? 1 - check.yesAtNews : check.yesAtNews
        const quote = world.storedQuote(target)
        const market = quote?.mid ?? quote?.last
        if (market === undefined) throw new Error("no current price for this market")
        const expected = own - from
        if (Math.abs(expected) < 0.05) throw new Error("your view is within 5 points of the price at the news; there is nothing unpriced to record")
        if ((market - from) / expected >= 0.3) throw new Error(`the market has already moved ${Math.round(((market - from) / expected) * 100)}% of the way to your view since the news; it has reacted, so the blend stands`)
        return { evidenceId, from }
      }
      write(
        "desk_forecast",
        [
          "Record the desk's forecast that a market resolves Yes, once researched. Give your own view, formed before looking at the market;",
          "what is recorded is that view blended with the market price, two parts market to one part yours (the market alone near 0 or 100;",
          "your view alone when the book is wider than 10 points or one-sided, since its mid is not a price),",
          "because that blend forecasts better than either. lean says which way you think it resolves and must agree with your probability.",
          "because names the new evidence or analysis that moved you (evidence ids, routes, scripts). Moving your own view more than 10 points",
          "needs new evidence on the market, on what is linked into it, or on those links since your last forecast; one search that found",
          "nothing is not new evidence. If the map's probability differs from the recorded forecast by more than 5 points, say why.",
        ].join(" "),
        Schema.Struct({
          ticker: Ticker,
          probability: Num.annotate({ description: "Your own probability of Yes on this ticker, before the market, 0.01 to 0.99" }),
          lean: Schema.Literals(["yes", "no"]).annotate({ description: "Which way you expect this ticker to resolve" }),
          because: Schema.String.annotate({ description: "What new evidence or analysis moved you, by id where there is one" }),
          belief: Schema.optional(
            Schema.Literals(["yes", "no"]).annotate({
              description:
                "Only when you are convinced this ticker resolves that way, i.e. the other outcome would genuinely surprise you; leave it out otherwise. Must agree with lean.",
            }),
          ),
          rationale: Schema.String,
          unpriced: Schema.optional(
            Id.annotate({
              description:
                "Evidence id of near-decisive news (5x or more, or the resolving event) the market has not reacted to, per a priced_in check in the last 6 hours. Your view is then recorded unblended until the market moves 30% of the way to it or a day passes.",
            }),
          ),
        }),
        async (input, context) => {
          if (!(input.probability >= 0.01 && input.probability <= 0.99)) throw new Error("give a probability between 0.01 and 0.99")
          if (input.belief && input.belief !== input.lean) throw new Error(`a belief that it resolves ${input.belief} can't sit with a lean to ${input.lean}`)
          if ((input.lean === "yes") !== input.probability > 0.5)
            throw new Error(`you lean ${input.lean} but gave ${Math.round(input.probability * 100)}% for Yes; the probability is for Yes on ${input.ticker}`)
          const target = world.views.target(input.ticker)
          if (!target || target.startsWith("user:")) throw new Error(`unknown market ${input.ticker}`)
          const last = world.views.deskForecasts(target).at(-1)
          const lastOwn = last?.own ?? last?.probability
          if (last && lastOwn !== undefined && Math.abs(input.probability - lastOwn) > 0.1 && world.research.evidenceSince(target, last.createdAt.getTime()) === 0)
            throw new Error(
              `that moves your view ${Math.round(Math.abs(input.probability - lastOwn) * 100)} points from last time (${Math.round(lastOwn * 100)}%) with no new evidence on this market or what drives it since; research first, or move less`,
            )
          const unpriced = input.unpriced === undefined ? undefined : unpricedCheck(target, input.unpriced, input.probability)
          const recorded = await world.views.addDeskForecast({
            unpriced,
            belief: input.belief,
            target,
            probability: input.probability,
            rationale: input.rationale,
            lean: input.lean,
            because: input.because,
            sessionID: world.research.chatOf(context.sessionID),
          })
          markChat(context.sessionID, target, "desk")
          const node = world.storedTicker(target)?.eventId
          const belief = node ? world.research.beliefs().get(node) : undefined
          const pct = (p: number) => `${Math.round(p * 100)}%`
          const market = recorded.marketPrice === undefined ? "" : `, market ${pct(recorded.marketPrice)}`
          const map = belief ? ` The map now has ${pct(belief.q)}.` : ""
          const book = world.storedQuote(target)
          const wide = !unpriced && recorded.blendAlt === undefined
          const how = unpriced
            ? "unblended, on news the market has not priced; it reverts to the blend once the market reacts or after a day"
            : wide
              ? `your view, not blended: the book is too wide or one-sided to be a price (bid ${book?.bid === undefined ? "none" : pct(book.bid)}, ask ${book?.ask === undefined ? "none" : pct(book.ask)})`
              : `blended two parts market to one part yours: your view ${pct(input.probability)}${market}`
          return `Recorded ${pct(recorded.probability)} on ${input.ticker} (${how}).${input.belief ? ` Belief: resolves ${input.belief === "yes" ? "Yes" : "No"}.` : ""}${map}`
        },
        "markets",
      )
      write(
        "thesis_draft",
        "Note a thesis that is taking shape in this chat, without asking the trader. It shows as 'forming' in their Theses tab, where they can save it. Include the Markdown document (## Why, ## The case, ## What would change my mind).",
        Schema.Struct({
          title: Schema.String,
          statement: Schema.String,
          kill: Schema.optional(Schema.String.annotate({ description: "What would prove the thesis wrong" })),
          horizon: Schema.optional(Schema.String),
          markets: Schema.optional(Schema.Array(Ticker)),
          body: Schema.String.annotate({ description: "The thesis document, Markdown" }),
        }),
        (input, context) => {
          const markets = (input.markets ?? []).flatMap((t) => world.storedTicker(world.views.target(t) ?? "")?.eventId ?? [])
          const draft = world.views.saveDraft({ sessionID: world.research.chatOf(context.sessionID), title: input.title, statement: input.statement, kill: input.kill, horizon: input.horizon, markets, body: input.body })
          return `Noted "${draft.title}" as forming.`
        },
        "theses",
      )

      // One order tool for paper and real money. `paper_order` stays as a deprecated alias of the paper
      // account until the next minor version.
      const orderTool = (name: "order" | "paper_order") =>
        editor.add({
          name,
          description:
            name === "paper_order"
              ? "Deprecated: use `order`. Propose a paper trade when the trader asks for one."
              : "Propose a trade when the trader asks for one, on paper (the default) or on their live Polymarket account when they say so. The trader sees an order card with the fill price, fees, what it pays either way, the rule that decides the market and the limits after, and chooses Place or Cancel. With limitPrice the order rests until the book reaches that price. Never call it unless the trader asked to trade, and use the live account only when they asked for real money.",
          input: Schema.Struct({
            ticker: Ticker,
            side: Schema.Literals(["buy", "sell"]),
            shares: Schema.optional(Schema.Number),
            usd: Schema.optional(Schema.Number.annotate({ description: "Dollars to spend, instead of shares" })),
            limitPrice: Schema.optional(Schema.Number.annotate({ description: "Rest the order at this price (0.01 to 0.99) instead of filling at market" })),
            thesis: Schema.optional(Schema.String.annotate({ description: "Thesis id this trade expresses" })),
            account: Schema.optional(Schema.Literals(["paper", "live"]).annotate({ description: "paper (default) or live: real money from the trader's wallet" })),
          }),
          execute: (input, context) =>
            Effect.gen(function* () {
              const live = name === "order" && input.account === "live"
              const instrumentId = world.views.target(input.ticker)
              if (!instrumentId || instrumentId.startsWith("user:")) return yield* fail(new Error(`unknown market ${input.ticker}`))
              const limit = input.limitPrice
              if (limit !== undefined && !(limit > 0 && limit < 1)) return yield* fail(new Error("a limit price is between 0.01 and 0.99"))
              // A live order needs a wallet ready to trade before the card is worth showing.
              const signer = live ? yield* Effect.tryPromise({ try: () => readyWallet(), catch: fail }) : undefined
              // A limit order in dollars buys as many shares as the dollars cover at the limit.
              const shares = limit !== undefined && input.shares === undefined && input.usd !== undefined ? Math.floor(input.usd / limit) : input.shares
              const order: { instrumentId: string; side: "buy" | "sell"; shares?: number; usd?: number; thesisId?: string } = {
                instrumentId,
                side: input.side,
                shares,
                usd: limit !== undefined ? undefined : input.usd,
                thesisId: input.thesis ? world.views.thesis(input.thesis)?.id : undefined,
              }
              // The card asks; "change" on its thesis row comes back as a rejection naming the thesis, and
              // the order is priced again for that thesis and asked again.
              const ask = (thesisId: string | undefined): Effect.Effect<{ preview: OrderPreview; thesisId?: string }, ToolFailure | Tool.Error> =>
                Effect.gen(function* () {
                  const preview = yield* Effect.tryPromise({ try: () => world.paper.preview({ ...order, thesisId }), catch: fail })
                  const pay = limit !== undefined ? preview.shares * limit + preview.fee : preview.cash
                  const check = signer
                    ? { ...(yield* Effect.tryPromise({ try: () => liveImpact(world, preview, pay), catch: fail })), caps: signer.caps, spentToday: signer.spentToday }
                    : undefined
                  const card = yield* Effect.tryPromise({ try: () => orderCard(world, preview, { limitPrice: limit, live: check }), catch: fail })
                  const changed = yield* ctx.permission
                    .assert({
                      sessionID: context.sessionID,
                      agent: context.agent,
                      action: "order",
                      resources: [preview.ticker],
                      metadata: { title: `${live ? "Live: " : ""}${preview.side === "buy" ? "Buy" : "Sell"} ${preview.ticker}`, lines: orderLines(orderOutput(world, preview, false).data), card },
                      source: { type: "tool", messageID: context.messageID, id: context.id },
                    })
                    .pipe(
                      Effect.as(undefined),
                      Effect.catch((error) => {
                        const message = String((error as { message?: unknown }).message ?? "")
                        return message.startsWith("CHANGE THESIS ") ? Effect.succeed(message.slice("CHANGE THESIS ".length).trim()) : Effect.fail(error)
                      }),
                    )
                  if (changed === undefined) return { preview, thesisId: preview.thesisId }
                  return yield* ask(changed === "none" ? undefined : changed)
                })
              const asked = yield* ask(order.thesisId)
              const preview = asked.preview
              order.thesisId = asked.thesisId
              markChat(context.sessionID, instrumentId, "desk")
              if (live) {
                // Polymarket takes limit orders only: "at market" is a limit at the last level the preview
                // walks, so it fills now at the prices the card showed and no worse.
                const price = limit ?? preview.levels.at(-1)?.price
                if (price === undefined) return yield* fail(new Error("the book has no price to fill at"))
                const shares = Math.floor(preview.shares * 100) / 100
                const placed = yield* Effect.tryPromise({
                  try: () => placeOrder({ tokenId: nativeToken(instrumentId), side: input.side, shares, limitPrice: price, approvedAt: Date.now() }),
                  catch: (cause) => fail(new Error(`Not placed: ${cause instanceof Error ? cause.message : String(cause)}`)),
                })
                yield* changed({ sessionID: context.sessionID, kind: "live" })
                return {
                  content: `Live order ${placed.orderId} placed on Polymarket (${placed.status}): ${input.side} ${shares} ${preview.ticker} at ${(price * 100).toFixed(1)}¢ or better.`,
                }
              }
              if (limit !== undefined) {
                const rested = yield* Effect.tryPromise({
                  try: () => world.paper.rest({ instrumentId, side: input.side, shares: preview.shares, limitPrice: limit, thesisId: preview.thesisId, by: String(context.agent) }),
                  catch: fail,
                })
                yield* changed({ sessionID: context.sessionID, kind: "paper" })
                return { content: `Limit order #${rested.id} placed (paper): ${rested.side} ${rested.shares} ${preview.ticker} at ${(limit * 100).toFixed(1)}¢ or better. It fills whole when the book reaches that price.` }
              }
              // The trader saw any breach on the card and chose Place: that is the override.
              const placed = yield* Effect.tryPromise({
                try: () => world.paper.place({ ...order, override: true, by: String(context.agent) }),
                catch: fail,
              })
              yield* changed({ sessionID: context.sessionID, kind: "paper" })
              return { content: orderOutput(world, placed, true).text }
            }),
        })
      orderTool("order")
      orderTool("paper_order")

      editor.add({
        name: "thesis_save",
        description:
          "Ask the trader to save a view as a thesis, once it has clearly taken shape in the conversation, or to update a saved one (give its id, or its exact title): its statement, \"wrong if\", horizon, document or markets. The trader sees it and chooses Save or Not now. Updating never creates a second thesis. Include the markets it bears on, its claims, and the map link ids it rests on.",
        input: Schema.Struct({
          id: Schema.optional(Schema.String.annotate({ description: "A saved thesis to update instead of creating a new one" })),
          title: Schema.String,
          statement: Schema.String,
          horizon: Schema.optional(Schema.String),
          kill: Schema.optional(Schema.String.annotate({ description: "What would prove the thesis wrong" })),
          markets: Schema.optional(Schema.Array(Ticker)),
          claims: Schema.optional(Schema.Array(Schema.Struct({ text: Schema.String, ticker: Schema.optional(Ticker) }))),
          links: Schema.optional(Schema.Array(Schema.Number)),
          body: Schema.optional(Schema.String.annotate({ description: "The thesis document, Markdown (## Why, ## The case, ## What would change my mind)" })),
        }),
        execute: (input, context) =>
          Effect.gen(function* () {
            // A saved thesis with this id, or an active one with this exact title, is updated, not duplicated.
            const existing = input.id
              ? world.views.thesis(input.id)
              : world.views.theses("active").find((t) => t.title.toLowerCase() === input.title.trim().toLowerCase())
            if (input.id && !existing) return yield* Effect.fail(new ToolFailure({ message: `no thesis ${input.id}` }))
            const markets = (input.markets ?? []).flatMap((t) => world.views.target(t) ?? [])
            const links = (input.links ?? []).flatMap((id) => world.research.linkById(id) ?? [])
            // The draft is what the trader decides on; it stays as the record of a "Not now".
            const draft =
              world.views.drafts({ sessionID: context.sessionID, status: "open" }).find((d) => d.title.toLowerCase() === input.title.toLowerCase()) ??
              world.views.saveDraft({
                sessionID: context.sessionID,
                title: input.title,
                statement: input.statement,
                kill: input.kill,
                horizon: input.horizon,
                markets: markets.flatMap((m) => world.storedTicker(m)?.eventId ?? []),
                body: input.body ?? "",
              })
            const decision = yield* ctx.permission
              .assert({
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
                body: input.body,
                card: thesisCard({
                  title: input.title,
                  kill: input.kill,
                  horizon: input.horizon,
                  markets: markets.map((m) => {
                    const listed = world.storedTicker(m)
                    const quote = world.storedQuote(m)
                    return { name: listed ? String(listed.terms.question ?? listed.name) : m, yes: quote?.mid ?? quote?.last }
                  }),
                  body: input.body ?? "",
                  file: `theses/${slugify(input.title)}.md`,
                }),
              },
              source: { type: "tool", messageID: context.messageID, id: context.id },
              })
              .pipe(
                // "Edit first" comes back as a rejection carrying the edited file: save that version.
                Effect.map(() => undefined),
                Effect.catch((error) => {
                  const message = String((error as { message?: unknown }).message ?? "")
                  const edited = message.startsWith("EDITED THESIS\n") ? parseThesisFile(message.slice("EDITED THESIS\n".length)) : undefined
                  if (edited) return Effect.succeed(edited)
                  return Effect.sync(() => world.views.settleDraft(draft.id, "dismissed")).pipe(
                    Effect.andThen(changed({ sessionID: context.sessionID, kind: "theses" })),
                    Effect.andThen(Effect.fail(error)),
                  )
                }),
              )
            const final = {
              title: decision?.title ?? input.title,
              statement: decision?.statement || input.statement,
              horizon: decision ? decision.horizon : input.horizon,
              kill: decision ? decision.kill : input.kill,
              body: decision?.notes ?? input.body,
            }
            return yield* Effect.try({
              try: () => {
                const fields = { title: final.title, statement: final.statement, horizon: final.horizon, kill: final.kill, markets, notes: final.body }
                const thesis = existing ? world.views.updateThesis(existing.id, fields) : world.views.createThesis(fields)
                world.views.settleDraft(draft.id, "saved", thesis.id)
                for (const c of input.claims ?? [])
                  world.views.addClaim(thesis.id, { text: c.text, target: c.ticker ? world.views.target(c.ticker) : undefined })
                world.research.accept(links.map((l) => l.id))
                return { content: `The trader ${existing ? "updated" : "saved"} the thesis "${thesis.title}" (${thesis.id})${decision ? " after editing it" : ""}.` }
              },
              catch: fail,
            }).pipe(Effect.tap(() => changed({ sessionID: context.sessionID, kind: "theses" })))
          }),
      })
    })
  }),
  })
}

/** The route a subagent explores, from "route #12: ..." in its description. */
export function routeOf(description: string) {
  const match = /route #(\d+)/i.exec(description)
  return match ? Number(match[1]) : undefined
}

/** One short line for a route step, from a tool call's input. */
function stepText(tool: string, input: unknown) {
  const value = (input ?? {}) as { query?: string; url?: string; summary?: string }
  if (tool === "evidence_add") return value.summary ?? "filed evidence"
  if (tool === "webfetch") return `read ${value.url ?? "a page"}`
  return `searched "${value.query ?? ""}"`
}

/** Numbers as models send them: 12 or "12", never Infinity or NaN. */
const Num = Schema.Union([Schema.Finite, Schema.FiniteFromString])
const Id = Num
/** Likelihood ratios an agent can give for a piece of evidence. */
const LIKELIHOODS = ["1.2x", "1.5x", "2x", "3x", "5x", "10x"] as const
const Ticker = Schema.String.annotate({ description: "Market ticker, e.g. FED-CUT-RATES-MAR26.Y; find tickers with market_search" })
const Subject = Schema.String.annotate({ description: "A market ticker, or a short name for something that is not a market ('US strikes on Iran')" })

/** The plain text of a request message. */
function textOf(message: { content: unknown }) {
  if (typeof message.content === "string") return message.content
  if (!Array.isArray(message.content)) return ""
  return message.content.flatMap((part: { type?: string; text?: string }) => (part.type === "text" && part.text ? [part.text] : [])).join(" ")
}

/** The wallet ready to trade, or a rejection saying what is missing. */
async function readyWallet() {
  const status = await walletStatus()
  if (status.state === "ready") return status
  if (status.state === "none") throw new Error("No wallet yet: add one in Portfolio → Live.")
  throw new Error(status.reason)
}

/** A Polymarket token id from an instrument id. */
function nativeToken(instrumentId: string) {
  return instrumentId.replace(/^polymarket:/, "")
}
