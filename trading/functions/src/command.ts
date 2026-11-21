import type { FnRegistry } from "./fn"

/**
 * Bloomberg-order command line: `[TICKER] CODE [args...]`.
 * `/CODE [TICKER] [args...]` is also accepted. `?query` is a market search.
 * Anything that is not a command goes to the agent as chat.
 */
export type Parsed =
  | { kind: "command"; code: string; ticker?: string; args: string[] }
  | { kind: "search"; query: string }
  | { kind: "chat"; text: string }

const TICKER = /^[A-Z0-9][A-Z0-9.\-]*$/i

export function parseLine(line: string, registry: FnRegistry, isTicker: (t: string) => boolean): Parsed {
  const text = line.trim()
  if (text.startsWith("?") && text.length > 1) return { kind: "search", query: text.slice(1).trim() }

  const words = text.split(/\s+/).filter(Boolean)
  if (words.length === 0) return { kind: "chat", text }

  if (words[0]!.startsWith("/")) {
    const code = words[0]!.slice(1)
    if (!registry.has(code)) return { kind: "chat", text }
    const rest = words.slice(1)
    const ticker = rest[0] && isTicker(rest[0]) ? rest[0] : undefined
    return { kind: "command", code: code.toUpperCase(), ticker, args: ticker ? rest.slice(1) : rest }
  }

  // CODE [args] — applies to the current focus.
  if (isCode(words[0]!, registry)) return { kind: "command", code: words[0]!.toUpperCase(), args: words.slice(1) }

  // TICKER CODE [args]
  if (words.length >= 2 && TICKER.test(words[0]!) && isTicker(words[0]!) && isCode(words[1]!, registry)) {
    return { kind: "command", code: words[1]!.toUpperCase(), ticker: words[0]!, args: words.slice(2) }
  }

  return { kind: "chat", text }
}

/** Codes must be typed in upper case so ordinary words ("top", "port") stay chat. */
function isCode(word: string, registry: FnRegistry) {
  return word === word.toUpperCase() && registry.has(word)
}
