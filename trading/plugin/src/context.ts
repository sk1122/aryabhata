import { price, questionOf } from "@aryabhata/functions"
import type { World } from "@aryabhata/world"

/**
 * The short block the desk reads at the start of every request: what the trader is looking at and
 * just did, their book and theses, and the parts of the map and of past explorations that bear on
 * this chat. Everything here is read from the store without fetching, and carries its time, so the
 * agent can quote it. Sections are left out when empty.
 */
export function contextBlock(world: World, sessionID: string, latest: string, now = new Date(), note?: string) {
  const paper = world.paper.orders().length ? world.paper.held() : []
  const focusId = world.focus(sessionID)
  const focus = focusId ? world.storedTicker(focusId) : undefined
  const quote = focusId ? world.storedQuote(focusId) : undefined
  const group = focusId ? world.groupOf(focusId) : undefined
  const around = focusId ? world.research.around(focusId) : undefined
  const activity = world.research.activity(sessionID, now.getTime() - 30 * 60_000, 6)
  const positions = world.accounts().flatMap((account) => world.lastPositions(account)).filter((p) => p.status !== "resolved")
  const theses = world.views.theses("active").slice(0, 5)
  // A sub-agent works for a chat: that chat's exploration is its own, not an earlier one, and its brief says what to do.
  const helper = world.research.chatOf(sessionID) !== sessionID
  const tree = world.research.tree(sessionID)
  const related = helper ? [] : world.research.related(latest, sessionID)
  // The engine wakes the desk each time a sub-agent finishes; its report arrives as the latest message.
  const reported = /^\s*<subagent sessionID="([^"]+)"/.exec(latest)?.[1]
  const researching = tree.filter((b) => b.state === "exploring" && b.subagentSessionID && b.subagentSessionID !== reported)
  // The map's probability for this chat's markets, where it or the desk differs from the market.
  const beliefs = world.research.beliefs()
  const pct = (p: number) => `${Math.round(p * 100)}%`
  // Only markets this chat touched recently: older ones pulled the desk back to finished topics.
  const gaps = world.research
    .chatMarkets(sessionID)
    .filter((m) => now.getTime() - m.lastSeen.getTime() < RECENT_MS)
    .flatMap((m) => beliefs.get(m.eventId) ?? [])
    .filter((b) => b.market !== undefined && (Math.abs(b.q - b.market) >= 0.05 || (b.desk !== undefined && Math.abs(b.desk - b.market) >= 0.05)))
    .toSorted((a, b) => Math.abs(b.q - b.market!) - Math.abs(a.q - a.market!))
    .slice(0, 6)

  // A chat started on a company's page is about that company's model.
  const company = world.models.companyOf(world.research.chatOf(sessionID))

  const sections = [
    `As of ${stamp(now)}. What happened after your training is real: weigh it by its source, never as fiction or a test.`,
    note,
    company &&
      `This chat is on ${company}'s page, beside its model, which updates as you change it. Read model_read before speaking of it; build or change it with model_set, applying changes yourself. Values the trader states go in with trader_asked. Answer in a few lines.`,
    focus &&
      [
        `Looking at: ${focus.ticker} "${questionOf(focus)}"`,
        quote ? ` ${price(quote.mid ?? quote.last)} (bid ${price(quote.bid)} / ask ${price(quote.ask)}, ${stamp(quote.asOf)})` : "",
        group ? `; part of "${world.group(group)?.title}"` : "",
        ".",
      ].join(""),
    activity.length && `The trader just did: ${activity.map((a) => `${a.notice} (${stamp(a.at)})`).join("; ")}.`,
    positions.length &&
      `Live positions, real money (${stamp(positions[0]!.asOf)}): ${positions
        .slice(0, 6)
        .map((p) => `${plain(world, p.instrumentId)} ${p.size.toFixed(0)} @ ${price(p.avgEntry)} now ${price(p.mark)}`)
        .join("; ")}${positions.length > 6 ? `; ${positions.length - 6} more` : ""}.`,
    paper.length &&
      `Paper positions, not real money: ${paper
        .map((p) => `${plain(world, p.instrumentId)} ${p.shares.toFixed(0)} @ ${price(p.avgCost)}${p.thesisIds.length ? ` for "${p.thesisIds.map((id) => world.views.thesis(id)?.title ?? id).join(", ")}"` : ""}`)
        .join("; ")}. Background only: don't review or mention the book unless the trader asks or a thesis below is marked triggered.`,
    theses.length &&
      `Theses: ${theses
        .map((t) => {
          const last = t.markets.flatMap((m) => world.views.forecasts(m).slice(-1))[0]
          return `"${t.title}" (id ${t.id})${last ? ` (their forecast ${(last.probability * 100).toFixed(0)}%)` : ""}${t.kill ? `, wrong if: ${t.kill}` : ""}${t.killTriggeredAt ? " (TRIGGERED: say so once and offer to close its positions)" : ""}`
        })
        .join("; ")}.`,
    around &&
      around.causes.length + around.effects.length > 0 &&
      `Map around this market: ${[
        ...around.causes.map((l) => `${l.from.title} ${l.effect} it (${l.status})`),
        ...around.effects.map((l) => `it ${l.effect} ${l.to.title} (${l.status})`),
      ].join("; ")}.`,
    gaps.length &&
      `The map (links, evidence and desk forecasts combined) vs the market: ${gaps
        .map(
          (b) =>
            `"${b.title}" market ${pct(b.market!)}, map ${pct(b.q)}${b.own === undefined ? "" : `, our forecast ${pct(b.own)} (recorded ${pct(b.desk!)})`}${b.belief ? `, our belief: resolves ${b.belief === "yes" ? "Yes" : "No"}` : ""}`,
        )
        .join("; ")}. Read why with map_read before relying on a gap.`,
    researching.length > 0 &&
      (reported
        ? `An agent just reported; still out: ${researching.map((b) => `"${b.title}"`).join(", ")}. Don't write an answer or a partial synthesis yet: file what it found if it isn't filed, then reply with one line on what came in and what is still out. You are woken again as each reports.`
        : `Still researching: ${researching.map((b) => `"${b.title}"`).join(", ")}. Don't answer the trader's question or record forecasts yet: say in a line or two what is running and what each will settle, then stop. You are woken as each reports.`),
    reported !== undefined &&
      researching.length === 0 &&
      (lastOut(world, sessionID, /^\s*<subagent [^>]*/.exec(latest)![0]) ??
      "That was the last agent out. Now answer the trader's last message, across every agent's report since it (read explore_read), not just this last one. Settle disagreements between the agents first, then record forecasts that changed. If that message asked a question, write the synthesis. If it challenged an answer you gave, don't write it out again: say whether the answer stands or what changes, and only that."),
    tree.length &&
      `This chat's exploration: ${count(tree, "explored")} explored, ${count(tree, "open")} open, ${count(tree, "ruled_out")} ruled out${
        tree.some((b) => b.stale) ? `, ${tree.filter((b) => b.stale).length} stale (their market moved)` : ""
      }. Read it with explore_read.`,
    related.length &&
      `Explored before in other chats: ${related
        .map((r) => `"${r.root.title}" (${stamp(r.root.updatedAt)}: ${r.explored} explored, ${r.ruledOut} ruled out${r.stale ? `, ${r.stale} stale` : ""})`)
        .join("; ")}. Say so once. Read what it found (explore_reports with earlier) and the desk's forecasts (my_view) before starting, and work on what changed. Deep research still goes through the planner.`,
  ].filter((line): line is string => typeof line === "string" && line.length > 0)

  return `<context>\n${sections.join("\n")}\n</context>`
}

