import { expect, test } from "bun:test"
import { DummyVenue } from "@aryabhata/venue-sdk"
import { World } from "@aryabhata/world"
import { defaultRegistry, runCommand } from "../src"

test("every agent reads the desk's forecasts, how the latest was worked out, and the earlier ones", async () => {
  const world = new World({ path: ":memory:", venues: [new DummyVenue()] })
  await world.search("rain")
  const read = async () => (await runCommand(defaultRegistry(), world, { name: "view", input: "RAIN-TMRW-JAN26", by: "agent" })).text
  expect(await read()).toContain("The desk has made no forecast on it.")
  await world.views.addDeskForecast({ target: "dummy:RAIN.Y", probability: 0.3, rationale: "dry" })
  await world.views.addDeskForecast({ target: "dummy:RAIN.Y", probability: 0.4, rationale: "wetter", method: "rain.py, 20-day window" })
  const text = await read()
  expect(text).toContain("own view 40%")
  expect(text).toContain("rain.py, 20-day window")
  expect(text).toMatch(/Earlier: .*own view 30%/)
  const details = await runCommand(defaultRegistry(), world, { name: "market", input: "RAIN-TMRW-JAN26", by: "agent" })
  expect(details.text).toContain("rain.py, 20-day window")
})

test("a later chat reads a saved fact with its quote, link and date", async () => {
  const world = new World({ path: ":memory:", venues: [new DummyVenue()] })
  await world.search("rain")
  world.views.addEvidence({
    target: "dummy:RAIN.Y",
    direction: "for",
    strength: "medium",
    summary: "The office expects rain",
    quote: "Rain is likely on 1 January.",
    sourceUrl: "https://weather.example/forecast",
    sourceKind: "web",
    seenAt: new Date("2025-12-31T09:00:00Z"),
    addedBy: "researcher",
  })
  const text = (await runCommand(defaultRegistry(), world, { name: "view", input: "RAIN-TMRW-JAN26", sessionID: "ses_later", by: "agent" })).text
  expect(text).toContain('— quote: "Rain is likely on 1 January." (https://weather.example/forecast), seen Dec 31 09:00 UTC')
})
