import { asOf, price, signedUsd, usd, type OrderData, type PaperData, type RiskData } from "@aryabhata/functions"
import type { ResolvedTheme } from "@opencode/theme/tui"
import { For, Show } from "solid-js"
import { Clickable, clip, pad, Stamp, type Actions } from "./widgets"

type Props<Data> = { data: Data; width: number; height: number; theme: ResolvedTheme; act: Actions }

const pct = (n: number) => `${Math.round(n * 100)}%`

/** A placed paper order: what filled, at what price, against what. */
export function OrderWidget(props: Props<OrderData>) {
  const label = (text: string) => <span style={{ fg: props.theme.text.muted }}>{pad(text, 12)}</span>
  return (
    <box flexDirection="column">
      <Stamp when={props.data.bookAsOf} source="paper fill against the live book" theme={props.theme} />
      <text fg={props.theme.text.base}>
        <b>{`${props.data.placed ? "Placed" : "Preview"}: ${props.data.side} ${props.data.shares} ${props.data.ticker}`}</b>
      </text>
      <box height={1} />
      <text fg={props.theme.text.base} wrapMode="none">
        {label("average")}
        {price(props.data.avgPrice)}
        <span style={{ fg: props.theme.text.muted }}>{props.data.mid !== undefined ? `   mid ${price(props.data.mid)}` : ""}</span>
      </text>
      <text fg={props.theme.text.base} wrapMode="none">
        {label(props.data.side === "buy" ? "cost" : "proceeds")}
        {usd(props.data.cash)}
        <span style={{ fg: props.theme.text.muted }}>{`   fee ${usd(props.data.fee)}`}</span>
      </text>
      <Show when={props.data.maxLoss !== undefined}>
        <text fg={props.theme.text.base} wrapMode="none">
          {label("worst case")}
          {`−${usd(props.data.maxLoss!)}`}
        </text>
      </Show>
      <text fg={props.theme.text.base} wrapMode="none">
        {label("cash after")}
        {usd(props.data.cashAfter)}
      </text>
      <Show when={props.data.thesis}>
        <text fg={props.theme.text.base} wrapMode="none">
          {label("thesis")}
          {clip(props.data.thesis!, props.width - 12)}
        </text>
      </Show>
      <For each={props.data.breaches}>
        {(b) => <text fg={props.theme.text.feedback.warning.base}>{`Over your limit: ${b.message}`}</text>}
      </For>
      <box height={1} />
      <Clickable theme={props.theme} onClick={() => props.act.run("paper")}>
        <text fg={props.theme.text.muted}>Paper book ›</text>
      </Clickable>
    </box>
  )
}

/** The paper book: equity, open and settled positions, P&L by thesis, recent orders. */
export function PaperWidget(props: Props<PaperData>) {
  const tickerWidth = () => Math.min(24, Math.max(8, ...props.data.positions.map((p) => p.ticker.length)))
  const pnlColor = (value?: number) =>
    !value ? props.theme.text.muted : value > 0 ? props.theme.text.feedback.success.base : props.theme.text.feedback.error.base
  return (
    <box flexDirection="column">
      <Stamp when={props.data.asOf} theme={props.theme} />
      <text wrapMode="none">
        <span style={{ fg: props.theme.text.base }}>
          <b>{usd(props.data.equity)}</b>
        </span>
        <span style={{ fg: pnlColor(props.data.pnl) }}>{`  ${signedUsd(props.data.pnl)}`}</span>
        <span style={{ fg: props.theme.text.muted }}>{`  on ${usd(props.data.startCash)} · cash ${usd(props.data.cash)}`}</span>
      </text>
      <box height={1} />
      <Show when={props.data.positions.length > 0} fallback={<text fg={props.theme.text.muted}>No paper positions. Use Buy on a market, /buy, or ask the desk.</text>}>
        <For each={props.data.positions}>
          {(p) => (
            <Clickable theme={props.theme} onClick={() => props.act.run("market", p.ticker)}>
              <text wrapMode="none">
                <span style={{ fg: props.theme.text.base }}>{pad(clip(p.ticker, tickerWidth()), tickerWidth())}</span>
                <span style={{ fg: props.theme.text.muted }}>
                  {` ${pad(String(Math.round(p.shares)), 6, true)} @ ${pad(price(p.avgCost), 6, true)} ${p.settled ? " settled" : `→ ${pad(price(p.mark), 6, true)}`}  `}
                </span>
                <span style={{ fg: pnlColor(p.pnl) }}>{signedUsd(p.pnl)}</span>
              </text>
            </Clickable>
          )}
        </For>
      </Show>
      <Show when={props.data.byThesis.length > 0}>
        <box height={1} />
        <text fg={props.theme.text.muted}>By thesis</text>
        <For each={props.data.byThesis}>
          {(t) => (
            <text wrapMode="none">
              <span style={{ fg: props.theme.text.base }}>{clip(t.title, props.width - 14)}</span>
              <span style={{ fg: pnlColor(t.pnl) }}>{`  ${signedUsd(t.pnl)}`}</span>
            </text>
          )}
        </For>
      </Show>
      <Show when={props.data.orders.length > 0}>
        <box height={1} />
        <text fg={props.theme.text.muted}>Recent orders</text>
        <For each={props.data.orders.slice(0, 5)}>
          {(o) => (
            <text fg={props.theme.text.faint} wrapMode="none">
              {clip(`${asOf(o.at)}  ${o.side} ${Math.round(o.shares)} ${o.ticker} @ ${price(o.price)}${o.by === "trader" ? "" : ` · via ${o.by}`}`, props.width)}
            </text>
          )}
        </For>
      </Show>
    </box>
  )
}

