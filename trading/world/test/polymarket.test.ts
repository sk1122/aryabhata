import { describe, expect, test } from "bun:test"
import path from "path"
import { recordedFetch } from "@aryabhata/venue-sdk"
import { PolymarketVenue } from "@aryabhata/venue-polymarket"
import { World } from "../src"

// The world store on the real Polymarket adapter, replaying the adapter's recorded responses.
const fixtures = path.join(import.meta.dir, "../../venue-polymarket/test/fixtures/polymarket.json")
const account = { venue: "polymarket", ref: "0xdfed93dc6db8ef9f5236729ea6c1bb70d77b30a2" }

describe("world on polymarket", () => {
  test("every searched instrument gets a unique ticker that resolves back to it", async () => {
    const world = new World({ path: ":memory:", venues: [new PolymarketVenue(recordedFetch(fixtures))] })
    const found = await world.search("fed rate", { limit: 10, activeOnly: true })
    expect(found.length).toBeGreaterThan(0)
    expect(new Set(found.map((i) => i.ticker)).size).toBe(found.length)
    for (const instrument of found) expect(world.resolve(instrument.ticker)).toBe(instrument.id)
    expect(found.every((i) => /^[A-Z0-9-]+\.[A-Z0-9]+$/.test(i.ticker))).toBe(true)
  })

  test("a wallet's positions import and each one gets a ticker", async () => {
    const world = new World({ path: ":memory:", venues: [new PolymarketVenue(recordedFetch(fixtures))] })
    world.addAccount(account)
    const positions = await world.positions(account)
    expect(positions.length).toBeGreaterThan(0)
    for (const position of positions) {
      const instrument = await world.instrument(position.instrumentId)
      expect(world.resolve(instrument.ticker)).toBe(position.instrumentId)
    }
    expect(world.accounts()).toEqual([account])
  })
})
