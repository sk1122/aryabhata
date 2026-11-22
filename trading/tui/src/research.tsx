import { asOf, compact, price, type EventCardData, type ExploredData, type GroupRow, type MapData, type SearchData } from "@aryabhata/functions"
import type { ResolvedTheme } from "@opencode/theme/tui"
import { For, Show } from "solid-js"
import { Clickable, clip, pad, Stamp, type Actions } from "./widgets"

type Props<Data> = { data: Data; width: number; height: number; theme: ResolvedTheme; act: Actions }

const SHAPE = {
  dates: "over dates",
  numbers: "over values",
  options: "options",
} as const

/** Search results: one line per event, best-traded first. */
export function GroupListWidget(props: Props<SearchData>) {
  return (
    <box flexDirection="column">
      <Stamp when={props.data.asOf} theme={props.theme} />
      <Show when={props.data.groups.length > 0} fallback={<text fg={props.theme.text.muted}>No open markets match.</text>}>
        <For each={props.data.groups}>
          {(group) => (
            <Clickable theme={props.theme} onClick={() => open(props.act, group)}>
              <box flexDirection="column">
                <text fg={props.theme.text.base} wrapMode="none">
                  {clip(group.title, props.width - 12)}
                  <span style={{ fg: props.theme.text.faint }}>{group.volume ? `  $${compact(group.volume)}` : ""}</span>
                </text>
                <text fg={props.theme.text.muted} wrapMode="none">
                  {clip(`  ${summary(group.rows, group.shape)}`, props.width)}
                </text>
              </box>
            </Clickable>
          )}
        </For>
      </Show>
    </box>
  )
}

/** Every market of one event, laid out by date, by value or as options, with a bar per price. */
export function EventCardWidget(props: Props<EventCardData>) {
  const labelWidth = () => Math.min(28, Math.max(8, ...props.data.rows.map((r) => r.label.length)))
  const barWidth = () => Math.max(6, props.width - labelWidth() - 12)
  const total = () => props.data.rows.reduce((sum, r) => sum + (r.mid ?? 0), 0)
  return (
    <box flexDirection="column">
      <Stamp when={props.data.asOf} source="polymarket:clob/books" theme={props.theme} />
      <text fg={props.theme.text.muted} wrapMode="none">
        {clip(
          [
            props.data.shape === "options" ? (props.data.exclusive ? "Options · exactly one resolves YES" : "Separate markets") : `Ladder ${SHAPE[props.data.shape]}`,
            props.data.shape === "dates" && !props.data.exclusive ? "each later date at least as likely" : undefined,
            props.data.exclusive ? `prices sum to ${price(total())}` : undefined,
            props.data.volume ? `$${compact(props.data.volume)} traded` : undefined,
          ]
            .filter(Boolean)
            .join(" · "),
          props.width,
        )}
      </text>
      <box height={1} />
      <For each={props.data.rows}>
        {(row) => {
          const focused = () => row.ticker === props.data.focus
          const filled = () => Math.round((row.mid ?? 0) * barWidth())
          return (
            <Clickable theme={props.theme} onClick={() => props.act.run("market", row.ticker)}>
              <text fg={focused() ? props.theme.text.base : props.theme.text.muted} wrapMode="none">
                {focused() ? <b>{pad(clip(row.label, labelWidth()), labelWidth())}</b> : pad(clip(row.label, labelWidth()), labelWidth())}{" "}
                <span style={{ fg: props.theme.text.base }}>{"█".repeat(filled())}</span>
                <span style={{ fg: props.theme.text.faint }}>{"·".repeat(barWidth() - filled())}</span>{" "}
                <span style={{ fg: props.theme.text.base }}>{pad(price(row.mid), 6, true)}</span>
              </text>
            </Clickable>
          )
        }}
      </For>
      <box height={1} />
      <text fg={props.theme.text.faint} wrapMode="none">
        Click a row to open that market
      </text>
    </box>
  )
}

