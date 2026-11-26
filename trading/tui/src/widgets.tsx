import {
  asOf,
  blockArea,
  cents,
  points,
  price,
  shares,
  signedUsd,
  timeTicks,
  usd,
  type AccountData,
  type AliasData,
  type EventData,
  type EvidenceData,
  type ForecastData,
  type RecordData,
  type ThesisCardData,
  type ThesisListData,
  type ViewData,
  type BookData,
  type ChartData,
  type MarketData,
  type PortfolioData,
  type Result,
  type SearchData,
  type EventCardData,
  type ExploredData,
  type MapData,
  type OrderData,
  type PaperData,
  type RiskData,
} from "@aryabhata/functions"
import type { ResolvedTheme } from "@opencode/theme/tui"
import type { RGBA } from "@opentui/core"
import { createSignal, For, Match, Show, Switch } from "solid-js"
import { OrderWidget, PaperWidget, RiskWidget } from "./paper"
import { EventCardWidget, ExploredWidget, GroupListWidget, MapWidget } from "./research"
import {
  EventWidget,
  EvidenceWidget,
  ForecastWidget,
  RecordWidget,
  ThesisListWidget,
  ThesisWidget,
  ViewWidget,
} from "./views"

/** What a widget can ask the panel to do: open a market, or rerun with other arguments. */
export interface Actions {
  run(name: string, input?: string): void
}

type Props<Data> = { data: Data; width: number; height: number; theme: ResolvedTheme; act: Actions }

export const RANGES = ["1d", "1w", "1m", "all"] as const

/**
 * One widget per function, drawn from the data the server returned. Rows and
 * buttons are clickable; every widget shows the time its numbers were true.
 */
export function Widget(props: { result: Result; width: number; height: number; theme: ResolvedTheme; act: Actions }) {
  const common = () => ({ width: props.width, height: props.height, theme: props.theme, act: props.act })
  return (
    <Switch fallback={<text fg={props.theme.text.muted}>{props.result.text}</text>}>
      <Match when={props.result.fn === "search"}>
        <GroupListWidget data={props.result.data as SearchData} {...common()} />
      </Match>
      <Match when={props.result.fn === "event"}>
        <EventCardWidget data={props.result.data as EventCardData} {...common()} />
      </Match>
      <Match when={props.result.fn === "buy" || props.result.fn === "sell"}>
        <OrderWidget data={props.result.data as OrderData} {...common()} />
      </Match>
      <Match when={props.result.fn === "paper"}>
        <PaperWidget data={props.result.data as PaperData} {...common()} />
      </Match>
      <Match when={props.result.fn === "risk"}>
        <RiskWidget data={props.result.data as RiskData} {...common()} />
      </Match>
      <Match when={props.result.fn === "map"}>
        <MapWidget data={props.result.data as MapData} {...common()} />
      </Match>
      <Match when={props.result.fn === "explored"}>
        <ExploredWidget data={props.result.data as ExploredData} {...common()} />
      </Match>
      <Match when={props.result.fn === "market"}>
        <MarketWidget data={props.result.data as MarketData} {...common()} />
      </Match>
      <Match when={props.result.fn === "chart"}>
        <ChartWidget data={props.result.data as ChartData} {...common()} />
      </Match>
      <Match when={props.result.fn === "book"}>
        <BookWidget data={props.result.data as BookData} {...common()} />
      </Match>
      <Match when={props.result.fn === "portfolio"}>
        <PortfolioWidget data={props.result.data as PortfolioData} {...common()} />
      </Match>
      <Match when={props.result.fn === "view"}>
        <ViewWidget data={props.result.data as ViewData} {...common()} />
      </Match>
      <Match when={props.result.fn === "forecast"}>
        <ForecastWidget data={props.result.data as ForecastData} {...common()} />
      </Match>
      <Match when={(props.result.fn === "thesis" || props.result.fn === "claim") && "claims" in (props.result.data as object)}>
        <ThesisWidget data={props.result.data as ThesisCardData} {...common()} />
      </Match>
      <Match when={props.result.fn === "thesis" && "theses" in (props.result.data as object)}>
        <ThesisListWidget data={props.result.data as ThesisListData} {...common()} />
      </Match>
      <Match when={props.result.fn === "evidence"}>
        <EvidenceWidget data={props.result.data as EvidenceData} {...common()} />
      </Match>
      <Match when={props.result.fn === "custom"}>
        <EventWidget data={props.result.data as EventData} {...common()} />
      </Match>
      <Match when={props.result.fn === "record"}>
        <RecordWidget data={props.result.data as RecordData} {...common()} />
      </Match>
      <Match when={props.result.fn === "account"}>
        <AccountWidget data={props.result.data as AccountData} theme={props.theme} />
      </Match>
      <Match when={props.result.fn === "alias"}>
        <AliasWidget data={props.result.data as AliasData} theme={props.theme} />
      </Match>
    </Switch>
  )
}

