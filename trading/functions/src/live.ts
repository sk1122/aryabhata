import type { Account } from "@aryabhata/venue-sdk"
import type { OrderPreview, World } from "@aryabhata/world"
import { FnError } from "./fn"

/**
 * The trader's real Polymarket account, read-only from its public address: positions from the Data
 * API, cash as the address's pUSD on Polygon. Orders go through the signer; nothing here holds a key.
 */

const LABEL = "live"

export function liveAccount(world: World): Account | undefined {
  return world.accounts().find((a) => a.venue === "polymarket" && a.label === LABEL)
}

/** Makes this address the live account and reads its positions once. */
export async function liveSetup(world: World, address: string) {
  const ref = address.trim().toLowerCase()
  if (!/^0x[0-9a-fA-F]{40}$/.test(ref)) throw new FnError("That is not a Polymarket address (0x and 40 hex characters).")
  // One live account: an earlier one stays as a watched wallet.
  world
    .accounts()
    .filter((a) => a.label === LABEL && a.ref.toLowerCase() !== ref.toLowerCase())
    .forEach((a) => world.addAccount({ venue: a.venue, ref: a.ref }))
  world.addAccount({ venue: "polymarket", ref, label: LABEL })
  const book = await liveBook(world)
  return { address: ref, positions: book?.positions.length ?? 0, cash: book?.cash }
}

/** Value, cash and open P&L of the live account now, or undefined when none is set up. */
export async function liveBook(world: World) {
  const account = liveAccount(world)
  if (!account) return undefined
  const [positions, cash] = await Promise.all([world.positions(account), world.cash(account).catch(() => undefined)])
  const held = positions.filter((p) => p.size > 1e-9)
  return {
    account,
    positions: held,
    cash,
    value: (cash ?? 0) + held.reduce((sum, p) => sum + (p.valueUsd ?? 0), 0),
    open: held.reduce((sum, p) => sum + (p.unrealizedPnlUsd ?? 0), 0),
  }
}

/** Portfolio's Live view. Open orders and the signer's state are added by the plugin, which talks to the signer. */
export async function livePage(world: World) {
  const book = await liveBook(world)
  const limits = world.paper.limits()
  if (!book) return { page: "live" as const, address: undefined, limits }
  // Positions in markets the desk has never read still need their question and outcome.
  await Promise.all(book.positions.map((p) => world.instrument(p.instrumentId).catch(() => undefined)))
  return {
    page: "live" as const,
    address: book.account.ref,
    cash: book.cash,
    value: book.value,
    open: book.open,
    limits,
    rows: book.positions.map((p) => {
      const listed = world.storedTicker(p.instrumentId)
      return {
        instrumentId: p.instrumentId,
        ticker: listed?.ticker,
        question: listed ? String(listed.terms.question ?? listed.name) : p.instrumentId,
        side: listed?.outcome ?? undefined,
        shares: p.size,
        avgCost: p.avgEntry,
        now: p.mark,
        value: p.valueUsd,
        pnl: p.unrealizedPnlUsd,
        resolved: p.status === "resolved",
      }
    }),
  }
}

/**
 * What a live order does to the live account: the event's share of value before and after, against the
 * same event limit as paper, and whether the cash covers it. The signer's caps come on top.
 */
export async function liveImpact(world: World, order: OrderPreview, pay: number) {
  const book = await liveBook(world)
  if (!book) throw new FnError("Set up the live account first: Portfolio → Trade live.")
  const eventOf = (id: string) => world.storedTicker(id)?.eventId
  const event = eventOf(order.instrumentId)
  const before = book.positions.filter((p) => event && eventOf(p.instrumentId) === event).reduce((sum, p) => sum + (p.valueUsd ?? 0), 0)
  const share = (usd: number) => (book.value > 0 ? usd / book.value : 1)
  return {
    cash: book.cash,
    event: { before: share(before), after: share(before + (order.side === "buy" ? pay : 0)), limit: world.paper.limits().event },
  }
}