/** What moves this market and what it moves, from the causal map. */
export function MapWidget(props: Props<MapData>) {
  const line = (l: MapData["causes"][number], arrow: string) => (
    <box flexDirection="column">
      <text fg={l.status === "proposed" ? props.theme.text.muted : props.theme.text.base} wrapMode="none">
        {clip(`${arrow} ${l.other}`, props.width - 18)}
        <span style={{ fg: props.theme.text.faint }}>
          {`  ${l.effect === "raises" ? "↑" : "↓"} ${l.strength}${l.status === "proposed" ? " · proposed" : ""}${l.evidence ? ` · ${l.evidence} evidence` : ""}`}
        </span>
      </text>
      <text fg={props.theme.text.faint}>{clip(`   ${l.why}`, props.width * 2)}</text>
    </box>
  )
  return (
    <box flexDirection="column">
      <Show
        when={props.data.causes.length + props.data.effects.length > 0}
        fallback={<text fg={props.theme.text.muted}>Nothing on the map here yet. The desk adds links when research finds them.</text>}
      >
        <Show when={props.data.causes.length > 0}>
          <text fg={props.theme.text.muted}>Moved by</text>
          <For each={props.data.causes}>{(l) => line(l, "←")}</For>
          <box height={1} />
        </Show>
        <Show when={props.data.effects.length > 0}>
          <text fg={props.theme.text.muted}>Moves</text>
          <For each={props.data.effects}>{(l) => line(l, "→")}</For>
          <box height={1} />
        </Show>
        <text fg={props.theme.text.faint} wrapMode="none">
          Solid: in a saved thesis · dim: proposed by the desk
        </text>
      </Show>
    </box>
  )
}

const MARK = { open: "○", exploring: "◐", explored: "✓", ruled_out: "✕" } as const

/** This chat's exploration as a tree: what was explored, what is open, what was ruled out and why. */
export function ExploredWidget(props: Props<ExploredData>) {
  return (
    <box flexDirection="column">
      <Show when={props.data.branches.length > 0} fallback={<text fg={props.theme.text.muted}>Nothing explored in this chat yet.</text>}>
        <For each={props.data.branches}>
          {(b) => (
            <box flexDirection="column">
              <Clickable theme={props.theme} onClick={() => b.ticker && props.act.run("market", b.ticker)}>
                <text fg={b.state === "ruled_out" ? props.theme.text.faint : props.theme.text.base} wrapMode="none">
                  {clip(`${"  ".repeat(b.depth)}${MARK[b.state]} ${b.title}`, props.width - (b.stale ? 8 : 0))}
                  <Show when={b.stale}>
                    <span style={{ fg: props.theme.text.muted }}> · moved</span>
                  </Show>
                </text>
              </Clickable>
              <Show when={b.reason}>
                <text fg={props.theme.text.faint}>{clip(`${"  ".repeat(b.depth)}  ${b.reason}`, props.width * 2)}</text>
              </Show>
            </box>
          )}
        </For>
        <box height={1} />
        <text fg={props.theme.text.faint} wrapMode="none">
          ✓ explored · ○ open · ✕ ruled out · moved: its market moved 5+ pts since
        </text>
      </Show>
      <Show when={props.data.related.length > 0}>
        <box height={1} />
        <text fg={props.theme.text.muted}>Explored before</text>
        <For each={props.data.related}>
          {(r) => (
            <text fg={props.theme.text.base} wrapMode="none">
              {clip(`${r.title}  ${asOf(r.updatedAt)} · ${r.explored} explored, ${r.ruledOut} ruled out${r.stale ? `, ${r.stale} moved` : ""}`, props.width)}
            </text>
          )}
        </For>
      </Show>
    </box>
  )
}

/** Opens a search result: a one-market event as its market, otherwise the event card. */
export function open(act: Actions, group: SearchData["groups"][number]) {
  if (group.rows.length === 1) return act.run("market", group.ticker)
  act.run("event", group.id)
}

/** One line for an event: its top options, or the ends of its ladder. */
export function summary(rows: GroupRow[], shape: EventCardData["shape"]) {
  if (rows.length === 1) return price(rows[0]!.mid)
  if (shape === "options") return rows.slice(0, 3).map((r) => `${r.label} ${price(r.mid)}`).join(" · ")
  const first = rows[0]!
  const last = rows.at(-1)!
  return `${first.label} ${price(first.mid)} … ${last.label} ${price(last.mid)} (${rows.length})`
}
