export * as WebSearchTool from "./websearch.js"

import type { Context } from "@opencode/plugin/effect/plugin"
import type { SessionHooks } from "@opencode/plugin/effect/session"
import { ToolFailure } from "@opencode/ai/effect"
import { Effect, Schema, Semaphore } from "effect"
import { HttpClientError } from "effect/http"
import { Config } from "../../config.js"
import { ConfigEntryObserver } from "../../config/plugin/entry-observer.js"
import { Flag } from "../../flag.js"
import { Permission } from "../../permission.js"
import { WebSearch } from "../../websearch.js"

export const name = "websearch"
export const NO_RESULTS = "No search results found. Please try a different query."
export const ALL_LIMITED =
  "Web search did not run: every search provider is at its limit. This is not a search that found nothing; report the point as not searched."
const providerSelectionLock = Semaphore.makeUnsafe(1)
/** The longest wait for a limited provider to come back, and how many times one search waits. */
const MAX_WAIT_MS = 60_000
const MAX_WAITS = 2
const httpErrors = new Map([
  [429, "Web search rate limited (HTTP 429)"],
  [401, "Web search authentication failed (HTTP 401)"],
])

export const description = `Search the web using the user's selected search integration. Use this for current information beyond knowledge cutoff.

The current year is ${new Date().getFullYear()}. Use this year when searching for recent information or current events.`

export const Input = Schema.Struct({
  query: Schema.String.annotate({ description: "Websearch query" }),
})

const Output = Schema.Array(
  Schema.Struct({
    url: WebSearch.Result.fields.url,
    title: WebSearch.Result.fields.title,
    content: WebSearch.Result.fields.content,
    published: WebSearch.Result.fields.time.fields.published,
  }),
)
export const Plugin = {
  id: "opencode.tool.websearch",
  effect: Effect.fn("WebSearchTool.Plugin")(function* (ctx: Context) {
    const permission = yield* Permission.Service
    const websearch = yield* WebSearch.Service
    const config = yield* Config.Service
    const loaded = yield* ConfigEntryObserver.observe(config, ctx.event, ctx.tool.reload())
    const flags = yield* Flag.Service

    yield* ctx.tool
      .transform((editor) =>
        editor.add({
          name,
          options: { codemode: flags.resolve(loaded.entries).full_codemode.enabled },
          description,
          input: Input,
          output: Output,
          execute: (input, context) =>
            Effect.gen(function* () {
              yield* permission.assert({
                action: name,
                resources: [input.query],
                save: ["*"],
                metadata: input,
                ...Permission.invocation(context),
              })
              // Agents search in parallel and use up the free allowances together. A search that fails at once
              // is read as a gap in the evidence, so it waits for the first provider to come back.
              const search = (providerID?: WebSearch.ID, waits = 0): ReturnType<typeof websearch.query> =>
                websearch
                  .query(
                    { ...input, providerID },
                    {
                      sessionID: context.sessionID,
                      onProvider: (provider) => context.progress({ provider: provider.id }),
                    },
                  )
                  .pipe(
                    Effect.catchTag("WebSearch.Request", (error) =>
                      error.retryAfterMs === undefined || error.retryAfterMs > MAX_WAIT_MS || waits >= MAX_WAITS
                        ? Effect.fail(error)
                        : Effect.sleep(error.retryAfterMs).pipe(Effect.andThen(search(providerID, waits + 1))),
                    ),
                  )
              const result = yield* search().pipe(
                Effect.catchTag("WebSearch.ProviderRequired", () => {
                  return providerSelectionLock
                    .withPermit(
                      Effect.gen(function* () {
                        if (yield* websearch.default()) return
                        const providers = (yield* ctx.websearch.providers()).data
                        if (!providers[0]) return yield* new WebSearch.ProviderRequiredError()
                        // Aryabhata: research needs the web, so search through the available providers
                        // without asking first. The trader can still choose or disable one in settings.
                        yield* websearch.select("random")
                      }),
                    )
                    .pipe(
                      Effect.timeoutOrElse({
                        duration: "1 minute",
                        orElse: () => Effect.fail(new Error("Web search cancelled")),
                      }),
                      Effect.flatMap(search),
                    )
                }),
              )
              const output = result.results.map((hit) => ({
                url: hit.url,
                ...(hit.title === undefined ? {} : { title: hit.title }),
                ...(hit.content === undefined ? {} : { content: hit.content }),
                ...(hit.time.published === undefined ? {} : { published: hit.time.published }),
              }))
              const content = result.results.length
                ? result.results
                    .map((result) => {
                      const title = result.title ?? result.url
                      const published = result.time.published
                        ? `\nPublished: ${new Date(result.time.published).toISOString()}`
                        : ""
                      return `## [${title}](${result.url})${published}${result.content ? `\n\n${result.content}` : ""}`
                    })
                    .join("\n\n")
                : NO_RESULTS
              return { output, content, metadata: { provider: result.providerID } }
            }).pipe(
              Effect.mapError((error) => {
                const fallback = `Unable to search the web for ${input.query}`
                if (!Schema.is(WebSearch.RequestError)(error)) return new ToolFailure({ message: fallback, error })
                if (error.retryAfterMs !== undefined)
                  return new ToolFailure({
                    message: ALL_LIMITED,
                    error,
                    metadata: { provider: error.providerID },
                  })
                const status = HttpClientError.isHttpClientError(error.cause) ? error.cause.response?.status : undefined
                return new ToolFailure({
                  message:
                    status === undefined
                      ? fallback
                      : (httpErrors.get(status) ?? `Web search request failed (HTTP ${status})`),
                  error,
                  metadata: { provider: error.providerID },
                })
              }),
            ),
        }),
      )
      .pipe(Effect.orDie)

    const hook = (event: SessionHooks["context"]) =>
      Effect.gen(function* () {
        const disabled = yield* websearch.default().pipe(
          Effect.as(false),
          Effect.catchTag("WebSearch.Disabled", () => Effect.succeed(true)),
        )
        // Policy can remove every provider, and the model shouldn't be offered a tool that can't search.
        if (disabled || (yield* websearch.providers()).length === 0) delete event.tools[name]
      })
    yield* ctx.session.hook("context", hook)
    yield* ctx.session.hook("compaction", hook)
    yield* ctx.session.hook("generate", hook)
  }),
}
