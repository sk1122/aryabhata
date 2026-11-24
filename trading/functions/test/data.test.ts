import { describe, expect, test } from "bun:test"
import { dataCsv, dataText, readData, type DataRequest } from "../src/data"

const now = new Date("2026-11-24T16:00:00Z")
const read = (request: DataRequest, body: unknown, status = 200) => {
  const asked: { url: string; init?: RequestInit }[] = []
  const fetch = async (url: string, init?: RequestInit) => {
    asked.push({ url, init })
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status })
  }
  return { asked, table: readData(request, { fetch, now }) }
}

const bars = (...days: string[]) => ({
  chart: {
    result: [
      {
        meta: { currency: "USD", exchangeTimezoneName: "UTC" },
        timestamp: days.map((d) => new Date(`${d}T00:00:00Z`).getTime() / 1000),
        indicators: { quote: [{ open: days.map(() => 1), high: days.map(() => 2), low: days.map(() => 1), close: days.map((_, i) => 80 + i), volume: days.map(() => 5) }] },
      },
    ],
  },
})

describe("free financial data", () => {
  test("a price as of a past moment leaves out the day still trading then", async () => {
    const { table } = read({ kind: "price", query: "CLF27.NYM", asOf: new Date("2026-11-20T15:00:00Z") }, bars("2026-11-18", "2026-11-19", "2026-11-20"))
    expect((await table).rows.map((r) => r[0])).toEqual(["2026-11-18", "2026-11-19"])
  })

  test("realised volatility comes from finished days, so nobody guesses it", async () => {
    const days = Array.from({ length: 13 }, (_, i) => `2026-11-${String(i + 12).padStart(2, "0")}`)
    const body = bars(...days)
    // Up 1%, down 1%, in turn, then today's unfinished crash.
    body.chart.result[0]!.indicators.quote[0]!.close = days.map((_, i) => (i === 12 ? 50 : i % 2 ? 100 * Math.exp(0.01) : 100))
    const note = (await read({ kind: "price", query: "A" }, body).table).notes.find((n) => n.startsWith("Realised"))
    // Ten returns of ±1%: sd 0.01 × √(10/9), × √252.
    expect(note).toContain("to 2026-11-23: 10 returns 16.7%")
  })

  test("a continuous future says it jumps at the roll", async () => {
    expect((await read({ kind: "price", query: "CL=F" }, bars("2026-11-18")).table).notes.join()).toContain("rolls")
  })

  test("an economic series as of a date asks for what had been published by then, and skips gaps", async () => {
    const { asked, table } = read({ kind: "macro", query: "pcepilfe", asOf: new Date("2026-09-01") }, "observation_date,PCEPILFE_20260901\n2026-06-01,130.338\n2026-07-01,.\n")
    expect((await table).rows).toEqual([["2026-06-01", 130.338]])
    expect(asked[0]!.url).toContain("vintage_date=2026-09-01")
  })

  test("implied volatility as of a date leaves out that date's own close", async () => {
    const { table } = read({ kind: "implied_vol", query: "ovx", asOf: new Date("2026-11-20") }, "DATE,OVX\n11/19/2026,50.67\n11/20/2026,54.12\n")
    expect((await table).rows).toEqual([["2026-11-19", 50.67]])
  })

  test("positioning takes the biggest contract that matches and names the others", async () => {
    const row = (name: string, code: string, oi: string) => ({ market_and_exchange_names: name, cftc_contract_market_code: code, report_date_as_yyyy_mm_dd: "2026-11-17T00:00:00.000", open_interest_all: oi, noncomm_positions_long_all: "30", noncomm_positions_short_all: "10" })
    const table = await read({ kind: "positioning", query: "gold" }, [row("MICRO GOLD", "2", "5"), row("GOLD - COMEX", "1", "400")]).table
    expect(table.title).toContain("GOLD - COMEX")
    expect(table.rows[0]!.slice(0, 5)).toEqual(["2026-11-17", 400, 30, 10, 20])
    expect(table.notes.join()).toContain("MICRO GOLD")
  })

  test("filings point at the newest event, which may reverse older ones", async () => {
    const fetch = async (url: string) =>
      Response.json(
        url.includes("efts")
          ? { hits: { hits: [{ _id: "1045810", _source: { entity: "NVIDIA CORP (NVDA)", tickers: "NVDA" } }] } }
          : { filings: { recent: { filingDate: ["2026-11-23", "2026-11-23", "2026-11-12"], acceptanceDateTime: ["2026-11-23T20:00:00Z", "2026-11-23T13:00:00Z", "2026-11-12T13:00:00Z"], reportDate: ["", "", ""], form: ["4", "8-K", "8-K"], items: ["", "5.02,9.01", "5.02"], accessionNumber: ["0-2-3", "0-2-2", "0-2-1"], primaryDocument: ["c.xml", "back.htm", "gone.htm"] } } },
      )
    const table = await readData({ kind: "filings", query: "NVDA" }, { fetch, now })
    expect(table.notes[0]).toContain("8-K filed 2026-11-23T13:00:00Z (5.02 directors or officers leave, join or return")
    expect(table.notes[0]).toContain("back.htm")
    expect(table.rows.at(-1)![1]).toBe("4")
  })

  test("a query can't leave its place in the request", async () => {
    const { asked, table } = read({ kind: "positioning", query: "GOLD' OR '1'='1" }, [])
    await expect(table).rejects.toThrow("returned nothing")
    expect(decodeURIComponent(asked[0]!.url)).not.toContain("'1'='1'")
    await expect(read({ kind: "macro", query: "X&id=Y" }, "").table).rejects.toThrow("FRED series id")
  })

  test("nothing, a missing id, a limit and a web page are errors, never an empty table", async () => {
    await expect(read({ kind: "macro", query: "X" }, "observation_date,X\n").table).rejects.toThrow("returned nothing")
    await expect(read({ kind: "macro", query: "X" }, "no", 404).table).rejects.toThrow("check the id")
    await expect(read({ kind: "price", query: "X" }, "no", 429).table).rejects.toThrow("limiting")
    await expect(read({ kind: "macro", query: "X" }, "<!DOCTYPE html>").table).rejects.toThrow("web page")
  })

  test("the text shows the latest rows, the source and the file; the CSV holds them all", async () => {
    const table = await read({ kind: "price", query: "A" }, bars(...Array.from({ length: 28 }, (_, i) => `2026-10-${String(i + 1).padStart(2, "0")}`))).table
    const text = dataText(table, "/data/a.csv", 5)
    expect(text).toContain("28 rows, the last 5 shown")
    expect(text).toContain("/data/a.csv")
    expect(text).toContain("Yahoo Finance")
    expect(dataCsv(table).trim().split("\n")).toHaveLength(29)
  })
})
