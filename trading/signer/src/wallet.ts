import { mkdirSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { createSecureClient, OrderSide, type SecureClient } from "@polymarket/client"
import { builderApiKey } from "@polymarket/client/node"
import { privateKey } from "@polymarket/client/viem"
import { privateKeyToAccount } from "viem/accounts"
import { storedBuilderKey, storedKey } from "./keychain"

/**
 * Live trading from the key in the OS keychain, inside Aryabhata: no separate process. Every order
 * still needs the trader's Place on the order card, and this module keeps hard caps of its own (per
 * order and per day) that it enforces whatever the caller asks.
 */

export interface Caps {
  /** Most USD one order may cost. */
  order: number
  /** Most USD all orders together may cost in one day (UTC). */
  day: number
}

export const DEFAULT_CAPS: Caps = { order: 50, day: 200 }

export interface WalletOrder {
  /** Polymarket token id (the instrument id without the `polymarket:` prefix). */
  tokenId: string
  side: "buy" | "sell"
  shares: number
  limitPrice: number
  /** When the trader chose Place, in ms; orders approved more than two minutes ago are refused. */
  approvedAt: number
}

export interface OpenOrder {
  id: string
  tokenId: string
  side: "buy" | "sell"
  limitPrice: number
  shares: number
  filled: number
  createdAt: number
}

export type WalletStatus =
  | { state: "none" }
  | { state: "needs-builder"; signer: string; reason: string }
  | { state: "error"; signer: string; reason: string }
  | { state: "ready"; signer: string; wallet: string; walletType: string; caps: Caps; spentToday: number }

const FRESH_MS = 2 * 60 * 1000
let connected: { key: string; client: Promise<SecureClient> } | undefined

/** Whether a wallet is set up and connected to Polymarket. */
export async function walletStatus(): Promise<WalletStatus> {
  const key = await storedKey()
  if (!key) return { state: "none" }
  const signer = privateKeyToAccount(key).address
  const client = await connect(key).catch((error: Error) => error)
  if (client instanceof Error) {
    connected = undefined
    if (/deployment requires/i.test(client.message))
      return { state: "needs-builder", signer, reason: "This new wallet needs a Builder API key once, to deploy it on Polymarket." }
    return { state: "error", signer, reason: client.message }
  }
  const caps = await loadCaps()
  return { state: "ready", signer, wallet: client.account.wallet, walletType: String(client.account.walletType), caps, spentToday: await spentToday() }
}

/** Signs and posts a limit order, or throws why not. */
export async function placeOrder(order: WalletOrder) {
  const caps = await loadCaps()
  const refusal = check(order, caps, await spentToday())
  if (refusal) throw new Error(refusal)
  const client = await requireClient()
  const result = await client.placeLimitOrder({
    tokenId: order.tokenId,
    price: order.limitPrice,
    size: order.shares,
    side: order.side === "buy" ? OrderSide.BUY : OrderSide.SELL,
  })
  if (!result.ok) throw new Error(`Polymarket refused the order: ${result.message}`)
  const usd = order.shares * order.limitPrice
  await addSpent(usd)
  return { orderId: String(result.orderId), status: String(result.status), usd }
}

export async function cancelOrder(orderId: string) {
  const client = await requireClient()
  const result = await client.cancelOrder({ orderId })
  if (!result.canceled.map(String).includes(orderId))
    throw new Error(`Polymarket did not cancel it: ${Object.values(result.notCanceled).join("; ") || "no reason given"}`)
}

export async function openOrders(): Promise<OpenOrder[]> {
  const client = await requireClient()
  const orders = []
  for await (const page of client.listOpenOrders()) orders.push(...page.items)
  return orders.map((o) => ({
    id: o.id,
    tokenId: String(o.tokenId),
    side: o.side === "SELL" ? ("sell" as const) : ("buy" as const),
    limitPrice: Number(o.price),
    shares: Number(o.originalSize),
    filled: Number(o.sizeMatched),
    createdAt: Date.parse(o.createdAt),
  }))
}

/** Drops the connection, so the next call reads the keychain again (after import, create or forget). */
export function reconnect() {
  connected = undefined
}

async function requireClient() {
  const key = await storedKey()
  if (!key) throw new Error("No wallet yet: add one in Portfolio → Live.")
  return connect(key)
}

/** One Polymarket session per key. A new wallet is deployed here when a Builder API key is stored. */
function connect(key: `0x${string}`) {
  if (connected?.key === key) return connected.client
  const client = storedBuilderKey().then((builder) =>
    createSecureClient({ signer: privateKey(key), ...(builder ? { apiKey: builderApiKey(builder) } : {}) }),
  )
  connected = { key, client }
  return client
}

/** Why an order is refused, or undefined when it may go. */
function check(order: WalletOrder, caps: Caps, spent: number) {
  if (!/^\d+$/.test(order.tokenId)) return "not a Polymarket token id"
  if (!(order.shares > 0)) return "shares must be more than zero"
  if (!(order.limitPrice > 0 && order.limitPrice < 1)) return "the price must be between 0 and 1"
  const age = Date.now() - order.approvedAt
  if (!(age >= -5000 && age <= FRESH_MS)) return "the approval is older than two minutes; ask again"
  const usd = order.shares * order.limitPrice
  if (usd > caps.order) return `$${usd.toFixed(2)} is above your cap of $${caps.order} per order`
  if (spent + usd > caps.day) return `$${usd.toFixed(2)} would take today's orders to $${(spent + usd).toFixed(2)}, above your cap of $${caps.day} per day`
  return undefined
}

// Caps and what was spent today live beside the config, so a restart never resets the daily cap.
function configDir() {
  return path.join(process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"), "aryabhata")
}

async function loadCaps(): Promise<Caps> {
  const file = Bun.file(path.join(configDir(), "wallet.json"))
  const stored = ((await file.exists()) ? await file.json() : {}) as { caps?: Partial<Caps> }
  return { ...DEFAULT_CAPS, ...stored.caps }
}

async function spentToday() {
  const file = Bun.file(path.join(configDir(), "wallet-spent.json"))
  const spent = ((await file.exists()) ? await file.json() : { day: "", usd: 0 }) as { day: string; usd: number }
  return spent.day === today() ? spent.usd : 0
}

async function addSpent(usd: number) {
  const total = (await spentToday()) + usd
  mkdirSync(configDir(), { recursive: true })
  await Bun.write(path.join(configDir(), "wallet-spent.json"), JSON.stringify({ day: today(), usd: total }) + "\n")
}

function today() {
  return new Date().toISOString().slice(0, 10)
}