/** Exposure by event and by markets the map links together, against the trader's limits. */
export function RiskWidget(props: Props<RiskData>) {
  // Title, a space, the bar, then " 100% $123,456.00" (up to 18 characters).
  const titleWidth = () => Math.max(14, Math.min(40, Math.floor(props.width * 0.35)))
  const barWidth = () => Math.max(4, props.width - titleWidth() - 19)
  const row = (r: RiskData["events"][number], limit: number) => {
    const over = r.share > limit
    const filled = Math.min(barWidth(), Math.round(Math.min(1, r.share) * barWidth()))
    return (
      <text wrapMode="none">
        <span style={{ fg: props.theme.text.base }}>{pad(clip(r.title, titleWidth()), titleWidth())} </span>
        <span style={{ fg: over ? props.theme.text.feedback.warning.base : props.theme.text.base }}>{"█".repeat(filled)}</span>
        <span style={{ fg: props.theme.text.faint }}>{"·".repeat(barWidth() - filled)}</span>
        <span style={{ fg: over ? props.theme.text.feedback.warning.base : props.theme.text.muted }}>{` ${pad(pct(r.share), 4, true)} ${usd(r.value)}`}</span>
      </text>
    )
  }
  return (
    <box flexDirection="column">
      <Stamp when={props.data.asOf} theme={props.theme} />
      <text fg={props.theme.text.muted} wrapMode="none">
        {clip(
          `Limits: ${pct(props.data.limits.event)} per event · ${pct(props.data.limits.cluster)} per linked group · stop at −${pct(props.data.limits.day_loss)} a day · above your forecast ${props.data.limits.above_forecast ? "flagged" : "allowed"}`,
          props.width,
        )}
      </text>
      <box height={1} />
      <Show when={props.data.events.length > 0} fallback={<text fg={props.theme.text.muted}>No open paper positions.</text>}>
        <text fg={props.theme.text.muted}>By event</text>
        <For each={props.data.events}>{(e) => row(e, props.data.limits.event)}</For>
        <Show when={props.data.clusters.length > 0}>
          <box height={1} />
          <text fg={props.theme.text.muted}>Linked on your map</text>
          <For each={props.data.clusters}>{(c) => row(c, props.data.limits.cluster)}</For>
        </Show>
        <Show when={props.data.worst}>
          <box height={1} />
          <text fg={props.theme.text.base} wrapMode="none">
            {clip(`Worst case if one group all goes wrong: −${usd(props.data.worst!.value)} (${pct(props.data.worst!.share)} of ${usd(props.data.equity)})`, props.width)}
          </text>
        </Show>
      </Show>
      <box height={1} />
      <text fg={props.theme.text.faint} wrapMode="none">
        {clip("Change a limit: /risk set event 20% · linked 40% · day 5% · forecast on|off", props.width)}
      </text>
    </box>
  )
}
