#!/usr/bin/env bun
import { chmodSync, existsSync, mkdirSync, unlinkSync } from "node:fs"
import path from "node:path"
import { createSecureClient, OrderSide } from "@polymarket/client"
import { privateKey } from "@polymarket/client/viem"
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts"
import { type Caps, configPath, DEFAULT_CAPS, type Reply, type Request, type SignerOrder, socketPath } from "./index"

/**
 * The signer process. The trader starts it in their own terminal and types the key into it; the key
 * stays in this process's memory and is never written, logged or sent. `--test` makes a throwaway key
 * and signs locally without contacting Polymarket, for checking the harness with no funds.
 */

const FRESH_MS = 2 * 60 * 1000

interface Config {
  caps: Caps
  /** The Polymarket wallet that holds the funds (polymarket.com/settings). Public. Optional. */
  wallet?: string
}

const test = process.argv.includes("--test")
const config = await loadConfig()
const key = test ? generatePrivateKey() : await readKey()
const account = privateKeyToAccount(key)
const client = test ? undefined : await createSecureClient({ signer: privateKey(key), wallet: config.wallet })
const wallet = client?.account.wallet ?? account.address
const spent = await loadSpent()

listen()
console.log(`Signer ready${test ? " with a test key (signs locally, sends nothing to Polymarket)" : ""}.`)
console.log(`Wallet ${wallet}, signing key ${account.address}.`)
console.log(`Caps: $${config.caps.order} per order, $${config.caps.day} per day. Edit ${configPath()} to change them.`)
console.log("Keep this window open while you trade. Ctrl+C stops the signer and forgets the key.")

function listen() {
  const file = socketPath()
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  if (existsSync(file)) unlinkSync(file)
  Bun.listen<{ buffer: string }>({
    unix: file,
    socket: {
      open(socket) {
        socket.data = { buffer: "" }
      },
      async data(socket, chunk) {
        socket.data.buffer += chunk.toString()
        const end = socket.data.buffer.indexOf("\n")
        if (end < 0) return
        const line = socket.data.buffer.slice(0, end)
        socket.data.buffer = socket.data.buffer.slice(end + 1)
        const reply = await answer(line).catch((error: unknown): Reply => ({ type: "refused", reason: error instanceof Error ? error.message : String(error) }))
        socket.write(JSON.stringify(reply) + "\n")
      },
    },
  })
  chmodSync(file, 0o600)
  process.on("SIGINT", () => {
    if (existsSync(file)) unlinkSync(file)
    process.exit(0)
  })
}

async function answer(line: string): Promise<Reply> {
  const request = JSON.parse(line) as Request
  if (request.type === "status")
    return { type: "status", ready: true, address: wallet, signer: account.address, test, caps: config.caps, spentToday: spentToday() }
  if (request.type === "orders") {
    if (!client) return { type: "orders", orders: [] }
    const orders = []
    for await (const page of client.listOpenOrders()) orders.push(...page.items)
    return {
      type: "orders",
      orders: orders.map((o) => ({
        id: o.id,
        tokenId: String(o.tokenId),
        side: o.side === "SELL" ? ("sell" as const) : ("buy" as const),
        limitPrice: Number(o.price),
        shares: Number(o.originalSize),
        filled: Number(o.sizeMatched),
        createdAt: Date.parse(o.createdAt),
      })),
    }
  }
  if (request.type === "cancel") {
    if (!client) return { type: "refused", reason: "a test key places nothing, so there is nothing to cancel" }
    const result = await client.cancelOrder({ orderId: request.orderId })
    if (!result.canceled.map(String).includes(request.orderId))
      return { type: "refused", reason: `Polymarket did not cancel it: ${Object.values(result.notCanceled).join("; ") || "no reason given"}` }
    console.log(`Cancelled ${request.orderId}.`)
    return { type: "cancelled", orderId: request.orderId }
  }
  if (request.type === "place") return place(request.order)
  return { type: "refused", reason: "unknown request" }
}