export function Stamp(props: { when?: string; source?: string; theme: ResolvedTheme }) {
  return (
    <text fg={props.theme.text.faint} wrapMode="none">
      {props.when ? `as of ${asOf(props.when)}` : "as of now"}
      {props.source ? ` · ${props.source.replace(/^polymarket:/, "Polymarket ")}` : ""}
    </text>
  )
}

/** A row that highlights under the mouse and runs `onClick`. */
export function Clickable(props: { onClick: () => void; theme: ResolvedTheme; children: any }) {
  const [hover, setHover] = createSignal(false)
  return (
    <box
      flexDirection="row"
      backgroundColor={hover() ? props.theme.background.raised.high : undefined}
      onMouseOver={() => setHover(true)}
      onMouseOut={() => setHover(false)}
      onMouseUp={() => props.onClick()}
    >
      {props.children}
    </box>
  )
}

export function MarketWidget(props: Props<MarketData>) {
  const label = (text: string) => <span style={{ fg: props.theme.text.muted }}>{pad(text, 10)}</span>
  return (
    <box flexDirection="column">
      <Stamp when={props.data.quote.asOf} source={props.data.quote.source} theme={props.theme} />
      <text fg={props.theme.text.base}>
        <b>{props.data.question}</b>
      </text>
      <Show when={props.data.group}>
        {(group) => (
          <Clickable theme={props.theme} onClick={() => props.act.run("event", group().id)}>
            <text fg={props.theme.text.muted} wrapMode="none">
              {clip(`Part of “${group().title}” · all ${group().count} markets ›`, props.width)}
            </text>
          </Clickable>
        )}
      </Show>
      <box height={1} />
      <text fg={props.theme.text.base} wrapMode="none">
        {label(props.data.outcome ?? "price")}
        <b>{price(props.data.quote.mid)}</b>
        <span style={{ fg: props.theme.text.muted }}>{`   bid ${price(props.data.quote.bid)} · ask ${price(props.data.quote.ask)}`}</span>
      </text>
      <Show when={props.data.siblings.length > 1}>
        <For each={props.data.siblings.filter((s) => s.ticker !== props.data.ticker)}>
          {(sibling) => (
            <Clickable theme={props.theme} onClick={() => props.act.run("market", sibling.ticker)}>
              <text fg={props.theme.text.base} wrapMode="none">
                {label(sibling.outcome ?? sibling.ticker)}
                {price(sibling.mid)}
              </text>
            </Clickable>
          )}
        </For>
      </Show>
      <box flexDirection="row" gap={2} paddingTop={1}>
        <For each={[props.data, ...props.data.siblings.filter((s) => s.ticker !== props.data.ticker)].slice(0, 2)}>
          {(side) => (
            <Clickable theme={props.theme} onClick={() => props.act.run("buy", side.ticker)}>
              <text fg={props.theme.text.base} bg={props.theme.background.raised.high} wrapMode="none">
                {` Buy ${side.outcome ?? side.ticker} `}
              </text>
            </Clickable>
          )}
        </For>
        <text fg={props.theme.text.faint} wrapMode="none">
          on paper
        </text>
      </box>
      <box height={1} />
      <text fg={props.theme.text.base} wrapMode="none">
        {label("ends")}
        {props.data.endDate ? formatDay(endOfDay(props.data.endDate), true) : "—"}
      </text>
      <Show when={props.data.fees}>
        <text fg={props.theme.text.base} wrapMode="none">
          {label("fees")}
          {props.data.fees}
        </text>
      </Show>
      <text fg={props.theme.text.base} wrapMode="none">
        {label("ticker")}
        {props.data.ticker}
      </text>
      <Show when={props.data.notes}>
        <box height={1} />
        <text fg={props.theme.text.muted}>Notes</text>
        <text fg={props.theme.text.base}>{clip(props.data.notes!, Math.max(120, 4 * props.width))}</text>
      </Show>
      <box height={1} />
      <text fg={props.theme.text.muted}>How it resolves</text>
      <text fg={props.theme.text.base}>{clip(props.data.rules.replace(/\n{2,}/g, "\n"), Math.max(200, (props.height - 14) * props.width))}</text>
    </box>
  )
}

