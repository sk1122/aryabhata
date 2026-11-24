import type { readPage } from "@aryabhata/functions"
import type { Plugin } from "@opencode/plugin/tui"
import { createSignal, For, type JSX, Match, Show, Switch } from "solid-js"
import { cents, dollars, Money, Muted, pad, round, Rule, shortDate } from "../panel"
import { Clickable, clip, messageOf } from "../widgets"
import { type LiveData, LiveView, type WalletActions } from "./live"

/**
 * Portfolio (screens 8b and 12): one page, two views. Holdings is the money: value, limits used, and one
 * table of positions and resting orders. Record is the judgement: is the forecast any good, and are the
 * trader's decisions good, with resolved theses scored right or wrong beside their P&L.
 */

type Theme = Plugin.Context["theme"]
type Page = Awaited<ReturnType<typeof readPage>>
export type HoldingsData = Extract<Page, { page: "holdings" }>
export type RecordData = Extract<Page, { page: "record" }>

export function PortfolioPage(props: {
  context: Plugin.Context
  view: "holdings" | "record"
  onView: (view: "holdings" | "record") => void
  holdings?: HoldingsData
  record?: RecordData
  /** Why the last read failed, when it did. */
  error?: unknown
  back: () => void
  cancelOrder: (id: number) => void
  tradeLive: () => void
  account: "paper" | "live"
  onAccount: (account: "paper" | "live") => void
  live?: LiveData
  wallet: WalletActions
  panel: JSX.Element
  wide: boolean
  width: number
}) {
  const t = () => props.context.theme
  const [filter, setFilter] = createSignal("")
  const inner = () => Math.max(40, props.width - (props.wide ? 56 : 0) - 6)
  const waiting = (text: string) => (props.error === undefined ? text : `Could not read this page: ${messageOf(props.error)}`)
  return (
    <box flexDirection="row" flexGrow={1} minHeight={0}>
      <box flexDirection="column" flexGrow={1} minWidth={0} paddingLeft={2} paddingRight={2} paddingTop={1}>
        <Clickable theme={t()} onClick={props.back}>
          <text fg={t().text.muted} wrapMode="none">
            {"‹ back"}
          </text>
        </Clickable>
        <box height={1} />
        <box flexDirection="row" justifyContent="space-between" flexShrink={0}>
          <box flexDirection="row" gap={2}>
            <text fg={t().text.base} wrapMode="none">
              <b>Portfolio</b>
            </text>
            <Chip theme={t()} label="Holdings" on={props.view === "holdings"} onClick={() => props.onView("holdings")} />
            <Chip theme={t()} label="Record" on={props.view === "record"} onClick={() => props.onView("record")} />
          </box>
          <Show
            when={props.view === "holdings"}
            fallback={
              <text fg={t().text.muted} wrapMode="none">
                paper and live together
              </text>
            }
          >
            <box flexDirection="row" gap={1}>
              <Chip theme={t()} label="Paper" on={props.account === "paper"} onClick={() => props.onAccount("paper")} />
              <Chip
                theme={t()}
                label="Live"
                on={props.account === "live"}
                onClick={() => props.onAccount("live")}
              />
            </box>
          </Show>
        </box>
        <box height={1} />
        <Switch>
          <Match when={props.view === "holdings" && props.account === "live"}>
            <Show when={props.live} fallback={<Muted theme={t()} text={waiting("Reading your Polymarket account…")} />}>
              {(l) => <LiveView theme={t()} data={l()} width={inner()} actions={props.wallet} />}
            </Show>
          </Match>
          <Match when={props.view === "holdings"}>
            <Show when={props.holdings} fallback={<Muted theme={t()} text={waiting("Loading…")} />}>
              {(h) => <Holdings theme={t()} data={h()} width={inner()} filter={filter()} onFilter={setFilter} cancelOrder={props.cancelOrder} />}
            </Show>
          </Match>
          <Match when={props.view === "record"}>
            <Show when={props.record} fallback={<Muted theme={t()} text={waiting("Loading…")} />}>
              {(r) => <Record theme={t()} data={r()} width={inner()} />}
            </Show>
          </Match>
        </Switch>
        <Show when={props.view === "holdings" && props.account === "paper"}>
          <box flexDirection="row" gap={2} paddingTop={1} paddingBottom={1} flexShrink={0}>
            <Clickable theme={t()} onClick={props.tradeLive}>
              <text fg={t().text.base} bg={t().background.raised.high} wrapMode="none">
                {" Trade live "}
              </text>
            </Clickable>
            <text fg={t().text.muted} wrapMode="none">
              add a wallet to trade with real money
            </text>
          </box>
        </Show>
      </box>
      <Show when={props.wide}>{props.panel}</Show>
    </box>
  )
}

