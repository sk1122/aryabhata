/**
 * Recorded HTTP responses for offline adapter tests.
 *
 * Adapters take a `fetch` function. Tests pass `recordedFetch(file)`, which
 * answers every request from a JSON file of recorded responses and fails on any
 * request that was not recorded, so the suite never touches the network.
 * Run the same tests with `RECORD=1` to call the real API once and (re)write the
 * file. Requests are keyed by method, URL and body.
 */

type Recording = Record<string, { status: number; body: string }>

export type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

export function recordedFetch(file: string): Fetch {
  if (process.env.RECORD === "1") return recordingFetch(file)
  let load: Promise<Recording> | undefined
  return async (input, init) => {
    const key = await requestKey(input, init)
    load ??= Bun.file(file)
      .json()
      .catch(() => ({}))
    const hit = (await load)[key]
    if (!hit) throw new Error(`no recorded response for ${key} in ${file}; rerun with RECORD=1`)
    return new Response(hit.body, { status: hit.status, headers: { "content-type": "application/json" } })
  }
}

function recordingFetch(file: string): Fetch {
  // Merge into what is already recorded, so recording one test keeps the others' responses.
  let recorded: Recording | undefined
  return async (input, init) => {
    recorded ??= await Bun.file(file)
      .json()
      .catch(() => ({}))
    const key = await requestKey(input, init)
    const response = await fetch(toRequest(input, init))
    const body = await response.text()
    recorded![key] = { status: response.status, body }
    await Bun.write(file, JSON.stringify(sortKeys(recorded!), null, 2) + "\n")
    return new Response(body, { status: response.status, headers: response.headers })
  }
}

async function requestKey(input: string | URL | Request, init?: RequestInit) {
  const request = toRequest(input, init)
  const body = request.method === "GET" ? "" : ` ${await request.text()}`
  return `${request.method} ${request.url}${body}`
}

function sortKeys(recording: Recording) {
  return Object.fromEntries(Object.entries(recording).sort(([a], [b]) => a.localeCompare(b)))
}

// Narrows the union so each Request constructor overload type-checks.
function toRequest(input: string | URL | Request, init?: RequestInit) {
  if (typeof input === "string") return new Request(input, init)
  if (input instanceof URL) return new Request(input.href, init)
  return new Request(input, init)
}