export function ChartWidget(props: Props<ChartData> & { forecast?: number }) {
  const axis = 7
  const values = () => props.data.points.map((p) => p.p)
  const start = () => props.data.from?.p ?? props.data.open
  const change = () => (start() !== undefined && props.data.last !== undefined ? props.data.last - start()! : 0)
  const color = (): RGBA =>
    change() > 0 ? props.theme.text.feedback.success.base : change() < 0 ? props.theme.text.feedback.error.base : props.theme.text.base
  const plotWidth = () => Math.max(10, props.width - axis - 1)
  const plotHeight = () => Math.max(6, props.height - 7)
  // Pad the range so the line never sits on the frame.
  const bounds = () => {
    const low = Math.min(props.data.low ?? 0, props.forecast ?? 1)
    const high = Math.max(props.data.high ?? 1, props.forecast ?? 0)
    const pad = Math.max((high - low) * 0.1, 0.005)
    return { min: Math.max(0, low - pad), max: Math.min(1, high + pad) }
  }
  const rows = () => blockArea(values(), plotWidth(), plotHeight(), bounds())
  // The row the forecast falls on, drawn as a dotted line across the chart.
  const forecastRow = () => {
    if (props.forecast === undefined) return -1
    const fraction = (bounds().max - props.forecast) / Math.max(bounds().max - bounds().min, 1e-9)
    return Math.min(rows().length - 1, Math.max(0, Math.round(fraction * (rows().length - 1))))
  }
  const yLabel = (index: number) => {
    const last = rows().length - 1
    if (index === forecastRow()) return pad(`${Math.round(props.forecast! * 100)}%`, axis - 1, true)
    if (index !== 0 && index !== last && index !== Math.round(last / 2)) return " ".repeat(axis - 1)
    const fraction = index / Math.max(last, 1)
    return pad(price(bounds().max - fraction * (bounds().max - bounds().min)), axis - 1, true)
  }
  const ticks = () =>
    timeTicks(
      props.data.points.map((p) => new Date(p.t)),
      plotWidth(),
      Math.max(2, Math.min(5, Math.floor(plotWidth() / 14))),
      (date) => (props.data.range === "1d" ? formatTime(date) : formatDay(date.toISOString())),
    )
  return (
    <box flexDirection="column">
      <text fg={props.theme.text.base} wrapMode="word">
        <b>{price(props.data.last)}</b>
        <span style={{ fg: color() }}>{`  ${points(change())}`}</span>
        <span style={{ fg: props.theme.text.muted }}>{`  over ${props.data.range}   high ${price(props.data.high)} · low ${price(props.data.low)}`}</span>
      </text>
      <box flexDirection="row" gap={1}>
        <For each={RANGES}>
          {(range) => (
            <Clickable theme={props.theme} onClick={() => props.act.run("chart", range)}>
              <text
                fg={range === props.data.range ? props.theme.background.base : props.theme.text.muted}
                bg={range === props.data.range ? props.theme.text.base : undefined}
                wrapMode="none"
              >
                {` ${range.toUpperCase()} `}
              </text>
            </Clickable>
          )}
        </For>
      </box>
      <Show when={values().length > 0} fallback={<text fg={props.theme.text.muted}>No trades in this range.</text>}>
        <For each={rows()}>
          {(row, index) => (
            <text wrapMode="none">
              <span style={{ fg: index() === forecastRow() ? props.theme.text.feedback.info.base : props.theme.text.faint }}>{`${yLabel(index())} `}</span>
              <Show when={index() === forecastRow()} fallback={<span style={{ fg: color() }}>{row}</span>}>
                <span style={{ fg: props.theme.text.feedback.info.base }}>{"┄".repeat([...row].length)}</span>
              </Show>
            </text>
          )}
        </For>
        <text fg={props.theme.text.faint} wrapMode="none">
          {`${" ".repeat(axis)}${ticks()}`}
        </text>
        <Show when={props.forecast !== undefined}>
          <text fg={props.theme.text.faint}>┄ latest forecast</text>
        </Show>
        <Show when={props.data.from}>
          {(from) => (
            <text fg={props.theme.text.faint} wrapMode="word">
              {`The opening ${price(props.data.open)} may be a new market's placeholder. Move measured from ${price(from().p)}, ${asOf(from().t)}.`}
            </text>
          )}
        </Show>
      </Show>
      <Stamp when={props.data.asOf} source="polymarket:clob/prices-history" theme={props.theme} />
    </box>
  )
}