function Holdings(props: { theme: Theme; data: HoldingsData; width: number; filter: string; onFilter: (v: string) => void; cancelOrder: (id: number) => void }) {
  const t = () => props.theme
  const quarter = () => Math.floor(props.width / 4)
  const cols = () => {
    const w = props.width
    return { market: Math.floor(w * 0.32), holding: Math.floor(w * 0.24), now: 8, pnl: 10, thesis: Math.max(10, w - Math.floor(w * 0.32) - Math.floor(w * 0.24) - 18) }
  }
  const rows = () => {
    const words = props.filter.toLowerCase().split(/\s+/).filter(Boolean)
    return props.data.rows.filter((r) => words.every((w) => `${r.question} ${r.ticker ?? ""} ${r.thesis ?? ""}`.toLowerCase().includes(w)))
  }
  const markets = () => {
    const words = props.filter.toLowerCase().split(/\s+/).filter(Boolean)
    return props.data.markets.filter((m) => words.every((w) => `${m.question} ${m.ticker ?? ""}`.toLowerCase().includes(w)))
  }
  const pnlCols = () => ({ status: 16, money: 12, market: Math.max(16, props.width - 16 - 36) })
  const limit = (label: string, used: number, limitValue: number, title: string) => (
    <box flexDirection="row" justifyContent="space-between">
      <text fg={t().text.muted} wrapMode="none">
        {clip(title ? `${label}, ${title}` : label, props.width - 16)}
      </text>
      <text fg={t().text.base} wrapMode="none">
        {`${pct(used)} of ${pct(limitValue)}`}
      </text>
    </box>
  )
  return (
    <box flexDirection="column" flexGrow={1} minHeight={0}>
      <box flexDirection="row" flexShrink={0}>
        <Stat theme={t()} width={quarter()} label="Value" value={<b>{dollars(props.data.value)}</b>} />
        <Stat theme={t()} width={quarter()} label="Cash" value={dollars(props.data.cash)} />
        <Stat theme={t()} width={quarter()} label="P&L today" value={<Money theme={t()} value={props.data.today} />} />
        <Stat
          theme={t()}
          width={quarter()}
          label="P&L since start"
          value={<Money theme={t()} value={props.data.sinceStart} />}
          notes={[`${signed(props.data.open)} open`, `${signed(props.data.realised)} realised`]}
        />
      </box>
      <box border={["top"]} borderColor={t().border.base} marginTop={1} flexDirection="column" flexShrink={0}>
        <text fg={t().text.muted} wrapMode="none">
          LIMITS
        </text>
        {limit("Largest event", props.data.limits.event.used, props.data.limits.event.limit, props.data.limits.event.title)}
        {limit("Largest cluster", props.data.limits.cluster.used, props.data.limits.cluster.limit, props.data.limits.cluster.title)}
        <box flexDirection="row" justifyContent="space-between">
          <text fg={t().text.muted} wrapMode="none">
            Loss today
          </text>
          <text fg={t().text.base} wrapMode="none">
            {props.data.limits.dayLoss.used < 0.0005 ? `none, limit ${pct(props.data.limits.dayLoss.limit)}` : `${pct(props.data.limits.dayLoss.used)} of ${pct(props.data.limits.dayLoss.limit)}`}
          </text>
        </box>
      </box>
      <box border={["top"]} borderColor={t().border.base} marginTop={1} flexDirection="row" justifyContent="space-between" flexShrink={0}>
        <text fg={t().text.muted} wrapMode="none">
          POSITIONS AND ORDERS
        </text>
        <box border borderColor={t().border.base} width={30} paddingLeft={1}>
          <input
            placeholder="Filter…"
            value={props.filter}
            onInput={(v: string) => props.onFilter(v)}
            textColor={t().text.base}
            focusedTextColor={t().text.base}
            placeholderColor={t().text.faint}
            cursorColor={t().text.base}
          />
        </box>
      </box>
      <box flexDirection="row" flexShrink={0}>
        <For each={[["Market", cols().market], ["Holding", cols().holding], ["Now", cols().now], ["P&L", cols().pnl], ["Thesis", cols().thesis]] as const}>
          {([label, width]) => (
            <text fg={t().text.muted} wrapMode="none" width={width}>
              {label}
            </text>
          )}
        </For>
      </box>
      <scrollbox flexGrow={1} minHeight={0} scrollbarOptions={{ visible: false }}>
        <For each={rows()} fallback={<Muted theme={t()} text="No positions or orders yet." />}>
          {(row) => (
            <box flexDirection="row" border={["top"]} borderColor={t().border.base} paddingBottom={1}>
              <text fg={t().text.link} wrapMode="word" width={cols().market} paddingRight={2}>
                {row.question}
              </text>
              <box flexDirection="column" width={cols().holding} paddingRight={2}>
                <text fg={t().text.base} wrapMode="none">
                  {row.kind === "order"
                    ? `${row.action === "buy" ? "Buy" : "Sell"} ${round(row.shares)} ${row.side ?? ""} @ ${cents(row.limitPrice)}`
                    : `${round(row.shares)} ${row.side ?? ""} @ ${cents(row.avgCost)}`}
                </text>
                <Show when={row.kind === "order"}>
                  <text fg={t().text.muted} wrapMode="none">
                    resting order
                  </text>
                </Show>
              </box>
              <text fg={t().text.base} wrapMode="none" width={cols().now}>
                {cents(row.now)}
              </text>
              <box width={cols().pnl}>
                <Show
                  when={row.kind === "order"}
                  fallback={
                    <text wrapMode="none">
                      <Money theme={t()} value={row.kind === "position" ? row.pnl : undefined} />
                    </text>
                  }
                >
                  <Clickable theme={t()} onClick={() => row.kind === "order" && props.cancelOrder(row.id)}>
                    <text fg={t().text.link} wrapMode="none">
                      cancel
                    </text>
                  </Clickable>
                </Show>
              </box>
              <text fg={row.thesis ? t().text.base : t().text.muted} wrapMode="word" width={cols().thesis}>
                {row.thesis ?? "none"}
              </text>
            </box>
          )}
        </For>
        <box border={["top"]} borderColor={t().border.base} marginTop={1} flexShrink={0}>
          <text fg={t().text.muted} wrapMode="none">
            P&L BY MARKET
          </text>
        </box>
        <box flexDirection="row" flexShrink={0}>
          <For each={[["Market", pnlCols().market], ["Status", pnlCols().status], ["Open", pnlCols().money], ["Realised", pnlCols().money], ["Total", pnlCols().money]] as const}>
            {([label, width]) => (
              <text fg={t().text.muted} wrapMode="none" width={width}>
                {label}
              </text>
            )}
          </For>
        </box>
        <For each={markets()} fallback={<Muted theme={t()} text="No trades yet." />}>
          {(market) => (
            <box flexDirection="row" border={["top"]} borderColor={t().border.base} paddingBottom={1}>
              <box width={pnlCols().market} paddingRight={3}>
                <text wrapMode="word">
                  <span style={{ fg: t().text.link }}>{market.question}</span>
                  <span style={{ fg: t().text.muted }}>{market.side ? ` · ${market.side}` : ""}</span>
                </text>
              </box>
              <text fg={market.status === "held" ? t().text.base : t().text.muted} wrapMode="none" width={pnlCols().status}>
                {market.status === "resolved" ? `resolved · ${market.payout === 1 ? "won" : "lost"}` : market.status}
              </text>
              <text wrapMode="none" width={pnlCols().money}>
                <Show when={market.status === "held"} fallback={<span style={{ fg: t().text.muted }}>—</span>}>
                  <Show when={market.open !== undefined} fallback={<span style={{ fg: t().text.muted }}>no price</span>}>
                    <Money theme={t()} value={market.open} />
                  </Show>
                </Show>
              </text>
              <text wrapMode="none" width={pnlCols().money}>
                <Money theme={t()} value={market.realised} />
              </text>
              <text wrapMode="none" width={pnlCols().money}>
                <b>
                  <Money theme={t()} value={market.total} />
                </b>
              </text>
            </box>
          )}
        </For>
        <Show when={props.data.markets.length > 0}>
          <box flexDirection="row" border={["top"]} borderColor={t().border.base}>
            <text fg={t().text.base} wrapMode="none" width={pnlCols().market + pnlCols().status}>
              <b>All markets</b>
            </text>
            <text wrapMode="none" width={pnlCols().money}>
              <Money theme={t()} value={props.data.open} />
            </text>
            <text wrapMode="none" width={pnlCols().money}>
              <Money theme={t()} value={props.data.realised} />
            </text>
            <text wrapMode="none" width={pnlCols().money}>
              <b>
                <Money theme={t()} value={props.data.sinceStart} />
              </b>
            </text>
          </box>
        </Show>
      </scrollbox>
    </box>
  )
}

