/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { SearchData } from "@aryabhata/functions"
import type { Plugin } from "@opencode/plugin/tui"
import { parseThemeDocument, resolveThemeDocument } from "@opencode/theme/tui"
import { testRender } from "@opentui/solid"
import document from "../../../packages/tui/src/theme/assets/v2/aryabhata.json" with { type: "json" }
import { FindMarkets } from "../src/search"

const theme = resolveThemeDocument(parseThemeDocument(document), "dark")
const context = { theme, keymap: { layer: () => {} } } as unknown as Plugin.Context
const event = (id: string, extra: object) => ({ id, title: `Event ${id}`, shape: "options", exclusive: false, ticker: id, rows: [{ ticker: id, label: id, mid: 0.5, active: true, trading: true }], ...extra })

test("search shows events from a server that sends no tags", async () => {
  const found = { query: "x", asOf: "2026-11-25T00:00:00Z", groups: [event("OLD", {}), event("NEW", { tags: ["Iran"] })] } as unknown as SearchData
  const app = await testRender(
    () => <FindMarkets context={context} initial="x" width={80} chat={new Set()} study={new Set()} search={() => Promise.resolve(found)} add={() => {}} open={() => {}} close={() => {}} />,
    { width: 90, height: 30 },
  )
  const frame = await app.waitForFrame((f) => f.includes("Event NEW"))
  expect(frame).toContain("Event OLD")
  expect(frame).toContain("#iran")
  app.renderer.destroy()
})
