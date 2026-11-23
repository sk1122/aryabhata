import os from "node:os"
import path from "node:path"

/**
 * Signer: a separate Bun process and the only code that holds a trading key. The harness talks to it
 * over a Unix socket in JSON lines. It sends only orders the trader approved, and never sends or
 * receives a key. The signer keeps its own hard caps and refuses anything above them.
 *
 * The signer also posts and cancels: both need Polymarket API credentials, which are secrets too, so
 * they stay in the signer with the key.
 */

export type Request =
  | { type: "status" }
  | { type: "place"; order: SignerOrder }
  | { type: "cancel"; orderId: string }
  | { type: "orders" }

export interface SignerOrder {
  /** Polymarket token id (the instrument id without the `polymarket:` prefix). */
  tokenId: string
  side: "buy" | "sell"
  shares: number
  limitPrice: number
  /** When the trader chose Place, in ms; the signer refuses approvals older than two minutes. */
  approvedAt: number
}

export type Reply =
  | { type: "status"; ready: boolean; address: string; signer: string; test: boolean; caps: Caps; spentToday: number }
  | { type: "placed"; orderId: string; status: string; usd: number; test: boolean }
  | { type: "cancelled"; orderId: string }
  | { type: "orders"; orders: OpenOrder[] }
  | { type: "refused"; reason: string }

/** A live order resting on Polymarket. */
export interface OpenOrder {
  id: string
  tokenId: string
  side: "buy" | "sell"
  limitPrice: number
  shares: number
  filled: number
  createdAt: number
}

export interface Caps {
  /** Most USD one order may cost. */
  order: number
  /** Most USD all orders together may cost in one day (UTC). */
  day: number
}

export const DEFAULT_CAPS: Caps = { order: 50, day: 200 }

/** Where the signer listens: `$XDG_RUNTIME_DIR`, else the data directory. */
export function socketPath() {
  const dir = process.env.XDG_RUNTIME_DIR ?? path.join(process.env.XDG_DATA_HOME ?? path.join(os.homedir(), ".local", "share"), "aryabhata")
  return path.join(dir, "aryabhata-signer.sock")
}

/** The signer's own settings file: caps and the public account details. No secrets. */
export function configPath() {
  return path.join(process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"), "aryabhata", "signer.json")
}

/** Sends one request to the signer and waits for its reply. Rejects when the signer is not running. */
export async function ask(request: Request, timeoutMs = 30_000): Promise<Reply> {
  const reply = Promise.withResolvers<Reply>()
  const buffer: string[] = []
  const timer = setTimeout(() => reply.reject(new Error("the signer did not answer")), timeoutMs)
  const socket = await Bun.connect({
    unix: socketPath(),
    socket: {
      data(_, chunk) {
        buffer.push(chunk.toString())
        const text = buffer.join("")
        const end = text.indexOf("\n")
        if (end >= 0) reply.resolve(JSON.parse(text.slice(0, end)) as Reply)
      },
      close() {
        reply.reject(new Error("the signer closed the connection"))
      },
      error(_, error) {
        reply.reject(error)
      },
    },
  }).catch(() => {
    clearTimeout(timer)
    throw new Error("the signer is not running; start it with `aryabhata signer`")
  })
  socket.write(JSON.stringify(request) + "\n")
  return reply.promise.finally(() => {
    clearTimeout(timer)
    socket.end()
  })
}