async function place(order: SignerOrder): Promise<Reply> {
  const refusal = check(order)
  if (refusal) {
    console.log(`Refused ${describe(order)}: ${refusal}`)
    return { type: "refused", reason: refusal }
  }
  const usd = order.shares * order.limitPrice
  if (!client) {
    // Proves the key signs this order; nothing reaches Polymarket.
    const signature = await account.signMessage({ message: JSON.stringify(order) })
    console.log(`Signed ${describe(order)} with the test key; sent nowhere.`)
    return { type: "placed", orderId: `test-${signature.slice(2, 14)}`, status: "signed, not sent (test key)", usd, test: true }
  }
  const result = await client.placeLimitOrder({
    tokenId: order.tokenId,
    price: order.limitPrice,
    size: order.shares,
    side: order.side === "buy" ? OrderSide.BUY : OrderSide.SELL,
  })
  if (!result.ok) {
    console.log(`Polymarket refused ${describe(order)}: ${result.message}`)
    return { type: "refused", reason: `Polymarket refused the order: ${result.message}` }
  }
  await addSpent(usd)
  console.log(`Placed ${describe(order)}: ${result.orderId} (${result.status}).`)
  return { type: "placed", orderId: String(result.orderId), status: String(result.status), usd, test: false }
}

/** Why the signer refuses an order, or undefined when it may go. */
function check(order: SignerOrder) {
  if (!/^\d+$/.test(order.tokenId)) return "not a Polymarket token id"
  if (!(order.shares > 0)) return "shares must be more than zero"
  if (!(order.limitPrice > 0 && order.limitPrice < 1)) return "the price must be between 0 and 1"
  const age = Date.now() - order.approvedAt
  if (!(age >= -5000 && age <= FRESH_MS)) return "the approval is older than two minutes; ask again"
  const usd = order.shares * order.limitPrice
  if (usd > config.caps.order) return `$${usd.toFixed(2)} is above the signer's cap of $${config.caps.order} per order`
  if (spentToday() + usd > config.caps.day)
    return `$${usd.toFixed(2)} would take today's orders to $${(spentToday() + usd).toFixed(2)}, above the signer's cap of $${config.caps.day} per day`
  return undefined
}

function describe(order: SignerOrder) {
  return `${order.side} ${order.shares} @ ${(order.limitPrice * 100).toFixed(1)}¢ on token …${order.tokenId.slice(-6)}`
}

async function loadConfig(): Promise<Config> {
  const file = Bun.file(configPath())
  const stored = ((await file.exists()) ? await file.json() : {}) as Partial<Config>
  const config: Config = { ...stored, caps: { ...DEFAULT_CAPS, ...stored.caps } }
  if (test || (await file.exists())) return config
  console.log(`First run. These settings are public and are saved in ${configPath()}.`)
  const wallet = (prompt("Your Polymarket address from polymarket.com/settings (0x…), or Enter to let the signer find it:") ?? "").trim()
  if (wallet && !/^0x[0-9a-fA-F]{40}$/.test(wallet)) fail("That is not an address (0x and 40 hex characters).")
  const saved: Config = { ...config, wallet: wallet || undefined }
  mkdirSync(path.dirname(configPath()), { recursive: true })
  await Bun.write(configPath(), JSON.stringify(saved, null, 2) + "\n")
  return saved
}

/** Reads the key from this terminal without echo. */
async function readKey() {
  process.stdout.write("Private key (not shown, kept in memory only): ")
  process.stdin.setRawMode(true)
  const chars: string[] = []
  for await (const chunk of process.stdin) {
    const text = [...chunk.toString()]
    if (text.includes("\u0003")) process.exit(130)
    const end = text.findIndex((c) => c === "\r" || c === "\n")
    ;(end >= 0 ? text.slice(0, end) : text).forEach((c) => (c === "\u007f" ? chars.pop() : chars.push(c)))
    if (end >= 0) break
  }
  process.stdin.setRawMode(false)
  process.stdin.pause()
  process.stdout.write("\n")
  const typed = chars.join("").trim()
  const hex = typed.startsWith("0x") ? typed : `0x${typed}`
  if (!/^0x[0-9a-fA-F]{64}$/.test(hex)) fail("That is not a private key (64 hex characters).")
  return hex as `0x${string}`
}

// What was spent today survives a restart, so restarting does not reset the daily cap.
function spentFile() {
  return path.join(path.dirname(configPath()), "signer-spent.json")
}

async function loadSpent() {
  const file = Bun.file(spentFile())
  return ((await file.exists()) ? await file.json() : { day: "", usd: 0 }) as { day: string; usd: number }
}

function spentToday() {
  return spent.day === today() ? spent.usd : 0
}

async function addSpent(usd: number) {
  spent.usd = spentToday() + usd
  spent.day = today()
  mkdirSync(path.dirname(spentFile()), { recursive: true })
  await Bun.write(spentFile(), JSON.stringify(spent) + "\n")
}

function today() {
  return new Date().toISOString().slice(0, 10)
}

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}
