import type { Account, Interval, Range } from "./types"
import type { Capabilities, SearchOptions, Venue } from "./venue"

/**
 * Venue adapters in any language: a process that speaks newline-delimited
 * JSON-RPC 2.0 on stdin/stdout. `serveVenue` exposes an in-process adapter that
 * way; `RemoteVenue` is the client side and implements `Venue` again, so a
 * remote adapter passes the same contract suite and works everywhere.
 *
 * Methods: `describe` (returns id, name, capabilities) plus every `Venue` method
 * with its arguments as a positional array. Dates travel as ISO strings.
 */

const METHODS = ["search", "instrument", "event", "quotes", "book", "history", "positions", "fills", "resolution"] as const
type Method = (typeof METHODS)[number]

/** Fields that carry dates in the common types; revived from ISO strings on receipt. */
const DATE_FIELDS = new Set(["asOf", "time", "resolvedAt", "resolveBy", "from", "to"])
const revive = (key: string, value: unknown) =>
  DATE_FIELDS.has(key) && typeof value === "string" ? new Date(value) : value

export async function serveVenue(venue: Venue, input = Bun.stdin.stream(), output = Bun.stdout) {
  const writer = output.writer()
  const decoder = new TextDecoder()
  let buffered = ""
  for await (const chunk of input) {
    buffered += decoder.decode(chunk, { stream: true })
    const lines = buffered.split("\n")
    buffered = lines.pop() ?? ""
    for (const line of lines.filter((l) => l.trim())) {
      writer.write(JSON.stringify(await handle(venue, line)) + "\n")
      await writer.flush()
    }
  }
}

async function handle(venue: Venue, line: string) {
  const request = JSON.parse(line, revive) as { id: number; method: string; params?: unknown[] }
  if (request.method === "describe")
    return { jsonrpc: "2.0", id: request.id, result: { id: venue.id, name: venue.name, capabilities: venue.capabilities } }
  if (!METHODS.includes(request.method as Method))
    return { jsonrpc: "2.0", id: request.id, error: { code: -32601, message: `unknown method ${request.method}` } }
  const call = venue[request.method as Method] as (...args: unknown[]) => Promise<unknown>
  return call
    .apply(venue, request.params ?? [])
    .then((result) => ({ jsonrpc: "2.0", id: request.id, result: result ?? null }))
    .catch((error: Error) => ({ jsonrpc: "2.0", id: request.id, error: { code: -32000, message: error.message, data: error.name } }))
}

export class RemoteVenue implements Venue {
  private readonly child: Bun.Subprocess<"pipe", "pipe", "inherit">
  private readonly pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  private nextId = 1
  private info?: { id: string; name: string; capabilities: Capabilities }

  private constructor(command: string[]) {
    this.child = Bun.spawn(command, { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
    void this.read()
  }

  /** Starts the adapter process and reads its id, name and capabilities. */
  static async start(command: string[]) {
    const venue = new RemoteVenue(command)
    venue.info = (await venue.call("describe")) as RemoteVenue["info"]
    return venue
  }

  get id() {
    return this.described().id
  }
  get name() {
    return this.described().name
  }
  get capabilities() {
    return this.described().capabilities
  }

  search = (query: string, opts?: SearchOptions) => this.call("search", query, opts) as ReturnType<Venue["search"]>
  instrument = (id: string) => this.call("instrument", id) as ReturnType<Venue["instrument"]>
  event = (id: string) => this.call("event", id) as ReturnType<Venue["event"]>
  quotes = (ids: string[]) => this.call("quotes", ids) as ReturnType<Venue["quotes"]>
  book = (id: string, depth?: number) => this.call("book", id, depth) as ReturnType<Venue["book"]>
  history = (id: string, range: Range, interval: Interval) =>
    this.call("history", id, range, interval) as ReturnType<Venue["history"]>
  positions = (account: Account) => this.call("positions", account) as ReturnType<Venue["positions"]>
  fills = (account: Account, since?: Date) => this.call("fills", account, since) as ReturnType<Venue["fills"]>
  resolution = (id: string) => this.call("resolution", id) as ReturnType<Venue["resolution"]>

  stop() {
    this.child.kill()
  }

  private described() {
    if (!this.info) throw new Error("RemoteVenue used before start() finished")
    return this.info
  }

  private call(method: string, ...params: unknown[]) {
    const id = this.nextId++
    const result = new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }))
    this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n")
    this.child.stdin.flush()
    return result
  }

  private async read() {
    const decoder = new TextDecoder()
    let buffered = ""
    for await (const chunk of this.child.stdout) {
      buffered += decoder.decode(chunk, { stream: true })
      const lines = buffered.split("\n")
      buffered = lines.pop() ?? ""
      lines.filter((l) => l.trim()).forEach((line) => this.settle(line))
    }
    this.pending.forEach((p) => p.reject(new Error("venue process exited")))
    this.pending.clear()
  }

  private settle(line: string) {
    const message = JSON.parse(line, revive) as {
      id: number
      result?: unknown
      error?: { message: string; data?: string }
    }
    const waiter = this.pending.get(message.id)
    if (!waiter) return
    this.pending.delete(message.id)
    if (!message.error) return waiter.resolve(message.result)
    const error = new Error(message.error.message)
    error.name = message.error.data ?? "Error"
    waiter.reject(error)
  }
}
