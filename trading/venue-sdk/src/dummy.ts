import type { Account, Book, Candle, Fill, Instrument, Interval, Position, Quote, Range, Resolution, VenueEvent } from "./types"
import { type Capabilities, NotFoundError, type SearchOptions, type Venue } from "./venue"

/**
 * An in-memory venue with fixed data. It exists to prove that a second venue
 * passes the contract and works everywhere without changes to anything else.
 */
export class DummyVenue implements Venue {
  readonly id = "dummy"
  readonly name = "Dummy venue"
  readonly capabilities: Capabilities = {
    search: true,
    events: true,
    book: true,
    history: true,
    positions: true,
    fills: true,
    resolution: true,
    stream: false,
    trade: false,
  }

  private readonly asOf = new Date("2026-01-01T00:00:00Z")

  private readonly instruments: Instrument[] = [
    {
      id: "dummy:RAIN.Y",
      venue: "dummy",
      type: "outcome",
      symbol: "RAIN.Y",
      name: "Will it rain tomorrow? — Yes",
      quoteCurrency: "USD",
      eventId: "dummy:RAIN",
      outcome: "Yes",
      terms: { endDate: "2026-01-02T00:00:00Z" },
      active: true,
    },
    {
      id: "dummy:RAIN.N",
      venue: "dummy",
      type: "outcome",
      symbol: "RAIN.N",
      name: "Will it rain tomorrow? — No",
      quoteCurrency: "USD",
      eventId: "dummy:RAIN",
      outcome: "No",
      terms: { endDate: "2026-01-02T00:00:00Z" },
      active: true,
    },
  ]

  async search(query: string, opts?: SearchOptions): Promise<Instrument[]> {
    const q = query.toLowerCase()
    return this.instruments
      .filter((i) => i.name.toLowerCase().includes(q) && (!opts?.activeOnly || i.active))
      .slice(0, opts?.limit ?? 20)
  }

  async instrument(id: string): Promise<Instrument> {
    const found = this.instruments.find((i) => i.id === id)
    if (!found) throw new NotFoundError(this.id, id)
    return found
  }

  async event(id: string): Promise<VenueEvent> {
    if (id !== "dummy:RAIN") throw new NotFoundError(this.id, id)
    return {
      id,
      venue: this.id,
      title: "Will it rain tomorrow?",
      resolutionRule: "Yes if the dummy weather station records any rain on 2026-01-01 UTC.",
      resolveBy: new Date("2026-01-02T00:00:00Z"),
      category: "weather",
      instrumentIds: this.instruments.map((i) => i.id),
    }
  }

  async quotes(ids: string[]): Promise<Quote[]> {
    return ids.map((instrumentId) => {
      const yes = instrumentId.endsWith(".Y")
      return { instrumentId, bid: yes ? 0.41 : 0.57, ask: yes ? 0.43 : 0.59, mid: yes ? 0.42 : 0.58, asOf: this.asOf, source: "dummy:quotes" }
    })
  }

  async book(instrumentId: string): Promise<Book> {
    await this.instrument(instrumentId)
    return {
      instrumentId,
      bids: [{ price: 0.41, size: 500 }, { price: 0.4, size: 1200 }],
      asks: [{ price: 0.43, size: 400 }, { price: 0.44, size: 900 }],
      asOf: this.asOf,
      source: "dummy:book",
    }
  }

  async history(instrumentId: string, range: Range, _interval: Interval): Promise<Candle[]> {
    await this.instrument(instrumentId)
    return [0, 1, 2].map((n) => {
      const p = 0.4 + n * 0.01
      return { time: new Date(range.from.getTime() + n * 3_600_000), open: p, high: p + 0.01, low: p - 0.01, close: p }
    })
  }

  async positions(account: Account): Promise<Position[]> {
    return [{ account, instrumentId: "dummy:RAIN.Y", size: 100, avgEntry: 0.35, mark: 0.42, valueUsd: 42, unrealizedPnlUsd: 7, asOf: this.asOf, source: "dummy:positions" }]
  }

  async fills(account: Account): Promise<Fill[]> {
    return [{ account, instrumentId: "dummy:RAIN.Y", side: "buy", size: 100, price: 0.35, feeUsd: 0, time: this.asOf, venueFillId: "f1", asOf: this.asOf, source: "dummy:fills" }]
  }

  async resolution(_instrumentId: string): Promise<Resolution | null> {
    return null
  }
}
