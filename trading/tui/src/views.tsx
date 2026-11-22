import {
  asOf,
  blockArea,
  points,
  price,
  type EventData,
  type EvidenceData,
  type ForecastData,
  type RecordData,
  type ThesisCardData,
  type ThesisListData,
  type ViewData,
} from "@aryabhata/functions"
import type { ResolvedTheme } from "@opencode/theme/tui"
import type { RGBA } from "@opentui/core"
import { For, Show } from "solid-js"
import { type Actions, Clickable, clip, pad, Stamp } from "./widgets"

type Props<Data> = { data: Data; width: number; height: number; theme: ResolvedTheme; act: Actions }

const pct = (p?: number) => (p === undefined ? "—" : `${Math.round(p * 100)}%`)

/** A gap between the trader's number and the market's is a difference of opinion, not good or bad news. */
function gapColor(theme: ResolvedTheme, gap?: number): RGBA {
  return gap ? theme.text.base : theme.text.muted
}

export function ForecastWidget(props: Props<ForecastData>) {
  const width = () => Math.max(10, props.width - 12)
  const marker = (value: number) => Math.round(value * (width() - 1))
  // One line marking the market (│) and the trader (◆) on a 0–100% scale.
  const scale = () => {
    const line = Array.from({ length: width() }, () => "─")
    if (props.data.marketPrice !== undefined) line[marker(props.data.marketPrice)] = "│"
    line[marker(props.data.probability)] = "◆"
    return line.join("")
  }
  return (
    <box flexDirection="column">
      <text fg={props.theme.text.base}>{props.data.name}</text>
      <box height={1} />
      <text wrapMode="none">
        <span style={{ fg: props.theme.text.muted }}>{"You     "}</span>
        <b>
          <span style={{ fg: props.theme.text.base }}>{pct(props.data.probability)}</span>
        </b>
      </text>
      <text wrapMode="none">
        <span style={{ fg: props.theme.text.muted }}>{"Market  "}</span>
        <span style={{ fg: props.theme.text.base }}>{price(props.data.marketPrice)}</span>
      </text>
      <Show when={props.data.gap !== undefined}>
        <text wrapMode="none">
          <span style={{ fg: props.theme.text.muted }}>{"Gap     "}</span>
          <span style={{ fg: gapColor(props.theme, props.data.gap) }}>{points(props.data.gap!)}</span>
        </text>
      </Show>
      <box height={1} />
      <text wrapMode="none">
        <span style={{ fg: props.theme.text.faint }}>{"0% "}</span>
        <span style={{ fg: props.theme.text.muted }}>{scale()}</span>
        <span style={{ fg: props.theme.text.faint }}>{" 100%"}</span>
      </text>
      <text fg={props.theme.text.faint}>◆ you · │ market</text>
      <box height={1} />
      <Stamp when={props.data.at} theme={props.theme} />
    </box>
  )
}

