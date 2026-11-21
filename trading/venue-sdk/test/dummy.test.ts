import { runVenueContract } from "../src/contract"
import { DummyVenue } from "../src/dummy"

runVenueContract(() => new DummyVenue(), {
  query: "rain",
  account: { venue: "dummy", ref: "acct-1" },
})
