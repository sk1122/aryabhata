import { afterAll } from "bun:test"
import path from "path"
import { runVenueContract } from "../src/contract"
import { RemoteVenue } from "../src/rpc"

// The dummy venue run as a separate process must pass the same contract as in-process.
const remote = await RemoteVenue.start([process.execPath, path.join(import.meta.dir, "fixtures/dummy-server.ts")])
afterAll(() => remote.stop())

runVenueContract(() => remote, { query: "rain", account: { venue: "dummy", ref: "acct-1" } })
