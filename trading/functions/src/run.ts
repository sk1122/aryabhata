import type { World } from "@aryabhata/world"
import { FnError, type FnRegistry, type Result } from "./fn"

/**
 * Runs a slash command: `/chart FED-CUT-MAR26 1w` arrives as name "chart" and
 * input "FED-CUT-MAR26 1w". The first argument is taken as a ticker when the
 * function takes an instrument and it resolves; otherwise the chat's focus is used.
 *
 * Agents call the same functions as tools. Their lookups are not what the trader is looking at, so
 * they neither move the chat's focus nor fall back to it: a driver's name stays a driver's name.
 */
export async function runCommand(
  registry: FnRegistry,
  world: World,
  command: { name: string; input?: string; sessionID?: string; by?: "trader" | "agent" },
): Promise<Result> {
  const fn = registry.get(command.name)
  if (!fn) throw new FnError(`There is no /${command.name} command`)
  const words = (command.input ?? "").trim().split(/\s+/).filter(Boolean)

  if (fn.instrument === "none") {
    const output = await fn.run({ args: words, sessionID: command.sessionID }, world)
    return { ...output, fn: fn.name }
  }

  const named = words[0] ? (world.resolve(words[0]) ?? world.views.target(words[0])) : undefined
  const byTrader = command.by !== "agent"
  const instrumentId = named ?? (command.sessionID && byTrader ? world.focus(command.sessionID) : undefined)
  if (!instrumentId && fn.instrument === "required")
    throw new FnError(
      words[0] && !fn.argument?.test(words[0])
        ? `No market called “${words[0]}”. Find it with /search ${words[0]}`
        : `Pick a market first: /search fed rate, then /${fn.name}`,
    )
  const output = await fn.run({ instrumentId, args: named ? words.slice(1) : words, sessionID: command.sessionID }, world)
  if (instrumentId && command.sessionID && byTrader) world.setFocus(command.sessionID, instrumentId)
  return { ...output, fn: fn.name, focus: instrumentId, named: named !== undefined }
}
