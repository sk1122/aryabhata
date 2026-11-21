import { describe, expect, test } from "bun:test"
import { type Fn, FnRegistry, parseLine } from "../src"

const fn = (code: string): Fn => ({
  code,
  title: code,
  help: code,
  instrument: "optional",
  parseArgs: (args) => ({ args }),
  needs: [],
  query: async () => null,
  summary: () => "",
})

const registry = new FnRegistry().register(fn("GP")).register(fn("PORT")).register(fn("DES"))
const tickers = new Set(["FED-CUT-MAR26", "BTC-120K-MAR26.N"])
const isTicker = (t: string) => tickers.has(t.toUpperCase())

describe("parseLine", () => {
  test("ticker then code", () => {
    expect(parseLine("FED-CUT-MAR26 GP 1M", registry, isTicker)).toEqual({ kind: "command", code: "GP", ticker: "FED-CUT-MAR26", args: ["1M"] })
  })

  test("code alone applies to focus", () => {
    expect(parseLine("PORT", registry, isTicker)).toEqual({ kind: "command", code: "PORT", args: [] })
  })

  test("slash form", () => {
    expect(parseLine("/gp btc-120k-mar26.n 1W", registry, isTicker)).toEqual({ kind: "command", code: "GP", ticker: "btc-120k-mar26.n", args: ["1W"] })
  })

  test("search", () => {
    expect(parseLine("?fed march", registry, isTicker)).toEqual({ kind: "search", query: "fed march" })
  })

  test("lower-case words stay chat", () => {
    expect(parseLine("port is down today, why?", registry, isTicker).kind).toBe("chat")
  })

  test("unknown ticker stays chat", () => {
    expect(parseLine("NOPE GP", registry, isTicker).kind).toBe("chat")
  })

  test("registry rejects bad and duplicate codes", () => {
    expect(() => new FnRegistry().register(fn("g"))).toThrow()
    expect(() => new FnRegistry().register(fn("GP")).register(fn("GP"))).toThrow()
  })
})
