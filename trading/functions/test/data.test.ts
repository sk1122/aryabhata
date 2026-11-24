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

  test("a Kalshi series is found with a year in the words, and its dearest markets are never cut off", async () => {
    const series = await read({ kind: "kalshi", query: "TIME Person of the Year 2026" }, { series: [{ ticker: "KXTIME", title: "TIME’s Person of the Year", category: "Culture" }] }).table
    expect(series.rows[0]![0]).toBe("KXTIME")
    const markets = Array.from({ length: 70 }, (_, i) => ({ ticker: `KXTIME-26-${i}`, title: "Q", yes_bid_dollars: String((70 - i) / 100) }))
    const table = await read({ kind: "kalshi", query: "KXTIME" }, { markets }).table
    expect(dataText(table)).toContain("KXTIME-26-0 |")
    expect(dataText(table)).not.toContain("KXTIME-26-69 |")
  })

  test("the calendar gives decisions and releases in order, in UTC, and says what it could not read or is not set", async () => {
    const meetings = (year: number, ...rows: [string, string][]) => `${year} FOMC Meetings ${rows.map(([m, d]) => `<div class="fomc-meeting__month x"><strong>${m}</strong></div><div class="fomc-meeting__date y">${d}</div>`).join("")}`
    const fetch = async (url: string) => {
      if (url.includes("federalreserve")) return new Response(`<!DOCTYPE html>${meetings(2026, ["December", "8-9*"], ["August", "22 (notation vote)"])}${meetings(2027, ["Jan/Feb", "31-1"])}`)
      if (url.includes("bea.gov")) return new Response("down", { status: 500 })
      return new Response(url.includes("y=2026") ? "<!DOCTYPE html><span>Thursday December 10, 2026</span> </td><td> 7:30 am </td>" : "<!DOCTYPE html>")
    }
    const table = await readData({ kind: "calendar", query: "fed cpi pce", days: 90 }, { fetch, now })
    expect(table.rows.map((r) => [r[0], r[2]])).toEqual([
      ["2026-12-09T19:00Z", "Fed rate decision, with projections (dots)"],
      ["2026-12-10T13:30Z", "Consumer price index (CPI)"],
      ["2027-02-01T19:00Z", "Fed rate decision"],
    ])
    expect(table.notes.join()).toContain("CPI): none listed after 2026-12-10")
    expect(table.notes.join()).toContain("apps.bea.gov answered 500")
    await expect(readData({ kind: "calendar", query: "super bowl" }, { fetch, now })).rejects.toThrow("any of fed")
  })

  describe("company accounts by plain name", () => {
    const fact = (start: string | undefined, end: string, val: number, filed: string) => ({ start, end, val, form: "10-Q", filed })
    const read = (item: string, gaap: Record<string, unknown>, asOf?: Date) =>
      readData(
        { kind: "accounts", query: "ORCL", item, asOf },
        {
          now,
          fetch: async (url) =>
            Response.json(
              url.includes("efts")
                ? { hits: { hits: [{ _id: "1341439", _source: { entity: "ORACLE CORP (ORCL)", tickers: "ORCL" } }] } }
                : url.includes("companyfacts")
                  ? { facts: { "us-gaap": gaap } }
                  : { filings: { recent: { filingDate: [], acceptanceDateTime: [], reportDate: [], form: [], items: [], accessionNumber: [], primaryDocument: [] } } },
            ),
        },
      )
    const tag = (...facts: unknown[]) => ({ label: "x", units: { USD: facts } })

    test("finds the tag this company uses, not one it left behind or gives only once a year", async () => {
      const table = await read("revenue", {
        Revenues: tag(fact("2025-06-01", "2026-05-31", 67, "2026-06-22")),
        RevenueFromContractWithCustomerExcludingAssessedTax: tag(fact("2026-06-01", "2026-08-31", 18, "2026-09-11")),
      })
      expect(table.title).toContain("reported as RevenueFromContractWithCustomerExcludingAssessedTax")
      expect(table.notes.join()).toContain("also reports Revenues")
      expect((await read("debt", { LongTermNotesAndLoans: tag(fact(undefined, "2026-08-31", 117, "2026-09-11")) })).rows).toEqual([[null, "2026-08-31", 117, null, "10-Q", "2026-09-11"]])
    })

    test("works out a quarter from the year to date, and keeps the last restatement", async () => {
      const table = await read("capex", {
        PaymentsToAcquireProductiveAssets: tag(fact("2026-01-01", "2026-03-31", 40, "2026-04-30"), fact("2026-01-01", "2026-06-30", 90, "2026-07-30"), fact("2026-01-01", "2026-06-30", 98, "2026-10-30"), fact("2026-01-01", "2026-09-30", 175, "2026-10-30")),
      })
      expect(table.rows.map((r) => [r[1], r[2], r[3]])).toEqual([
        ["2026-03-31", 40, 40],
        ["2026-06-30", 98, 58],
        ["2026-09-30", 175, 77],
      ])
    })

    test("as of a past date sees only what had been filed", async () => {
      const gaap = { Assets: tag(fact(undefined, "2026-06-30", 1, "2026-07-30"), fact(undefined, "2026-06-30", 2, "2026-10-30")) }
      expect((await read("assets", gaap, new Date("2026-09-01"))).rows[0]![2]).toBe(1)
    })

    test("says what it does report when the name finds nothing", async () => {
      await expect(read("leases", { OperatingLeaseLiabilityNoncurrent: tag(fact(undefined, "2026-08-31", 1, "2026-09-11")), LeaseCost: tag(fact(undefined, "2026-08-31", 1, "2026-09-11")) })).rejects.toThrow("OperatingLeaseLiabilityNoncurrent, LeaseCost")
    })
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
