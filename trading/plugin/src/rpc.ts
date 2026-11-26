import { Rpc } from "@opencode/schema/rpc"
import { Schema } from "effect"

const Result = Schema.Struct({
  fn: Schema.String,
  title: Schema.String,
  notice: Schema.String,
  text: Schema.String,
  data: Schema.Unknown,
  focus: Schema.optional(Schema.String),
  named: Schema.optional(Schema.Boolean),
})

const Scope = Schema.Union([
  Schema.Struct({ sessionID: Schema.String }),
  Schema.Struct({ sessionIDs: Schema.Array(Schema.String) }),
  Schema.Struct({ thesisID: Schema.String }),
])

/** What changed, so the TUI refreshes only the tab or page that shows it. */
const Changed = Schema.Struct({
  sessionID: Schema.optional(Schema.String),
  kind: Schema.Literals(["markets", "theses", "routes", "evidence", "map", "paper", "cases", "home", "live", "company"]),
})

const Command = Schema.Struct({
  name: Schema.String,
  title: Schema.String,
  usage: Schema.String,
  description: Schema.String,
})

/**
 * The trading plugin's RPC, shared by the server plugin and the TUI. The TUI
 * lists the commands, runs one by name with the raw text after `/name`, and
 * gets back the text the agent reads plus the data its widget draws. The
 * schemas are Standard Schemas so Promise clients can call it.
 */
export const Definition = Rpc.define({
  id: "aryabhata.trading",
  methods: {
    commands: {
      input: Schema.toStandardSchemaV1(Schema.Struct({})),
      output: Schema.toStandardSchemaV1(Schema.Array(Command)),
    },
    /** What the rail shows for a chat that can change without the trader acting: the market in focus. */
    state: {
      input: Schema.toStandardSchemaV1(Schema.Struct({ sessionID: Schema.String })),
      output: Schema.toStandardSchemaV1(
        Schema.Struct({ focus: Schema.optional(Schema.Struct({ ticker: Schema.String, price: Schema.optional(Schema.Number) })) }),
      ),
    },
    focus: {
      input: Schema.toStandardSchemaV1(Schema.Struct({ sessionID: Schema.String, instrumentId: Schema.String })),
      output: Schema.toStandardSchemaV1(Schema.Struct({})),
    },
    run: {
      input: Schema.toStandardSchemaV1(
        Schema.Struct({
          name: Schema.String,
          input: Schema.optional(Schema.String),
          sessionID: Schema.optional(Schema.String),
          // A background read (the rail refreshing), not something the trader did.
          quiet: Schema.optional(Schema.Boolean),
        }),
      ),
      output: Schema.toStandardSchemaV1(Result),
      // A mistake the trader can fix: unknown ticker, bad arguments. Its message is shown as-is.
      errors: { invalid: Schema.toStandardSchemaV1(Schema.Struct({})) },
    },
    /** One tab of the right panel, for a chat, the chats of a study, or a thesis. Rows come in screen order. */
    tab: {
      input: Schema.toStandardSchemaV1(
        Schema.Struct({
          scope: Scope,
          tab: Schema.Literals(["markets", "theses", "routes", "evidence", "map"]),
          query: Schema.optional(Schema.String),
          filter: Schema.optional(Schema.String),
          open: Schema.optional(Schema.String),
        }),
      ),
      output: Schema.toStandardSchemaV1(Schema.Unknown),
    },
    /** A page in the left column. Home and first run take the study's chats and when the trader was last here. */
    page: {
      input: Schema.toStandardSchemaV1(
        Schema.Struct({
          page: Schema.Literals(["home", "thesis", "holdings", "record", "live", "company"]),
          id: Schema.optional(Schema.String),
          sessionIDs: Schema.optional(Schema.Array(Schema.String)),
          since: Schema.optional(Schema.Number),
        }),
      ),
      output: Schema.toStandardSchemaV1(Schema.Unknown),
    },
    /** The account figure at the right of the top line, and whether the new panel is on. */
    header: {
      input: Schema.toStandardSchemaV1(Schema.Struct({})),
      output: Schema.toStandardSchemaV1(
        Schema.Struct({ account: Schema.Literals(["paper", "live"]), equity: Schema.Number, pnl: Schema.Number, panel: Schema.Boolean }),
      ),
    },
    /**
     * The live wallet: `status` says whether it is set up and connected; `connect` reads the keychain again
     * after the TUI created, imported or removed the key; `cancel` cancels a live order.
     */
    live: {
      input: Schema.toStandardSchemaV1(
        Schema.Union([
          Schema.Struct({ action: Schema.Literal("status") }),
          Schema.Struct({ action: Schema.Literal("connect") }),
          Schema.Struct({ action: Schema.Literal("cancel"), orderId: Schema.String }),
        ]),
      ),
      output: Schema.toStandardSchemaV1(Schema.Unknown),
      errors: { invalid: Schema.toStandardSchemaV1(Schema.Struct({})) },
    },
    /**
     * A company's model: `link` ties the chat its page talks in to the company, so the desk knows which one
     * is meant; `undo` brings back the assumptions from before the last change, or from before `since`.
     */
    model: {
      input: Schema.toStandardSchemaV1(
        Schema.Union([
          Schema.Struct({ action: Schema.Literal("link"), ticker: Schema.String, sessionID: Schema.String }),
          Schema.Struct({ action: Schema.Literal("undo"), ticker: Schema.String, since: Schema.optional(Schema.Number) }),
        ]),
      ),
      output: Schema.toStandardSchemaV1(Schema.Struct({})),
      errors: { invalid: Schema.toStandardSchemaV1(Schema.Struct({})) },
    },
    /** Cancels a resting paper limit order. */
    limit: {
      input: Schema.toStandardSchemaV1(Schema.Struct({ id: Schema.Number, action: Schema.Literal("cancel") })),
      output: Schema.toStandardSchemaV1(Schema.Struct({})),
      errors: { invalid: Schema.toStandardSchemaV1(Schema.Struct({})) },
    },
  },
  events: { changed: { schema: Schema.toStandardSchemaV1(Changed) } },
})