export function BookWidget(props: Props<BookData>) {
  const levels = () => Math.max(3, Math.min(10, Math.floor((props.height - 8) / 2)))
  const asks = () => props.data.asks.slice(0, levels())
  const bids = () => props.data.bids.slice(0, levels())
  const maxSize = () => Math.max(1, ...asks().map((l) => l.size), ...bids().map((l) => l.size))
  const barWidth = () => Math.max(4, props.width - 22)
  const bar = (size: number) => "█".repeat(Math.max(1, Math.round((size / maxSize()) * barWidth())))
  const row = (level: { price: number; size: number }, color: RGBA) => (
    <text wrapMode="none">
      <span style={{ fg: props.theme.text.base }}>{`${pad(price(level.price), 7, true)} ${pad(shares(Math.round(level.size)), 10, true)} `}</span>
      <span style={{ fg: color }}>{bar(level.size)}</span>
    </text>
  )
  return (
    <box flexDirection="column">
      <text fg={props.theme.text.faint} wrapMode="none">
        {`${pad("price", 7, true)} ${pad("shares", 10, true)}`}
      </text>
      <For each={asks().toReversed()}>{(level) => row(level, props.theme.text.feedback.error.base)}</For>
      <text fg={props.theme.text.muted} wrapMode="none">
        {`${pad(price(props.data.mid), 7, true)}  mid · spread ${cents(props.data.spread)}`}
      </text>
      <For each={bids()}>{(level) => row(level, props.theme.text.feedback.success.base)}</For>
      <box height={1} />
      <Show
        when={props.data.size}
        fallback={<text fg={props.theme.text.faint}>Price a fill: /book 1000</text>}
      >
        <text fg={props.theme.text.base} wrapMode="none">
          {fillLine("Buy ", props.data.size!, props.data.buy, props.data.mid)}
        </text>
        <text fg={props.theme.text.base} wrapMode="none">
          {fillLine("Sell", props.data.size!, props.data.sell, props.data.mid)}
        </text>
      </Show>
      <Stamp when={props.data.asOf} source={props.data.source} theme={props.theme} />
    </box>
  )
}

export function PortfolioWidget(props: Props<PortfolioData>) {
  const open = () => props.data.rows.filter((r) => r.status !== "resolved")
  const settled = () => props.data.rows.filter((r) => r.status === "resolved")
  // Fixed columns take 46 cells: size 9, avg→now 13, value 9, P&L 9, and their gaps.
  const nameWidth = () => Math.max(12, props.width - 46)
  const pnlColor = (value?: number) =>
    value === undefined || value === 0
      ? props.theme.text.base
      : value > 0
        ? props.theme.text.feedback.success.base
        : props.theme.text.feedback.error.base
  const header = () => (
    <text fg={props.theme.text.faint} wrapMode="none">
      {`${pad("market", nameWidth())} ${pad("size", 9, true)} ${pad("avg→now", 13, true)} ${pad("value", 9, true)} ${pad("P&L", 9, true)}`}
    </text>
  )
  const line = (row: PortfolioData["rows"][number]) => (
    <Clickable theme={props.theme} onClick={() => props.act.run("market", row.ticker)}>
      <text wrapMode="none">
        <span style={{ fg: props.theme.text.base }}>
          {`${pad(row.name, nameWidth())} ${pad(shares(Math.round(row.size)), 9, true)} ${pad(`${price(row.avgEntry)}→${price(row.mark)}`, 13, true)} ${pad(usd(row.valueUsd), 9, true)} `}
        </span>
        <span style={{ fg: pnlColor(row.pnlUsd) }}>{pad(signedUsd(row.pnlUsd), 9, true)}</span>
      </text>
    </Clickable>
  )
  return (
    <box flexDirection="column">
      <Show
        when={props.data.accounts > 0}
        fallback={<text fg={props.theme.text.muted}>No accounts yet. Add a wallet by address: /account add 0x…</text>}
      >
        <text wrapMode="none">
          <b>
            <span style={{ fg: props.theme.text.base }}>{usd(props.data.totalValueUsd)}</span>
          </b>
          <span style={{ fg: pnlColor(props.data.totalPnlUsd) }}>{`  ${signedUsd(props.data.totalPnlUsd)}`}</span>
          <span style={{ fg: props.theme.text.muted }}>{`  unrealized · ${open().length} open`}</span>
        </text>
        <box height={1} />
        <Show when={open().length > 0} fallback={<text fg={props.theme.text.muted}>No open positions.</text>}>
          {header()}
          <For each={open()}>{line}</For>
        </Show>
        <Show when={settled().length > 0}>
          <box height={1} />
          <text fg={props.theme.text.muted}>{`Settled, not yet redeemed (${settled().length})`}</text>
          <For each={settled()}>{line}</For>
        </Show>
      </Show>
      <box height={1} />
      <Stamp when={props.data.asOf} source="polymarket:data/positions" theme={props.theme} />
    </box>
  )
}