export function ViewWidget(props: Props<ViewData>) {
  const axis = 7
  const latest = () => props.data.forecasts.at(-1)
  const values = () => props.data.prices.map((p) => p.p)
  const plotWidth = () => Math.max(10, props.width - axis - 1)
  const plotHeight = () => Math.max(5, Math.min(14, props.height - 12 - Math.min(6, props.data.forecasts.length)))
  const bounds = () => {
    const all = [...values(), ...props.data.forecasts.map((f) => f.probability)]
    const low = Math.min(...all)
    const high = Math.max(...all)
    const pad = Math.max((high - low) * 0.1, 0.01)
    return { min: Math.max(0, low - pad), max: Math.min(1, high + pad) }
  }
  const rows = () => blockArea(values(), plotWidth(), plotHeight(), bounds())
  /** Axis label: your forecast on its row, otherwise the top and bottom of the price range. */
  const yLabel = (index: number) => {
    if (index === forecastRow()) return pct(latest()?.probability)
    if (index === 0) return price(bounds().max)
    if (index === rows().length - 1) return price(bounds().min)
    return ""
  }
  // The row the trader's latest forecast falls on, drawn as a dotted line across the chart.
  const forecastRow = () => {
    const you = latest()?.probability
    if (you === undefined) return -1
    const fraction = (bounds().max - you) / Math.max(bounds().max - bounds().min, 1e-9)
    return Math.min(rows().length - 1, Math.max(0, Math.round(fraction * (rows().length - 1))))
  }
  return (
    <box flexDirection="column">
      <text wrapMode="none">
        <span style={{ fg: props.theme.text.muted }}>{"You "}</span>
        <b>
          <span style={{ fg: props.theme.text.base }}>{pct(latest()?.probability)}</span>
        </b>
        <span style={{ fg: props.theme.text.muted }}>{"   Market "}</span>
        <span style={{ fg: props.theme.text.base }}>{price(props.data.market)}</span>
        <Show when={latest() && props.data.market !== undefined}>
          <span style={{ fg: gapColor(props.theme, latest()!.probability - props.data.market!) }}>
            {`   ${points(latest()!.probability - props.data.market!)}`}
          </span>
        </Show>
      </text>
      <Show when={values().length > 0}>
        <For each={rows()}>
          {(row, index) => (
            <text wrapMode="none">
              <span style={{ fg: index() === forecastRow() ? props.theme.text.feedback.info.base : props.theme.text.faint }}>
                {`${pad(yLabel(index()), axis - 1, true)} `}
              </span>
              {/* The forecast row is drawn as one dotted line across the chart, over the price area too. */}
              <Show when={index() === forecastRow()} fallback={<span style={{ fg: props.theme.text.muted }}>{row}</span>}>
                <span style={{ fg: props.theme.text.feedback.info.base }}>{"┄".repeat([...row].length)}</span>
              </Show>
            </text>
          )}
        </For>
        <text fg={props.theme.text.faint}>{`${" ".repeat(axis)}price · ┄ your latest forecast`}</text>
      </Show>
      <box height={1} />
      <text fg={props.theme.text.muted}>Your forecasts</text>
      <Show when={props.data.forecasts.length > 0} fallback={<text fg={props.theme.text.faint}>None yet. /forecast 60 records yours.</text>}>
        <For each={props.data.forecasts.slice(-6).toReversed()}>
          {(f) => (
            <text wrapMode="none">
              <span style={{ fg: props.theme.text.base }}>{pad(pct(f.probability), 5, true)}</span>
              <span style={{ fg: props.theme.text.muted }}>{`  market ${pad(price(f.marketPrice), 6, true)}  ${asOf(f.at)}`}</span>
              <span style={{ fg: props.theme.text.faint }}>{f.note ? `  ${clip(f.note, props.width - 36)}` : ""}</span>
            </text>
          )}
        </For>
      </Show>
      <box height={1} />
      <text fg={props.theme.text.muted}>Theses</text>
      <Show when={props.data.theses.length > 0} fallback={<text fg={props.theme.text.faint}>Not in a thesis.</text>}>
        <For each={props.data.theses}>
          {(t) => (
            <Clickable theme={props.theme} onClick={() => props.act.run("thesis", t.id)}>
              <text fg={props.theme.text.base} wrapMode="none">
                {clip(t.title, props.width - 10)}
                <span style={{ fg: props.theme.text.faint }}>{`  ${t.status}`}</span>
              </text>
            </Clickable>
          )}
        </For>
      </Show>
      <Show when={props.data.evidence.length > 0}>
        <box height={1} />
        <text fg={props.theme.text.muted}>Evidence</text>
        <For each={props.data.evidence.slice(0, 5)}>
          {(e) => <EvidenceRow item={e} width={props.width} theme={props.theme} />}
        </For>
      </Show>
    </box>
  )
}