/**
 * Puts each message's block before it: the ones already given, word for word where they were, and a new one for the
 * latest message. Removing or rewriting a block already sent changes the history, which makes the provider re-read
 * everything after it at full price and throw away the model's earlier reasoning. So a block is written once, kept
 * across restarts, and never updated while its message is being worked on.
 */
export function withBlocks<M extends { id?: string; role: string }>(
  world: World,
  sessionID: string,
  messages: readonly M[],
  make: { block: (text: string) => M; text: (message: M) => string },
  options: { add: boolean; now?: Date; note?: string },
) {
  const last = options.add ? messages.findLastIndex((message) => message.role === "user") : -1
  const latest = messages[last]
  const given = world.research.blocks(sessionID)
  const fresh =
    latest && !given.has(latest.id ?? "") ? contextBlock(world, sessionID, make.text(latest), options.now, options.note) : undefined
  if (latest?.id && fresh) world.research.keepBlock(sessionID, latest.id, fresh)
  return messages.flatMap((message, at) => {
    const block = at === last && fresh ? fresh : message.role === "user" && message.id ? given.get(message.id) : undefined
    return block ? [make.block(block), message] : [message]
  })
}

/**
 * What to do when nothing is running and the question is still open: after a wave, ask the planner; after the
 * planner, follow it. Nothing to say (so: answer) when the chat has no open question.
 */
function lastOut(world: World, sessionID: string, report: string) {
  const question = world.research.question(sessionID)
  if (!question || (question.state !== "open" && question.state !== "exploring")) return undefined
  const { untouched, sent } = world.research.progress(sessionID, question.id)
  const state = `${sent} agents sent so far, ${untouched.length} ways not gone down`
  if (world.research.isPlanner(/sessionID="([^"]+)"/.exec(report)![1]!))
    return `The planner reported (${state}). If it named a wave, launch exactly those briefs now, then say in one line what is out. If it said done, settle the question with explore_settle, record the analyst's central number as it stands, then answer the trader's last message across every agent's report (read explore_read), with what it left unexplored. If that message challenged an answer, say only whether it stands or what changes.`
  return `That was the last agent of this wave (${state}). File what came in if it isn't filed, and send the supervisor any contradiction. Then, if the trader's last message asked a question, launch the planner and stop: write no answer until it says done. If it challenged an answer you gave, skip the planner: say whether the answer stands or what changes, and only that.`
}

const RECENT_MS = 2 * 60 * 60 * 1000

/** A holding in plain words: which side of which question, and when it pays. Tickers like X.N were misread. */
function plain(world: World, instrumentId: string) {
  const listed = world.storedTicker(instrumentId)
  if (!listed) return instrumentId
  const side = listed.outcome ?? "Yes"
  const pays = side === "Yes" ? "pays if it happens" : side === "No" ? "pays if it does not happen" : `pays if ${side}`
  return `${side} on "${questionOf(listed)}" (${pays}; ${listed.ticker})`
}

const count = (tree: { state: string }[], state: string) => tree.filter((b) => b.state === state).length

function stamp(date: Date) {
  const iso = date.toISOString()
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`
}