export function AccountWidget(props: { data: AccountData; theme: ResolvedTheme }) {
  return (
    <box flexDirection="column">
      <Show when={props.data.changed}>
        <text fg={props.theme.text.base}>{`Account ${props.data.changed}`}</text>
        <box height={1} />
      </Show>
      <Show
        when={props.data.accounts.length > 0}
        fallback={<text fg={props.theme.text.muted}>No accounts. Add a wallet by address: /account add 0x… [name]</text>}
      >
        <For each={props.data.accounts}>
          {(account) => (
            <text fg={props.theme.text.base} wrapMode="none">
              {`${account.label ? `${account.label}  ` : ""}${account.ref}`}
              <span style={{ fg: props.theme.text.faint }}>{`  ${account.venue}`}</span>
            </text>
          )}
        </For>
        <box height={1} />
        <text fg={props.theme.text.faint}>Read-only: positions are read by address, no keys.</text>
      </Show>
    </box>
  )
}

export function AliasWidget(props: { data: AliasData; theme: ResolvedTheme }) {
  return (
    <box flexDirection="column">
      <Show
        when={props.data.aliases.length > 0}
        fallback={<text fg={props.theme.text.muted}>No names yet. /alias &lt;ticker&gt; &lt;name&gt;</text>}
      >
        <For each={props.data.aliases}>
          {(entry) => (
            <text fg={props.theme.text.base} wrapMode="none">
              {pad(entry.alias, 12)}
              <span style={{ fg: props.theme.text.muted }}>{entry.ticker}</span>
            </text>
          )}
        </For>
      </Show>
    </box>
  )
}

function fillLine(side: string, size: number, fill: BookData["buy"], mid: number | undefined) {
  if (!fill || fill.avgPrice === undefined) return `${side} ${shares(size)}: no liquidity`
  const slip = mid === undefined ? "—" : cents(Math.abs(fill.avgPrice - mid))
  return `${side} ${shares(fill.filled)}${fill.complete ? "" : ` of ${shares(size)}`} at avg ${price(fill.avgPrice)} · slippage ${slip} · ${usd(fill.costUsd)}`
}

export function pad(text: string, width: number, right = false) {
  const clipped = clip(text, width)
  return right ? clipped.padStart(width) : clipped.padEnd(width)
}

export function clip(text: string, width: number) {
  if (width <= 0) return ""
  return text.length <= width ? text : `${text.slice(0, Math.max(0, width - 1))}…`
}

/** Venues end a market at midnight of the next day; show the last trading day instead. */
function endOfDay(iso: string) {
  return new Date(new Date(iso).getTime() - 12 * 3_600_000).toISOString()
}

function formatDay(iso: string, withYear = false) {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" as const } : {}),
    timeZone: "UTC",
  })
}

function formatTime(date: Date) {
  return `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}`
}

export function messageOf(cause: unknown) {
  if (cause instanceof Error) return cause.message
  if (typeof cause === "object" && cause && "message" in cause) return String(cause.message)
  return String(cause)
}
