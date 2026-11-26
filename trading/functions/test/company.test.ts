import { expect, test } from "bun:test"
import { readCompany } from "../src/company"

const filed = { filingDate: ["2026-11-20", "2026-11-05", "2026-11-04"], reportDate: ["", "2026-09-30", ""], form: ["8-K", "10-Q", "4"], items: ["2.02,9.01", "", ""], accessionNumber: ["0001-26-1", "0001-26-2", "0001-26-3"], primaryDocument: ["a.htm", "b.htm", "c.xml"] }
const feed = `<rss><channel>
<item><title>Test &amp; Co beats&#x9b;31m</title><link>https://finance.yahoo.com/1</link><pubDate>Wed, 25 Nov 2026 10:00:00 +0000</pubDate></item>
<item><title>Another company entirely</title><link>https://finance.yahoo.com/2</link><pubDate>Wed, 25 Nov 2026 11:00:00 +0000</pubDate></item>
<item><title>Test sells a unit</title><link>javascript:alert(1)</link><pubDate>Wed, 25 Nov 2026 12:00:00 +0000</pubDate></item>
</channel></rss>`

/** The SEC and the news answer; every market feed is down. */
const fetch = async (url: string) => {
  if (url.includes("efts.sec.gov")) return Response.json({ hits: { hits: [{ _id: "1", _source: { entity: "TEST CORP", tickers: "TST" } }] } })
  if (url.includes("submissions")) return Response.json({ name: "TEST CORP", tickers: ["TST"], exchanges: ["NYSE"], sicDescription: "Services-Testing", fiscalYearEnd: "0531", filings: { recent: filed } })
  if (url.includes("companyfacts"))
    return Response.json({ facts: { "us-gaap": { Revenues: { units: { USD: [{ start: "2026-01-01", end: "2026-03-31", val: 5, filed: "2026-05-01", form: "10-Q" }] } } } } })
  if (url.includes("feeds.finance")) return new Response(feed)
  return new Response("down", { status: 500 })
}

test("a source being down leaves the rest of the page, and says which; stale figures are pointed out", async () => {
  const company = await readCompany("tst", { fetch, now: new Date("2026-11-26T00:00:00Z") })
  expect(company).toMatchObject({ ticker: "TST", shortName: "Test", industry: "Testing", fiscalYearEnd: "31 May" })
  expect(company.price).toBeUndefined()
  expect(company.notes.join(" ")).toContain("Could not read the share price")
  expect(company.notes.join(" ")).toContain("figures stop at 2026-03-31, though the company has filed for the period to 2026-09-30")
  // Insider forms are left out, and an event report says what it is about.
  expect(company.filings.map((f) => [f.form, f.what])).toEqual([
    ["8-K", "Results"],
    ["10-Q", "Quarterly report"],
  ])
  expect(company.dates).toEqual([{ on: "2026-11-30", what: "Quarter ends" }])
  // Only headlines naming the company, only web links, and no control characters.
  expect(company.news).toEqual([expect.objectContaining({ title: "Test & Co beats 31m", url: "https://finance.yahoo.com/1" })])
})
