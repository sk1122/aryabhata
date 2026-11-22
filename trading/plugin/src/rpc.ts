import { Rpc } from "@opencode/schema/rpc"
import { Schema } from "effect"

const Result = Schema.Struct({
  fn: Schema.String,
  title: Schema.String,
  notice: Schema.String,
  text: Schema.String,
  data: Schema.Unknown,
  focus: Schema.optional(Schema.String),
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
  },
  events: {},
})