function Record(props: { theme: Theme; data: RecordData; width: number }) {
  const t = () => props.theme
  const f = () => props.data.forecast
  return (
    <scrollbox flexGrow={1} minHeight={0} scrollbarOptions={{ visible: false }}>
      <box flexDirection="column">
        <text fg={t().text.muted} wrapMode="none">
          THE FORECAST
        </text>
        <Show
          when={f().resolved > 0}
          fallback={<Muted theme={t()} text="No forecast has resolved yet. The record fills in as markets resolve." />}
        >
          <text fg={t().text.base} wrapMode="word">
            <b>{`Better than the market on ${f().beatMarket.better} of ${f().beatMarket.of} resolved markets`}</b>
          </text>
          <Muted
            theme={t()}
            text={[
              f().brier !== undefined && f().marketBrier !== undefined
                ? `Brier ${f().brier!.toFixed(2)} against the market's ${f().marketBrier!.toFixed(2)} at the same moments.`
                : "",
              f().enough ? "" : `${f().resolved} is too few to tell yet; it means more after 20.`,
            ]
              .filter(Boolean)
              .join(" ")}
          />
          <box height={1} />
          <text fg={t().text.muted} wrapMode="none">
            {`${pad("Said about", 22)}${pad("Forecasts", 18)}Happened`}
          </text>
          <For each={f().bands}>
            {(band) => (
              <text fg={t().text.base} wrapMode="none">
                {`${pad(`${Math.round(band.from * 100)}–${Math.round(band.to * 100) - 1}%`, 22)}${pad(String(band.count), 18)}${band.happened}`}
              </text>
            )}
          </For>
          <Muted theme={t()} text="A forecast under 50% counts from the other side: 30% Yes is 70% No." />
          <Show when={f().overrides.resolved > 0}>
            <text fg={t().text.base} wrapMode="word">
              {`Your changes to the desk's number: ${f().overrides.resolved} resolved, better than the desk's on ${f().overrides.betterThanDesk}.`}
            </text>
          </Show>
        </Show>
        <box border={["top"]} borderColor={t().border.base} marginTop={1} flexDirection="column">
          <text fg={t().text.muted} wrapMode="none">
            YOUR DECISIONS
          </text>
          <Show when={props.data.entries.of > 0} fallback={<Muted theme={t()} text="No entries yet." />}>
            <text fg={t().text.base} wrapMode="word">
              <b>{`The price moved your way after ${props.data.entries.movedYourWay} of ${props.data.entries.of} entries`}</b>
            </text>
            <Muted
              theme={t()}
              text={`Price a week later against the price you paid${props.data.entries.young ? ` (now, for the ${props.data.entries.young} younger than a week)` : ""}. It shows skill sooner than outcomes do.`}
            />
          </Show>
        </box>
        <box border={["top"]} borderColor={t().border.base} marginTop={1} flexDirection="column">
          <box flexDirection="row" justifyContent="space-between">
            <text fg={t().text.muted} wrapMode="none">
              RESOLVED THESES
            </text>
            <text fg={t().text.muted} wrapMode="none">
              {`${props.data.theses.resolved.length} of ${props.data.theses.of}`}
            </text>
          </box>
          <For each={props.data.theses.resolved} fallback={<Muted theme={t()} text="No thesis has resolved yet." />}>
            {(thesis) => (
              <box flexDirection="column" border={["top"]} borderColor={t().border.base}>
                <box flexDirection="row" justifyContent="space-between">
                  <text fg={t().text.base} wrapMode="none">
                    <b>{thesis.title}</b>
                  </text>
                  <text wrapMode="none">
                    <Money theme={t()} value={thesis.pnl} />
                  </text>
                </box>
                <text wrapMode="word">
                  <span style={{ fg: thesis.outcome === "right" ? t().text.feedback.success.base : t().text.feedback.error.base }}>{thesis.outcome}</span>
                  <span style={{ fg: t().text.muted }}>
                    {` · ${thesis.held ? "held to resolution" : `closed ${thesis.closedAt ? shortDate(thesis.closedAt) : ""}`} · ${thesis.killTriggeredAt ? `wrong if triggered ${shortDate(thesis.killTriggeredAt)}` : "wrong if never triggered"}`}
                  </span>
                </text>
              </box>
            )}
          </For>
        </box>
      </box>
    </scrollbox>
  )
}

function Stat(props: { theme: Theme; width: number; label: string; value: JSX.Element; notes?: string[] }) {
  return (
    <box flexDirection="column" width={props.width}>
      <text fg={props.theme.text.muted} wrapMode="none">
        {props.label}
      </text>
      <text fg={props.theme.text.base} wrapMode="none">
        {props.value}
      </text>
      <For each={props.notes ?? []}>
        {(note) => (
          <text fg={props.theme.text.muted} wrapMode="none">
            {clip(note, props.width - 1)}
          </text>
        )}
      </For>
    </box>
  )
}

function Chip(props: { theme: Theme; label: string; on: boolean; onClick: () => void }) {
  return (
    <Clickable theme={props.theme} onClick={props.onClick}>
      <text fg={props.on ? props.theme.text.base : props.theme.text.muted} bg={props.on ? props.theme.background.raised.high : undefined} wrapMode="none">
        {` ${props.label} `}
      </text>
    </Clickable>
  )
}

const signed = (n: number) => `${n >= 0 ? "+" : "−"}$${Math.abs(n).toFixed(2)}`
const pct = (n: number) => `${(n * 100).toFixed(1).replace(/\.0$/, "")}%`

export { Rule }
