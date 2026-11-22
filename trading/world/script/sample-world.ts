// Builds a small world.db with the real harness store, used by the Python analysis tests.
import { DummyVenue } from "@aryabhata/venue-sdk"
import { World } from "@aryabhata/world"

const world = new World({ path: process.argv[2]!, venues: [new DummyVenue()] })
await world.search("rain")
world.alias("wet", "RAIN-TMRW-JAN26.Y")
await world.views.forecast({ target: "dummy:RAIN.Y", probability: 0.62, note: "front" })
world.views.createThesis({ title: "Wet January", statement: "wetter than priced", markets: ["dummy:RAIN.Y"] })
world.addAccount({ venue: "dummy", ref: "acct-1" })
await world.positions({ venue: "dummy", ref: "acct-1" })
world.close()
