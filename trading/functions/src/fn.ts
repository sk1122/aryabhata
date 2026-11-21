import type { Capability } from "@aryabhata/venue-sdk"

/**
 * One function, defined once. The registry turns it into a terminal command
 * (`TICKER CODE args`), a widget, a context summary, and optionally an agent tool.
 * Functions read the world model only, never the model, so their numbers are exact.
 */
export interface Fn<Args = Record<string, unknown>, Data = unknown> {
  /** Bloomberg-style mnemonic, upper case: "GP", "OB", "PORT". */
  code: string
  title: string
  /** One line for HELP and the palette. */
  help: string
  /** Whether the function takes an instrument (from the command or the current focus). */
  instrument: "required" | "optional" | "none"
  /** Parses positional args after the code, e.g. `GP 1M` -> { range: "1M" }. */
  parseArgs(args: string[]): Args
  /** Venue capabilities the function needs; hidden for venues without them. */
  needs: Capability[]
  query(input: FnInput<Args>, ctx: FnContext): Promise<Data>
  /** Short text that enters the agent's context when the user opens this. */
  summary(data: Data): string
  /** Agent-callable form. Omit for functions only the user should run. */
  tool?: { name: string; description: string }
}

export interface FnInput<Args> {
  instrumentId?: string
  args: Args
}

/** What a function may read. Filled in by the world package. */
export interface FnContext {
  now: Date
}

export class FnRegistry {
  private readonly byCode = new Map<string, Fn<any, any>>()

  register(fn: Fn<any, any>) {
    const code = fn.code.toUpperCase()
    if (!/^[A-Z]{2,5}$/.test(code)) throw new Error(`function code must be 2-5 letters: ${fn.code}`)
    if (this.byCode.has(code)) throw new Error(`duplicate function code: ${code}`)
    this.byCode.set(code, fn)
    return this
  }

  get(code: string) {
    return this.byCode.get(code.toUpperCase())
  }

  has(code: string) {
    return this.byCode.has(code.toUpperCase())
  }

  all() {
    return [...this.byCode.values()]
  }

  tools() {
    return this.all().filter((fn) => fn.tool)
  }
}