export function ThesisWidget(props: Props<ThesisCardData>) {
  const statusColor = () =>
    props.data.status === "active" ? props.theme.text.feedback.success.base : props.data.status === "draft" ? props.theme.text.feedback.warning.base : props.theme.text.faint
  const depth = (claim: ThesisCardData["claims"][number]) => {
    let level = 0
    let parent = claim.parentId
    while (parent && level < 4) {
      level++
      parent = props.data.claims.find((c) => c.id === parent)?.parentId
    }
    return level
  }
  return (
    <box flexDirection="column">
      <text wrapMode="none">
        <span style={{ fg: statusColor() }}>{`● ${props.data.status}`}</span>
        <span style={{ fg: props.theme.text.faint }}>{`   ${props.data.id}`}</span>
      </text>
      <text fg={props.theme.text.base}>{props.data.statement}</text>
      <Show when={props.data.horizon || props.data.kill}>
        <box height={1} />
        <Show when={props.data.horizon}>
          <text fg={props.theme.text.base} wrapMode="none">
            <span style={{ fg: props.theme.text.muted }}>{"horizon  "}</span>
            {props.data.horizon}
          </text>
        </Show>
        <Show when={props.data.kill}>
          <text fg={props.theme.text.base}>
            <span style={{ fg: props.theme.text.muted }}>{"wrong if "}</span>
            {props.data.kill}
          </text>
        </Show>
      </Show>
      <box height={1} />
      <text fg={props.theme.text.muted}>Markets</text>
      <Show when={props.data.markets.length > 0} fallback={<text fg={props.theme.text.faint}>None linked. /claim adds one with a ticker.</text>}>
        <For each={props.data.markets}>
          {(m) => (
            <Clickable theme={props.theme} onClick={() => props.act.run("view", m.ticker)}>
              <text wrapMode="none">
                <span style={{ fg: props.theme.text.base }}>{pad(price(m.market), 7, true)}</span>
                <span style={{ fg: gapColor(props.theme, m.you === undefined || m.market === undefined ? undefined : m.you - m.market) }}>
                  {`  you ${pad(pct(m.you), 4, true)}  `}
                </span>
                <span style={{ fg: props.theme.text.muted }}>{clip(m.name.replace(/\s+—\s+(Yes|No)$/, ""), props.width - 22)}</span>
              </text>
            </Clickable>
          )}
        </For>
      </Show>
      <box height={1} />
      <text fg={props.theme.text.muted}>Claims</text>
      <Show when={props.data.claims.length > 0} fallback={<text fg={props.theme.text.faint}>{`None yet. /claim ${props.data.id} <text> [ticker]`}</text>}>
        <For each={props.data.claims}>
          {(c) => (
            <Clickable theme={props.theme} onClick={() => props.act.run("evidence", c.id)}>
              <text wrapMode="none">
                <span style={{ fg: props.theme.text.faint }}>{`${"  ".repeat(depth(c))}${depth(c) ? "└ " : "• "}`}</span>
                <span style={{ fg: props.theme.text.base }}>{clip(c.text, props.width - 16 - depth(c) * 2)}</span>
                <span style={{ fg: props.theme.text.feedback.success.base }}>{c.for ? `  +${c.for}` : ""}</span>
                <span style={{ fg: props.theme.text.feedback.error.base }}>{c.against ? `  −${c.against}` : ""}</span>
              </text>
            </Clickable>
          )}
        </For>
      </Show>
      <Show when={props.data.notes}>
        <box height={1} />
        <text fg={props.theme.text.muted}>Notes</text>
        <text fg={props.theme.text.base}>{clip(props.data.notes, 600)}</text>
      </Show>
      <box height={1} />
      <text fg={props.theme.text.faint}>{clip(`Edit in any editor: ${props.data.file}`, props.width)}</text>
    </box>
  )
}

export function ThesisListWidget(props: Props<ThesisListData>) {
  return (
    <box flexDirection="column">
      <Show when={props.data.theses.length > 0} fallback={<text fg={props.theme.text.muted}>No theses yet. /thesis new &lt;title&gt; | &lt;statement&gt;</text>}>
        <For each={props.data.theses}>
          {(t) => (
            <Clickable theme={props.theme} onClick={() => props.act.run("thesis", t.id)}>
              <text wrapMode="none">
                <span style={{ fg: props.theme.text.base }}>{clip(t.title, props.width - 26)}</span>
                <span style={{ fg: props.theme.text.faint }}>{`  ${t.status} · ${t.claims} claims · ${t.markets} markets`}</span>
              </text>
            </Clickable>
          )}
        </For>
      </Show>
      <box height={1} />
      <text fg={props.theme.text.faint}>{clip(`Files: ${props.data.dir}`, props.width)}</text>
    </box>
  )
}

