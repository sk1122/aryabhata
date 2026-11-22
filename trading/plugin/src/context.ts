import { price, questionOf } from "@aryabhata/functions"
import type { World } from "@aryabhata/world"

/**
 * The short block the desk reads at the start of every request: what the trader is looking at and
 * just did, their book and theses, and the parts of the map and of past explorations that bear on
 * this chat. Everything here is read from the store without fetching, and carries its time, so the
 * agent can quote it. Sections are left out when empty.
 */
export function contextBlock(world: World, sessionID: string, latest: string, now = new Date()) {
  const paper = world.paper.orders().length ? world.paper.held() : []
  const focusId = world.focus(sessionID)
  const focus = focusId ? world.storedTicker(focusId) : undefined
  const quote = focusId ? world.storedQuote(focusId) : undefined
  const group = focusId ? world.groupOf(focusId) : undefined
  const around = focusId ? world.research.around(focusId) : undefined
  const activity = world.research.activity(sessionID, now.getTime() - 30 * 60_000, 6)
  const positions = world.accounts().flatMap((account) => world.lastPositions(account)).filter((p) => p.status !== "resolved")
  const theses = world.views.theses("active").slice(0, 5)
  const tree = world.research.tree(sessionID)
  const related = world.research.related(latest, sessionID)

  const sections = [
    `Now: ${stamp(now)}.`,
    focus &&
      [
        `Looking at: ${focus.ticker} "${questionOf(focus)}"`,
        quote ? ` ${price(quote.mid ?? quote.last)} (bid ${price(quote.bid)} / ask ${price(quote.ask)}, ${stamp(quote.asOf)})` : "",
        group ? `; part of "${world.group(group)?.title}"` : "",
        ".",
      ].join(""),
    activity.length && `The trader just did: ${activity.map((a) => `${a.notice} (${stamp(a.at)})`).join("; ")}.`,
    positions.length &&
      `Book (${stamp(positions[0]!.asOf)}): ${positions
        .slice(0, 6)
        .map((p) => `${world.storedTicker(p.instrumentId)?.ticker ?? p.instrumentId} ${p.size.toFixed(0)} @ ${price(p.avgEntry)} now ${price(p.mark)}`)
        .join("; ")}${positions.length > 6 ? `; ${positions.length - 6} more` : ""}.`,
    paper.length &&
      `Paper positions: ${paper
        .map((p) => `${world.storedTicker(p.instrumentId)?.ticker ?? p.instrumentId} ${p.shares.toFixed(0)} @ ${price(p.avgCost)}${p.thesisIds.length ? ` for "${p.thesisIds.map((id) => world.views.thesis(id)?.title ?? id).join(", ")}"` : ""}`)
        .join("; ")}. If a thesis's "wrong if" has happened, say so and offer to close its positions.`,
    theses.length &&
      `Theses: ${theses
        .map((t) => {
          const last = t.markets.flatMap((m) => world.views.forecasts(m).slice(-1))[0]
          return `"${t.title}"${last ? ` (their forecast ${(last.probability * 100).toFixed(0)}%)` : ""}${t.kill ? `, wrong if: ${t.kill}` : ""}`
        })
        .join("; ")}.`,
    around &&
      around.causes.length + around.effects.length > 0 &&
      `Map around this market: ${[
        ...around.causes.map((l) => `${l.from.title} ${l.effect} it (${l.status})`),
        ...around.effects.map((l) => `it ${l.effect} ${l.to.title} (${l.status})`),
      ].join("; ")}.`,
    tree.length &&
      `This chat's exploration: ${count(tree, "explored")} explored, ${count(tree, "open")} open, ${count(tree, "ruled_out")} ruled out${
        tree.some((b) => b.stale) ? `, ${tree.filter((b) => b.stale).length} stale (their market moved)` : ""
      }. Read it with explore_read.`,
    related.length &&
      `Explored before in other chats: ${related
        .map((r) => `"${r.root.title}" (${stamp(r.root.updatedAt)}: ${r.explored} explored, ${r.ruledOut} ruled out${r.stale ? `, ${r.stale} stale` : ""})`)
        .join("; ")}. Say so once and offer to re-explore what changed rather than starting over.`,
  ].filter((line): line is string => typeof line === "string" && line.length > 0)

  return `<context>\n${sections.join("\n")}\n</context>`
}

const count = (tree: { state: string }[], state: string) => tree.filter((b) => b.state === state).length

function stamp(date: Date) {
  const iso = date.toISOString()
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`
}
