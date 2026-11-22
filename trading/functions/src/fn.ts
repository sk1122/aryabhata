import type { World } from "@aryabhata/world"

/**
 * One function, defined once. The registry turns it into a slash command
 * (`/chart FED-CUT-MAR26 1w`), an agent tool, a side-panel widget and a chat
 * notice. Functions read the world store only, never the model, so their
 * numbers are exact and carry the time they were true.
 */
export interface Fn<Data = unknown> {
  /** Slash command name, lower case: "chart" for `/chart`. */
  name: string
  title: string
  /** Usage shown in completion and help, e.g. "[ticker] [1d|1w|1m|all]". */
  usage: string
  description: string
  /** Whether the first argument is an instrument, falling back to the chat's focus. */
  instrument: "required" | "optional" | "none"
  /** What the function's own first argument looks like (a range, a size), so it is not mistaken for a ticker. */
  argument?: RegExp
  run(input: FnInput, world: World): Promise<Output<Data>>
  /** Agent-callable form. Omit for functions only the trader should run. */
  tool?: { name: string; description: string }
}

export interface FnInput {
  /** Resolved instrument id, when the function takes one. */
  instrumentId?: string
  /** Remaining arguments after the ticker. */
  args: string[]
  /** The chat the command runs in, when there is one. */
  sessionID?: string
}

/** What a function returns before the runner adds its name and the new focus. */
export interface Output<Data> {
  title: string
  /** One line for the chat transcript. */
  notice: string
  /** Full plain-text result the agent reads, with as-of times. */
  text: string
  /** Structured data for the widget. JSON-serializable: dates are ISO strings. */
  data: Data
}

/** A completed command, as sent to the TUI and stored in the chat. */
export interface Result<Data = unknown> extends Output<Data> {
  fn: string
  /** Instrument the chat should now focus on, if the command looked at one. */
  focus?: string
  /** The input named that instrument, rather than the runner falling back to the chat's focus. */
  named?: boolean
}

/** A mistake the trader can fix (unknown ticker, bad arguments). Shown as-is. */
export class FnError extends Error {
  override name = "FnError"
}

export class FnRegistry {
  private readonly byName = new Map<string, Fn<any>>()

  register(fn: Fn<any>) {
    if (!/^[a-z][a-z-]{1,15}$/.test(fn.name)) throw new Error(`function name must be 2-16 lower-case letters: ${fn.name}`)
    if (this.byName.has(fn.name)) throw new Error(`duplicate function: ${fn.name}`)
    this.byName.set(fn.name, fn)
    return this
  }

  get(name: string) {
    return this.byName.get(name.toLowerCase())
  }

  all() {
    return [...this.byName.values()]
  }

  tools() {
    return this.all().filter((fn) => fn.tool)
  }
}
