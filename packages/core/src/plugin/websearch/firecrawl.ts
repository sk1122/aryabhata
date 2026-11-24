export * as WebSearchFirecrawl from "./firecrawl.js"

import { define } from "@opencode/plugin/effect/plugin"
import { Effect, Option, Schema, Scope } from "effect"
import { HttpClient } from "effect/http"
import { App } from "../../app.js"
import { WebSearchMcp } from "./mcp.js"
import { WebSearchProvider } from "./provider.js"

export const endpoint = "https://mcp.firecrawl.dev/v2/mcp"

const McpInput = Schema.Struct({
  query: Schema.String,
  limit: Schema.Number.pipe(Schema.optional),
})

const McpOutput = Schema.Struct({
  content: Schema.Array(Schema.Struct({ type: Schema.Literal("text"), text: Schema.String })),
  isError: Schema.Boolean.pipe(Schema.optional),
})

const SearchResponse = Schema.fromJsonString(
  Schema.Struct({
    success: Schema.Literal(true),
    data: Schema.Struct({
      web: Schema.Array(
        Schema.Struct({
          url: Schema.String,
          title: Schema.NullOr(Schema.String).pipe(Schema.optional),
          description: Schema.NullOr(Schema.String).pipe(Schema.optional),
        }),
      ),
    }),
  }),
)
const decodeSearchResponse = Schema.decodeUnknownOption(SearchResponse)

export const Plugin = define<HttpClient.HttpClient | Scope.Scope>({
  id: "opencode.websearch.firecrawl",
  effect: Effect.fn("WebSearchFirecrawl.Plugin")(function* (ctx) {
    const http = yield* HttpClient.HttpClient
    yield* WebSearchProvider.register(ctx, {
      id: "firecrawl",
      name: "Firecrawl",
      env: "FIRECRAWL_API_KEY",
      execute: (input, credential) =>
        Effect.gen(function* () {
          const result = yield* WebSearchMcp.call(
            http,
            endpoint,
            "firecrawl_search",
            { input: McpInput, output: McpOutput },
            { query: input.query, limit: 8 },
            {
              "User-Agent": App.useragent(ctx.app),
              ...(credential?.type === "key" ? { Authorization: `Bearer ${credential.key}` } : {}),
            },
          )
          const content = result?.content.find((item) => item.text)
          const response = content ? Option.getOrUndefined(decodeSearchResponse(content.text)) : undefined
          // Firecrawl refuses keyless use, or a spent quota, with HTTP 200 and a message in place of results. Read as
          // an empty list it looks like a search that found nothing, and the session stays on this provider.
          if (result?.isError || !response) {
            const reason = content?.text.split("\n")[0]?.slice(0, 200) ?? "empty reply"
            return yield* Effect.fail(
              new WebSearchProvider.Exhausted(
                `Web search is unavailable: Firecrawl answered "${reason}". This is not a search that found nothing.`,
                /keyless/i.test(reason) ? 6 * 60 * 60 * 1000 : 5 * 60 * 1000,
              ),
            )
          }
          return response.data.web.map((item) => ({
            url: item.url,
            ...(item.title ? { title: item.title } : {}),
            ...(item.description ? { content: item.description } : {}),
            time: {},
          }))
        }),
    })
  }),
})
