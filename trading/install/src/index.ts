/**
 * Serves Aryabhata's installer while the repository is private. Only requests carrying the install
 * token get anything:
 *
 *   GET /install/<token>  the install script, set to download the source from this Worker
 *   GET /source/<token>   the source tarball, from R2
 *
 * `publish.sh` next to this file uploads the tarball and the script and sets the token.
 */
export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url)
    const [, route, token] = url.pathname.split("/")
    if (request.method !== "GET" || !token || !matches(token, env.INSTALL_TOKEN)) return new Response("Not found", { status: 404 })

    if (route === "source") {
      const tarball = await env.SOURCE.get("source.tar.gz")
      if (!tarball) return new Response("Not published yet", { status: 503 })
      return new Response(tarball.body, { headers: { "content-type": "application/gzip", "cache-control": "no-store" } })
    }

    if (route === "install") {
      const script = await env.SOURCE.get("install.sh")
      if (!script) return new Response("Not published yet", { status: 503 })
      // The script is piped to bash, so the tarball location goes in front of it.
      const prefix = `export ARYABHATA_TARBALL='${url.origin}/source/${token}'\n`
      return new Response(prefix + (await script.text()), { headers: { "content-type": "text/x-shellscript", "cache-control": "no-store" } })
    }

    return new Response("Not found", { status: 404 })
  },
}

/** Compares the token in constant time, so its length and contents can't be probed by timing. */
function matches(given: string, expected: string) {
  const a = new TextEncoder().encode(given)
  const b = new TextEncoder().encode(expected)
  return a.byteLength === b.byteLength && crypto.subtle.timingSafeEqual(a, b)
}

type Env = {
  INSTALL_TOKEN: string
  SOURCE: { get(key: string): Promise<{ body: ReadableStream; text(): Promise<string> } | null> }
}

declare global {
  interface SubtleCrypto {
    timingSafeEqual(a: ArrayBufferView, b: ArrayBufferView): boolean
  }
}