function EvidenceRow(props: { item: { direction: string; strength: string; summary: string; source?: string; at: string }; width: number; theme: ResolvedTheme }) {
  const mark = () => (props.item.direction === "for" ? "▲" : props.item.direction === "against" ? "▼" : "●")
  const color = () =>
    props.item.direction === "for"
      ? props.theme.text.feedback.success.base
      : props.item.direction === "against"
        ? props.theme.text.feedback.error.base
        : props.theme.text.muted
  const host = () => {
    try {
      return props.item.source ? new URL(props.item.source).host : undefined
    } catch {
      return undefined
    }
  }
  return (
    <box flexDirection="column">
      <text wrapMode="none">
        <span style={{ fg: color() }}>{`${mark()} `}</span>
        <span style={{ fg: props.theme.text.base }}>{clip(props.item.summary, props.width - 3)}</span>
      </text>
      <text fg={props.theme.text.faint} wrapMode="none">
        {`  ${props.item.strength} · ${asOf(props.item.at)}${host() ? ` · ${host()}` : ""}`}
      </text>
    </box>
  )
}

export function EvidenceWidget(props: Props<EvidenceData>) {
  return (
    <box flexDirection="column">
      <Show when={props.data.items.length > 0} fallback={<text fg={props.theme.text.muted}>{`No evidence yet. /evidence add ${props.data.scope.includes("/") ? props.data.scope : "<claim>"} for|against <summary> [url]`}</text>}>
        <For each={props.data.items}>{(item) => <EvidenceRow item={item} width={props.width} theme={props.theme} />}</For>
      </Show>
    </box>
  )
}

export function EventWidget(props: Props<EventData>) {
  return (
    <box flexDirection="column">
      <Show when={props.data.changed}>
        <text fg={props.theme.text.base}>{props.data.changed}</text>
        <box height={1} />
      </Show>
      <Show when={props.data.events.length > 0} fallback={<text fg={props.theme.text.muted}>No events of your own. /event new &lt;title&gt; | &lt;how it resolves&gt;</text>}>
        <For each={props.data.events}>
          {(e) => (
            <Clickable theme={props.theme} onClick={() => props.act.run("view", e.ticker)}>
              <box flexDirection="column">
                <text wrapMode="none">
                  <span style={{ fg: props.theme.text.base }}>{e.title}</span>
                  <span style={{ fg: e.outcome ? props.theme.text.feedback.info.base : props.theme.text.faint }}>
                    {e.outcome ? `  resolved ${e.outcome.toUpperCase()}` : "  open"}
                  </span>
                </text>
                <text fg={props.theme.text.faint}>{clip(`${e.ticker} · ${e.rule}`, props.width * 2)}</text>
              </box>
            </Clickable>
          )}
        </For>
      </Show>
    </box>
  )
}

export function RecordWidget(props: Props<RecordData>) {
  const fmt = (n?: number) => (n === undefined ? "—" : n.toFixed(3))
  return (
    <box flexDirection="column">
      <Show
        when={props.data.count > 0}
        fallback={<text fg={props.theme.text.muted}>{`No resolved forecasts yet. ${props.data.pending} waiting on their events.`}</text>}
      >
        <text wrapMode="none">
          <span style={{ fg: props.theme.text.muted }}>{"Skill vs market  "}</span>
          <b>
            <span style={{ fg: gapColor(props.theme, props.data.skill) }}>{fmt(props.data.skill)}</span>
          </b>
        </text>
        <text fg={props.theme.text.faint}>positive means you beat the price you could have traded at</text>
        <box height={1} />
        <text fg={props.theme.text.base} wrapMode="none">
          {`Your Brier ${fmt(props.data.brier)} · market ${fmt(props.data.marketBrier)} · ${props.data.count} scored · ${props.data.pending} open`}
        </text>
        <Show when={props.data.count < 30}>
          <text fg={props.theme.text.faint}>Too few to judge yet: wait for about 30.</text>
        </Show>
        <box height={1} />
        <For each={props.data.recent.toReversed()}>
          {(r) => (
            <text wrapMode="none">
              <span style={{ fg: props.theme.text.base }}>{pad(pct(r.probability), 5, true)}</span>
              <span style={{ fg: props.theme.text.muted }}>{`  mkt ${pad(price(r.marketPrice), 6, true)}  → ${r.outcome ? "YES" : "NO "}  `}</span>
              <span style={{ fg: props.theme.text.faint }}>{clip(r.ticker, props.width - 34)}</span>
            </text>
          )}
        </For>
      </Show>
    </box>
  )
}
