// Runs the dummy venue as a separate process speaking JSON-RPC on stdio.
import { DummyVenue } from "../../src/dummy"
import { serveVenue } from "../../src/rpc"

await serveVenue(new DummyVenue())
