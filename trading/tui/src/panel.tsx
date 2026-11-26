import type { ChartData, readTab } from "@aryabhata/functions"
import type { Plugin } from "@opencode/plugin/tui"
import type { InputRenderable } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createResource, For, type JSX, Match, on, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import { ChartWidget, Clickable, clip, messageOf, RANGES } from "./widgets"

/**
 * The right panel: five tabs, the same on every screen. In a chat they cover that chat, on home the
 * study's chats, on a thesis page that thesis. Each tab is one filtered list (never one section per
 * market), read in one call from the server; clicking a row opens it in place.
 */

export const TABS = ["markets", "theses", "routes", "evidence", "map"] as const
export type Tab = (typeof TABS)[number]
export type Scope = { sessionID: string } | { sessionIDs: string[] } | { thesisID: string }
type Theme = Plugin.Context["theme"]
type Data = Awaited<ReturnType<typeof readTab>>

const LABEL: Record<Tab, string> = { markets: "Markets", theses: "Theses", routes: "Routes", evidence: "Evidence", map: "Map" }
const PLACEHOLDER: Record<Tab, string> = {
  markets: "Filter markets…",
  theses: "Filter theses…",
  routes: "Filter routes…",
  evidence: "Filter by market, source or word…",
  map: "Filter by market or driver…",
}
const ORDER: Partial<Record<Tab, string>> = { markets: "last discussed", routes: "recent first", evidence: "newest first" }
const EMPTY: Record<Tab, string> = {
  markets: "No markets yet. Markets this chat looks at show up here.",
  theses: "No theses yet. When a chat finds an idea worth keeping, the desk drafts one and you choose Save.",
  routes: "No routes yet. When the desk explores what could happen, each possibility shows up here.",
  evidence: "No evidence yet. Sources the desk files show up here, for and against.",
  map: "No links yet. Causes and effects the desk finds between markets show up here.",
}

export interface PanelActions {
  /** Reads one tab from the server. */
  read: (input: { scope: Scope; tab: Tab; query?: string; filter?: string; open?: string }) => Promise<unknown>
  /** A market's price history, read without changing the chat or its focus. */
  chart: (ticker: string, range: string) => Promise<ChartData>
  /** Opens a web page, such as the market on its venue, in the browser. */
  open: (url: string) => void
  /** Runs a trading command (buy, search, thesis…) as the trader. */
  run: (name: string, input?: string) => void
  /** Sends the desk a message in this chat; absent on home, where there is no chat. */
  ask?: (text: string) => void
  /** Opens a chat, such as a subagent's transcript. */
  openSession: (sessionID: string) => void
  /** Opens a saved thesis's page. */
  openThesis: (id: string) => void
  /** Opens the Find markets dialog; absent on home, where there is no chat to add to. */
  find?: () => void
  cancelOrder: (id: number) => void
}

export function TabsPanel(props: {
  theme: Theme
  width: number
  scope: Scope
  tab: Tab
  onTab: (tab: Tab) => void
  /** Bumped when the server says something changed, so the tab reads again. */
  version: number
  actions: PanelActions
  keymap: Plugin.Context["keymap"]
  /** Whether the panel has keyboard focus; its keys work only then. */
  focused: () => boolean
  /** On a thesis page the Markets tab is the thesis's own view, with its own bottom button. */
  markets?: { view: JSX.Element; action: { label: string; note: string; run: () => void } }
  /** A request from outside to show a tab and open one row in it (a market chosen in Find markets). */
  request?: { tab: Tab; open: string; at: number }
}) {
  const theme = () => props.theme
  const [view, setView] = createStore<Record<Tab, { query: string; filter?: string; open?: string; selected: number; chart?: { eventId: string; range: string } }>>({
    markets: { query: "", selected: 0 },
    theses: { query: "", selected: 0 },
    routes: { query: "", selected: 0 },
    evidence: { query: "", selected: 0 },
    map: { query: "", selected: 0 },
  })
  let filter: InputRenderable | undefined
  createEffect(
    on(
      () => props.request?.at,
      () => {
        const request = props.request
        if (!request) return
        props.onTab(request.tab)
        setView(request.tab, { open: request.open })
      },
    ),
  )
  const current = () => view[props.tab]
  const [data] = createResource(
    () => ({ scope: props.scope, tab: props.tab, query: current().query || undefined, filter: current().filter, open: current().open, version: props.version }),
    (key) => props.actions.read({ scope: key.scope, tab: key.tab, query: key.query, filter: key.filter, open: key.open }) as Promise<Data>,
  )
  const set = (patch: Partial<{ query: string; filter?: string; open?: string; selected: number; chart?: { eventId: string; range: string } }>) => setView(props.tab, patch)
  const toggleOpen = (id: string) => set({ open: current().open === id ? undefined : id })
  const inner = () => Math.max(20, props.width - 4)
  // Right after a tab switch the last read still holds the previous tab's rows: draw only this tab's.
  const fresh = () => {
    // A failed read throws when read; the error is shown in its place.
    if (data.state === "errored") return undefined
    const value = data.latest as { tab?: string; detail?: unknown; rows?: unknown } | undefined
    if (value?.tab !== props.tab) return undefined
    if (props.tab === "markets" && Boolean(current().open) !== ("detail" in value && !("rows" in value))) return undefined
    return value
  }
  const marketDetail = () => {
    const value = fresh()
    return props.tab === "markets" && current().open && value && "detail" in value ? (value as MarketDetailData) : undefined
  }
  const charted = () => (marketDetail()?.detail.ticker && current().chart?.eventId === current().open ? current().chart : undefined)
  const showChart = (range: string) => {
    if (marketDetail()?.detail.ticker) set({ chart: { eventId: current().open!, range } })
  }
  const rows = () => (marketDetail() ? [] : (rowsOf(fresh()) as { id?: number | string; eventId?: string; status?: string; title?: string }[]))
  // Keep the selection on a row that exists when the list changes length.
  createEffect(on(() => rows().length, (length) => current().selected >= length && set({ selected: Math.max(0, length - 1) })))
  /** Enter on a row: open a market, open or save a thesis, or expand a route, evidence item or link. */
  const activate = (index: number) => {
    const row = rows()[index]
    if (!row) return
    set({ selected: index })
    if (props.tab === "markets") return set({ open: row.eventId })
    if (props.tab === "theses")
      return row.status === "forming" ? props.actions.ask?.(`Save the forming thesis "${row.title}" as a thesis.`) : props.actions.openThesis(String(row.id))
    toggleOpen(String(row.id))
  }
  props.keymap.layer(() => ({
    enabled: props.focused,
    commands: [
      { title: "Next tab", group: "Panel", bind: "tab", run: () => props.onTab(TABS[(TABS.indexOf(props.tab) + 1) % TABS.length]!) },
      { title: "Previous tab", group: "Panel", bind: "shift+tab", run: () => props.onTab(TABS[(TABS.indexOf(props.tab) + TABS.length - 1) % TABS.length]!) },
      { title: "Down", group: "Panel", bind: "down", run: () => set({ selected: Math.min(rows().length - 1, current().selected + 1) }) },
      { title: "Up", group: "Panel", bind: "up", run: () => set({ selected: Math.max(0, current().selected - 1) }) },
      { title: "Open", group: "Panel", bind: "return", run: () => activate(current().selected) },
      { title: "Back", group: "Panel", bind: "left", run: () => set(charted() ? { chart: undefined } : { open: undefined }) },
      { title: "Chart", group: "Panel", bind: "c", enabled: () => Boolean(marketDetail()?.detail.ticker), run: () => showChart(charted()?.range ?? "1w") },
      { title: "Open on Polymarket", group: "Panel", bind: "o", enabled: () => Boolean(marketDetail()?.detail.url), run: () => props.actions.open(marketDetail()!.detail.url!) },
      ...RANGES.map((range, index) => ({ title: `Chart ${range}`, group: "Panel", bind: String(index + 1), enabled: () => Boolean(charted()), run: () => showChart(range) })),
      { title: "Filter", group: "Panel", bind: "ctrl+f", run: () => filter?.focus() },
    ],
  }))

  return (
    <box flexDirection="column" paddingLeft={1} paddingRight={1} paddingTop={1} width={props.width} height="100%">
      <box flexDirection="row" gap={1} flexShrink={0}>
        <For each={TABS}>
          {(tab) => (
            <Clickable theme={theme()} onClick={() => props.onTab(tab)}>
              {/* The tab row is a selection control: the selected tab uses the form field's selected state. */}
              <text fg={props.tab === tab ? theme().text.formfield.selected : theme().text.muted} wrapMode="none">
                {props.tab === tab ? <b>{` ${LABEL[tab]} `}</b> : ` ${LABEL[tab]} `}
              </text>
            </Clickable>
          )}
        </For>
      </box>
      <box height={1} flexShrink={0} />
      <Show
        when={marketDetail() || (props.markets && props.tab === "markets" && !current().open)}
        fallback={
          <>
            <box border borderColor={theme().border.base} paddingLeft={1} paddingRight={1} flexShrink={0}>
              <input
                ref={(node: InputRenderable) => (filter = node)}
                placeholder={PLACEHOLDER[props.tab]}
                value={current().query}
                onInput={(value: string) => set({ query: value, open: undefined })}
                textColor={theme().text.base}
                focusedTextColor={theme().text.base}
                placeholderColor={theme().text.faint}
                cursorColor={theme().text.base}
              />
            </box>
            <box flexDirection="row" justifyContent="space-between" paddingTop={1} paddingBottom={1} flexShrink={0}>
              <box flexDirection="row" gap={1}>
                <For each={chips(props.tab, (fresh() as { counts?: Record<string, number> } | undefined)?.counts)}>
                  {(chip) => (
                    <Clickable theme={theme()} onClick={() => set({ filter: chip.filter, open: undefined })}>
                      <text
                        fg={current().filter === chip.filter ? theme().text.base : theme().text.muted}
                        bg={current().filter === chip.filter ? theme().background.raised.high : undefined}
                        wrapMode="none"
                      >
                        {` ${chip.label} `}
                      </text>
                    </Clickable>
                  )}
                </For>
              </box>
              <Show when={ORDER[props.tab]}>
                <text fg={theme().text.faint} wrapMode="none">
                  {ORDER[props.tab]}
                </text>
              </Show>
            </box>
          </>
        }
      >
        <box height={0} />
      </Show>
      {/* A page's own view draws its own rules. */}
      <Show when={!(props.markets && props.tab === "markets" && !current().open)}>
        <Rule theme={theme()} />
      </Show>
      <scrollbox flexGrow={1} minHeight={0} scrollbarOptions={{ visible: false }}>
        <Show when={!(props.markets && props.tab === "markets" && !current().open)} fallback={props.markets?.view}>
        <Show when={fresh()} fallback={<Muted theme={theme()} text={data.state === "errored" ? `Could not read this tab: ${messageOf(data.error)}` : "Loading…"} />}>
          <Switch>
            <Match when={charted() && marketDetail()}>
              {(detail) => (
                <MarketChart
                  theme={theme()}
                  width={inner()}
                  data={detail()}
                  range={charted()!.range}
                  version={props.version}
                  read={props.actions.chart}
                  onRange={showChart}
                  onBack={() => set({ chart: undefined })}
                />
              )}
            </Match>
            <Match when={marketDetail()}>
              {(detail) => (
                <MarketDetail
                  theme={theme()}
                  width={inner()}
                  data={detail()}
                  actions={props.actions}
                  onOpen={(id) => set({ open: id })}
                  onBack={() => set({ open: undefined })}
                  back={"thesisID" in props.scope ? "‹ back to this thesis" : "‹ All markets in this chat"}
                />
              )}
            </Match>
            <Match when={rowsOf(fresh()).length === 0}>
              <Muted theme={theme()} text={current().query || current().filter ? "Nothing matches." : EMPTY[props.tab]} />
            </Match>
            <Match when={props.tab === "markets"}>
              <Markets theme={theme()} width={inner()} data={fresh() as MarketsData} selected={current().selected} onOpen={(id) => set({ open: id })} />
            </Match>
            <Match when={props.tab === "theses"}>
              <Theses theme={theme()} width={inner()} data={fresh() as ThesesData} selected={current().selected} actions={props.actions} />
            </Match>
            <Match when={props.tab === "routes"}>
              <Routes theme={theme()} width={inner()} data={fresh() as RoutesData} selected={current().selected} open={current().open} onToggle={toggleOpen} actions={props.actions} />
            </Match>
            <Match when={props.tab === "evidence"}>
              <Evidence theme={theme()} width={inner()} data={fresh() as EvidenceData} selected={current().selected} open={current().open} onToggle={toggleOpen} />
            </Match>
            <Match when={props.tab === "map"}>
              <MapTab theme={theme()} width={inner()} data={fresh() as MapData} selected={current().selected} open={current().open} onToggle={toggleOpen} />
            </Match>
          </Switch>
        </Show>
        </Show>
      </scrollbox>
      <Bottom
        theme={theme()}
        tab={props.tab}
        detail={Boolean(marketDetail())}
        data={marketDetail()}
        onChart={charted() ? undefined : () => showChart("1w")}
        actions={props.actions}
        override={props.tab === "markets" && !current().open ? props.markets?.action : undefined}
      />
    </box>
  )
}

// ----- markets -----

type MarketsData = { counts: Record<string, number>; rows: MarketRow[] }
type MarketRow = { eventId: string; ticker: string; question: string; yes?: number; move?: number; holds: boolean; orderOpen: boolean; event?: string; map?: number; desk?: number; own?: number; belief?: "yes" | "no" }
type MarketDetailData = {
  detail: {
    eventId: string
    ticker?: string
    question: string
    url?: string
    ends?: string
    outcomes: { id: string; outcome?: string; price?: number }[]
    move?: number
    forecast?: { probability: number; own?: number; belief?: "yes" | "no"; by: "trader" | "desk" }
    positions: { ticker: string; shares: number; avgCost: number; pnl?: number }[]
    orders: { id: number; side: string; shares: number; limitPrice: number; ticker?: string }[]
    cases?: { cases: { case: string; resolves: "yes" | "no" }[]; clause?: string }
    /** The map's probability and its three biggest reasons, in log-odds. */
    belief?: { q: number; desk?: number; contributions: { label: string; value: number; via: string[] }[] }
    others?: { title: string; markets: { eventId: string; label: string; yes?: number; holds: boolean }[] }
    rules: string
  }
}

const percent = (p: number) => `${Math.round(p * 100)}%`

function Markets(props: { theme: Theme; width: number; data: MarketsData; selected: number; onOpen: (eventId: string) => void }) {
  return (
    <For each={props.data.rows}>
      {(row, index) => (
        <Item theme={props.theme} first={index() === 0} selected={props.selected === index()} onClick={() => props.onOpen(row.eventId)}>
          <text fg={props.theme.text.base} wrapMode="word">
            <b>{row.question}</b>
          </text>
          <text wrapMode="word">
            <span style={{ fg: props.theme.text.muted }}>Yes </span>
            <span style={{ fg: props.theme.text.base }}>
              <b>{cents(row.yes)}</b>
            </span>
            <Move theme={props.theme} move={row.move} />
            <Show when={row.map !== undefined || row.desk !== undefined}>
              <span style={{ fg: props.theme.text.muted }}>
                {`  ${[
                  row.own === undefined ? "" : `forecast ${percent(row.own)}`,
                  row.desk === undefined || row.desk === row.own ? "" : `recorded ${percent(row.desk)}`,
                  row.belief ? `belief ${row.belief === "yes" ? "Yes" : "No"}` : "",
                  row.map === undefined ? "" : `map ${percent(row.map)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}`}
              </span>
            </Show>
            <Show when={row.holds || row.orderOpen}>
              <span style={{ fg: props.theme.text.feedback.warning.base }}>
                {`  ${[row.holds ? "you hold" : "", row.orderOpen ? "order open" : ""].filter(Boolean).join(" · ")}`}
              </span>
            </Show>
          </text>
          <Show when={row.event}>
            <text fg={props.theme.text.muted} wrapMode="none">
              {clip(`in ${row.event}`, props.width)}
            </text>
          </Show>
        </Item>
      )}
    </For>
  )
}

function MarketDetail(props: {
  theme: Theme
  width: number
  data: MarketDetailData
  actions: PanelActions
  onOpen: (eventId: string) => void
  onBack: () => void
  back: string
}) {
  const d = () => props.data.detail
  const t = () => props.theme
  return (
    <box flexDirection="column">
      <Clickable theme={t()} onClick={props.onBack}>
        <text fg={t().text.muted} wrapMode="none">
          {props.back}
        </text>
      </Clickable>
      <box height={1} />
      <text fg={t().text.base} wrapMode="word">
        <b>{d().question}</b>
      </text>
      <Show when={d().ends}>{(ends) => <Muted theme={t()} text={`Ends ${longDate(ends())}`} />}</Show>
      <Section theme={t()} title="PRICE">
        <For each={d().outcomes}>
          {(outcome, index) => (
            <text wrapMode="none">
              <span style={{ fg: t().text.muted }}>{pad(outcome.outcome ?? "", 5)}</span>
              <span style={{ fg: t().text.base }}>
                <b>{pad(cents(outcome.price), 8)}</b>
              </span>
              <Show when={index() === 0}>
                <Move theme={t()} move={d().move} />
              </Show>
            </text>
          )}
        </For>
      </Section>
      <Section theme={t()} title="FORECAST">
        <Show when={d().forecast} fallback={<Muted theme={t()} text="No forecast yet. The desk records one after researching." />}>
          {(forecast) => (
            <text wrapMode="none">
              <span style={{ fg: t().text.base }}>
                <b>{`${Math.round((forecast().own ?? forecast().probability) * 100)}%`}</b>
              </span>
              <span style={{ fg: t().text.muted }}>
                {forecast().by === "desk"
                  ? `   the desk's forecast${forecast().own !== undefined && Math.round(forecast().own! * 100) !== Math.round(forecast().probability * 100) ? `; recorded ${Math.round(forecast().probability * 100)}% blended with the market` : ""}${forecast().belief ? `. Belief: resolves ${forecast().belief === "yes" ? "Yes" : "No"}` : ""}`
                  : "   yours"}
              </span>
            </text>
          )}
        </Show>
        <Show when={d().belief}>
          {(belief) => (
            <>
              <text wrapMode="none">
                <span style={{ fg: t().text.base }}>
                  <b>{percent(belief().q)}</b>
                </span>
                <span style={{ fg: t().text.muted }}>   the map: links, evidence and forecasts combined</span>
              </text>
              <For each={belief().contributions}>
                {(c) => (
                  <text fg={t().text.muted} wrapMode="none">
                    {clip(`  ${c.value >= 0 ? "▲" : "▼"} ${c.via.length ? `via ${c.via.at(-1)}: ` : ""}${c.label}`, props.width)}
                  </text>
                )}
              </For>
            </>
          )}
        </Show>
      </Section>
      <Section theme={t()} title="POSITION">
        <Show when={d().positions.length} fallback={<Muted theme={t()} text="No position" />}>
          <For each={d().positions}>
            {(p) => (
              <text wrapMode="none">
                <span style={{ fg: t().text.base }}>{pad(`${round(p.shares)} ${outcomeOf(p.ticker)} @ ${cents(p.avgCost)}`, 22)}</span>
                <Money theme={t()} value={p.pnl} />
                <span style={{ fg: t().text.muted }}>   paper</span>
              </text>
            )}
          </For>
        </Show>
      </Section>
      <Section theme={t()} title="ORDERS">
        <Show when={d().orders.length} fallback={<Muted theme={t()} text="No open orders" />}>
          <For each={d().orders}>
            {(o) => (
              <box flexDirection="row">
                <text fg={t().text.base} wrapMode="none">
                  {pad(`${o.side === "buy" ? "Buy" : "Sell"} ${round(o.shares)} ${outcomeOf(o.ticker)} @ ${cents(o.limitPrice)}`, 28)}
                </text>
                <Clickable theme={t()} onClick={() => props.actions.cancelOrder(o.id)}>
                  <text fg={t().text.link} wrapMode="none">
                    cancel
                  </text>
                </Clickable>
              </box>
            )}
          </For>
        </Show>
      </Section>
      <Section theme={t()} title="RESOLVING CASES">
        <Show when={d().cases?.cases.length} fallback={<Muted theme={t()} text="Working them out from the rules…" />}>
          <For each={d().cases!.cases}>
            {(c) => (
              <box flexDirection="row" justifyContent="space-between">
                <text fg={t().text.base} wrapMode="none">
                  {clip(c.case, props.width - 6)}
                </text>
                <text fg={c.resolves === "yes" ? t().text.feedback.success.base : t().text.feedback.error.base} wrapMode="none">
                  {c.resolves === "yes" ? "Yes" : "No"}
                </text>
              </box>
            )}
          </For>
          <Muted theme={t()} text="worked out from the rules below" />
        </Show>
      </Section>
      <Show when={d().others?.markets.length}>
        <Section theme={t()} title={`OTHER MARKETS IN ${d().others!.title.toUpperCase()}`}>
          <For each={d().others!.markets}>
            {(m) => (
              <Clickable theme={t()} onClick={() => props.onOpen(m.eventId)}>
                <text wrapMode="none">
                  <span style={{ fg: t().text.base }}>{pad(clip(m.label, props.width - 20), props.width - 18)}</span>
                  <span style={{ fg: t().text.base }}>
                    <b>{pad(cents(m.yes), 7)}</b>
                  </span>
                  <Show when={m.holds}>
                    <span style={{ fg: t().text.muted }}> you hold</span>
                  </Show>
                </text>
              </Clickable>
            )}
          </For>
        </Section>
      </Show>
      <Section theme={t()} title="RULES">
        <text fg={t().text.muted} wrapMode="word">
          {d().rules || "The venue lists no rules for this market."}
        </text>
      </Section>
    </box>
  )
}

function MarketChart(props: {
  theme: Theme
  width: number
  data: MarketDetailData
  range: string
  version: number
  read: PanelActions["chart"]
  onRange: (range: string) => void
  onBack: () => void
}) {
  const t = () => props.theme
  const terminal = useTerminalDimensions()
  const forecast = () => props.data.detail.forecast
  const [chart] = createResource(
    () => ({ ticker: props.data.detail.ticker!, range: props.range, version: props.version }),
    (key) => props.read(key.ticker, key.range),
  )
  return (
    <box flexDirection="column">
      <Clickable theme={t()} onClick={props.onBack}>
        <text fg={t().text.muted} wrapMode="none">
          ‹ Back to the market
        </text>
      </Clickable>
      <box height={1} />
      <text fg={t().text.base} wrapMode="word">
        <b>{props.data.detail.question}</b>
      </text>
      <box height={1} />
      <Show when={chart.state !== "errored"} fallback={<Muted theme={t()} text={`Could not read the prices: ${messageOf(chart.error)}`} />}>
        <Show when={chart.latest} fallback={<Muted theme={t()} text="Loading…" />}>
          {(data) => (
            <ChartWidget
              data={data()}
              forecast={forecast()?.own ?? forecast()?.probability}
              width={props.width}
              height={Math.min(26, Math.max(13, terminal().height - 16))}
              theme={t()}
              act={{ run: (_, range) => range && props.onRange(range) }}
            />
          )}
        </Show>
      </Show>
    </box>
  )
}

// ----- theses -----

type ThesesData = {
  counts: Record<string, number>
  rows: { id: string; title: string; status: "active" | "forming" | "closed"; pnl?: number; markets: number; kill?: string; closedReason?: string; closedAt?: string }[]
}

function Theses(props: { theme: Theme; width: number; data: ThesesData; selected: number; actions: PanelActions }) {
  const t = () => props.theme
  const statusColor = (status: string) =>
    status === "active" ? t().text.feedback.success.base : status === "forming" ? t().text.feedback.warning.base : t().text.muted
  return (
    <For each={props.data.rows}>
      {(row, index) => (
        <Item
          theme={t()}
          first={index() === 0}
          selected={props.selected === index()}
          onClick={() =>
            row.status === "forming"
              ? props.actions.ask?.(`Save the forming thesis "${row.title}" as a thesis.`)
              : props.actions.openThesis(row.id)
          }
        >
          <text fg={t().text.base} wrapMode="word">
            {row.status === "forming" ? row.title : <b>{row.title}</b>}
          </text>
          <text wrapMode="word">
            <span style={{ fg: statusColor(row.status) }}>{row.status}</span>
            <span style={{ fg: t().text.muted }}> · </span>
            <Switch fallback={<span style={{ fg: t().text.muted }}>{`no trades · ${plural(row.markets, "market")}`}</span>}>
              <Match when={row.status === "closed"}>
                <span style={{ fg: t().text.muted }}>{row.closedReason ?? "closed"}</span>
              </Match>
              <Match when={row.status === "forming"}>
                <span style={{ fg: t().text.muted }}>{`from this chat · ${plural(row.markets, "market")}`}</span>
              </Match>
              <Match when={row.pnl !== undefined}>
                <Money theme={t()} value={row.pnl} />
                <span style={{ fg: t().text.muted }}>{` paper · ${plural(row.markets, "market")}`}</span>
              </Match>
            </Switch>
          </text>
          <Switch>
            <Match when={row.status === "forming"}>
              <text fg={t().text.link} wrapMode="none">
                save as thesis
              </text>
            </Match>
            <Match when={row.status === "closed" && row.closedAt}>
              <Muted theme={t()} text={`closed ${shortDate(row.closedAt!)}`} />
            </Match>
            <Match when={row.kill}>
              <Muted theme={t()} text={`wrong if ${row.kill}`} />
            </Match>
          </Switch>
        </Item>
      )}
    </For>
  )
}

// ----- routes -----

type RoutesData = {
  counts: Record<string, number>
  rows: {
    id: number
    depth: number
    title: string
    ticker?: string
    state: string
    reason?: string
    moved?: number
    agent?: string
    against: boolean
    steps: number
    sources: number
    ifForecast?: { ticker?: string; probability: number; now?: number }
  }[]
  detail?: { id: number; steps: { kind: string; text: string }[]; sources: { id: number; summary: string; url?: string; direction: string }[]; transcript?: string }
}

const STEP: Record<string, string> = { search: "searched", fetch: "read", evidence: "filed", summary: "so far" }

function Routes(props: { theme: Theme; width: number; data: RoutesData; selected: number; open?: string; onToggle: (id: string) => void; actions: PanelActions }) {
  const t = () => props.theme
  const stateWord = (row: RoutesData["rows"][number]) => (row.moved !== undefined ? "moved" : row.state.replace("_", " "))
  const stateColor = (word: string) =>
    word === "moved"
      ? t().text.feedback.warning.base
      : word === "explored"
        ? t().text.feedback.success.base
        : word === "exploring"
          ? t().text.feedback.info.base
          : t().text.muted
  const meta = (row: RoutesData["rows"][number]) =>
    row.moved !== undefined
      ? `moved ${(Math.abs(row.moved) * 100).toFixed(1)} pts`
      : row.state === "open"
        ? "not explored yet"
        : [row.agent ?? "desk", row.steps ? plural(row.steps, "step") : "", plural(row.sources, "source")].filter(Boolean).join(" · ")
  return (
    <For each={props.data.rows}>
      {(row, index) => (
        <box flexDirection="column" paddingLeft={Math.min(row.depth, 3) * 2}>
          <Item theme={t()} first={index() === 0 || row.depth > 0} bar={row.depth > 0} selected={props.selected === index()} onClick={() => props.onToggle(String(row.id))}>
            <box flexDirection="row" gap={1}>
              <Show when={row.depth === 0}>
                <text fg={stateColor(stateWord(row))} wrapMode="none" width={10}>
                  {stateWord(row).toUpperCase()}
                </text>
              </Show>
              <box flexDirection="column" flexGrow={1} minWidth={0}>
                <text fg={t().text.base} wrapMode="word">
                  {row.depth === 0 ? <b>{row.title}</b> : row.title}
                </text>
                <text wrapMode="word">
                  <Show when={row.depth > 0}>
                    <span style={{ fg: stateColor(stateWord(row)) }}>{`${stateWord(row)} · `}</span>
                  </Show>
                  <Show when={row.ticker && row.depth === 0}>
                    <span style={{ fg: t().text.link }}>{`${row.ticker} · `}</span>
                  </Show>
                  <span style={{ fg: t().text.muted }}>{row.state === "ruled_out" && row.reason ? row.reason : meta(row)}</span>
                  <Show when={row.against}>
                    <span style={{ fg: t().text.feedback.error.base }}>  against your view</span>
                  </Show>
                </text>
              </box>
            </box>
          </Item>
          <Show when={props.open === String(row.id) && props.data.detail?.id === row.id && props.data.detail}>
            {(detail) => (
              <box flexDirection="column" border={["left"]} borderColor={t().border.base} paddingLeft={1} marginBottom={1}>
                <For each={detail().steps.slice(-6)}>
                  {(step) => (
                    <box flexDirection="row" gap={1}>
                      <text fg={t().text.feedback.info.base} wrapMode="none" width={9}>
                        {STEP[step.kind] ?? step.kind}
                      </text>
                      <text fg={t().text.base} wrapMode="none" flexGrow={1} minWidth={0}>
                        {clip(step.text, props.width - 14 - row.depth * 2)}
                      </text>
                    </box>
                  )}
                </For>
                <Show when={row.ifForecast}>
                  {(f) => (
                    <>
                      <Muted theme={t()} text="If it happens, the forecast for" />
                      <text wrapMode="word">
                        <span style={{ fg: t().text.link }}>{f().ticker ?? ""}</span>
                        <span style={{ fg: t().text.base }}>{`  ${f().now === undefined ? "" : `${Math.round(f().now! * 100)}% to `}about ${Math.round(f().probability * 100)}%`}</span>
                      </text>
                    </>
                  )}
                </Show>
                <Show when={detail().transcript}>
                  {(child) => (
                    <Clickable theme={t()} onClick={() => props.actions.openSession(child())}>
                      <text fg={t().text.link} wrapMode="none">
                        open full transcript
                      </text>
                    </Clickable>
                  )}
                </Show>
              </box>
            )}
          </Show>
        </box>
      )}
    </For>
  )
}

// ----- evidence -----

type EvidenceData = {
  counts: Record<string, number>
  rows: { id: number; direction: string; summary: string; ticker?: string; source: string; seenAt: string }[]
  detail?: { id: number; quote?: string; url?: string; addedBy: string; filedAt: string }
}

function Evidence(props: { theme: Theme; width: number; data: EvidenceData; selected: number; open?: string; onToggle: (id: string) => void }) {
  const t = () => props.theme
  const color = (direction: string) =>
    direction === "for" ? t().text.feedback.success.base : direction === "against" ? t().text.feedback.error.base : t().text.muted
  return (
    <For each={props.data.rows}>
      {(row, index) => (
        <Item theme={t()} first={index() === 0} selected={props.selected === index()} onClick={() => props.onToggle(String(row.id))}>
          <box flexDirection="row" gap={1}>
            <text fg={color(row.direction)} wrapMode="none" width={8}>
              {row.direction.toUpperCase()}
            </text>
            <box flexDirection="column" flexGrow={1} minWidth={0}>
              <text fg={t().text.base} wrapMode="word">
                {row.summary}
              </text>
              <text wrapMode="word">
                <Show when={row.ticker}>
                  <span style={{ fg: t().text.link }}>{`${row.ticker} · `}</span>
                </Show>
                <span style={{ fg: t().text.muted }}>{`${row.source} · ${shortDate(row.seenAt)}`}</span>
              </text>
              <Show when={props.open === String(row.id) && props.data.detail?.id === row.id && props.data.detail}>
                {(detail) => (
                  <box flexDirection="column" border={["left"]} borderColor={t().border.base} paddingLeft={1} marginTop={1}>
                    <Show when={detail().quote}>
                      <text fg={t().text.muted} wrapMode="word">{`“${detail().quote}”`}</text>
                    </Show>
                    <Show when={detail().url}>
                      <text wrapMode="none">
                        <span style={{ fg: t().text.link }}>{clip(shortUrl(detail().url!), props.width - 18)}</span>
                        <span style={{ fg: t().text.muted }}>  open</span>
                      </text>
                    </Show>
                    <Muted theme={t()} text={`filed by the ${detail().addedBy} · ${shortDate(detail().filedAt)} ${time(detail().filedAt)}`} />
                  </box>
                )}
              </Show>
            </box>
          </box>
        </Item>
      )}
    </For>
  )
}

// ----- map -----

type MapData = {
  counts: Record<string, number>
  rows: {
    id: number
    from: { title: string; kind: string }
    to: { title: string; kind: string }
    effect: string
    strength: string
    status: string
    sources: number
    why: string
  }[]
  detail?: { id: number; sources: { id: number; summary: string; source: string; seenAt: string; url?: string }[] }
}

function MapTab(props: { theme: Theme; width: number; data: MapData; selected: number; open?: string; onToggle: (id: string) => void }) {
  const t = () => props.theme
  const node = (n: { title: string; kind: string }) => (n.kind === "market" ? t().text.link : t().text.base)
  return (
    <For each={props.data.rows}>
      {(row, index) => (
        <Item theme={t()} first={index() === 0} selected={props.selected === index()} onClick={() => props.onToggle(String(row.id))}>
          <text fg={node(row.from)} wrapMode="word">
            {row.from.title}
          </text>
          <text wrapMode="word">
            <span style={{ fg: row.effect === "raises" ? t().text.feedback.success.base : t().text.feedback.error.base }}>{`${row.effect}  `}</span>
            <span style={{ fg: node(row.to) }}>{row.to.title}</span>
          </text>
          <Muted
            theme={t()}
            text={`${row.strength} · ${plural(row.sources, "source")} · ${row.status === "accepted" ? "in your thesis" : row.status === "retired" ? "retired" : "proposed by the desk"}`}
          />
          <Show when={props.open === String(row.id) && props.data.detail?.id === row.id && props.data.detail}>
            {(detail) => (
              <box flexDirection="column" border={["left"]} borderColor={t().border.base} paddingLeft={1} marginTop={1}>
                <text fg={t().text.muted} wrapMode="word">
                  {row.why}
                </text>
                <For each={detail().sources}>
                  {(s) => (
                    <box flexDirection="column" paddingTop={1}>
                      <text fg={t().text.base} wrapMode="word">
                        <b>{s.summary}</b>
                      </text>
                      <Muted theme={t()} text={`${s.source} · ${shortDate(s.seenAt)}`} />
                    </box>
                  )}
                </For>
              </box>
            )}
          </Show>
        </Item>
      )}
    </For>
  )
}

// ----- bottom actions -----

function Bottom(props: {
  theme: Theme
  tab: Tab
  detail: boolean
  data?: MarketDetailData
  /** Opens the market's chart; absent while it is open. */
  onChart?: () => void
  actions: PanelActions
  override?: { label: string; note: string; run: () => void }
}) {
  const t = () => props.theme
  const action = () => {
    if (props.override) return props.override
    if (props.detail && props.data?.detail.ticker) return undefined
    if (props.tab === "markets")
      return { label: "Search all markets", note: "adds them to this chat", run: () => (props.actions.find ? props.actions.find() : props.actions.run("search")) }
    if (!props.actions.ask) return undefined
    const ask = props.actions.ask
    if (props.tab === "theses") return { label: "Draft a thesis", note: "from this chat, you choose Save", run: () => ask("Draft a thesis from this chat.") }
    if (props.tab === "routes")
      return { label: "Explore more", note: "the desk opens new routes", run: () => ask("Explore more routes for this chat: what else could happen, including against my view.") }
    if (props.tab === "evidence")
      return { label: "Find more", note: "the researcher looks for both sides", run: () => ask("Find more evidence for and against the markets in this chat.") }
    return { label: "Find links", note: "the desk looks for causes and effects", run: () => ask("Find causal links for the markets in this chat.") }
  }
  return (
    <box flexDirection="column" flexShrink={0}>
      <Rule theme={t()} />
      <Show
        when={action()}
        fallback={
          <Show when={props.detail && props.data?.detail.ticker}>
            {(ticker) => (
              <box flexDirection="row" flexWrap="wrap" columnGap={2} paddingTop={1}>
                <Button theme={t()} label="Buy Yes" onClick={() => props.actions.run("buy", yesTicker(ticker()))} />
                <Button theme={t()} label="Buy No" onClick={() => props.actions.run("buy", noTicker(ticker()))} />
                <text fg={t().text.muted} wrapMode="none">
                  on paper
                </text>
                <Show when={props.onChart}>{(open) => <Button theme={t()} label="Chart" onClick={() => open()()} />}</Show>
                <Show when={props.data?.detail.url}>{(url) => <Button theme={t()} label="Polymarket" onClick={() => props.actions.open(url())} />}</Show>
              </box>
            )}
          </Show>
        }
      >
        {(a) => (
          <box flexDirection="row" gap={2} paddingTop={1}>
            <Button theme={t()} label={a().label} onClick={a().run} />
            <text fg={t().text.muted} wrapMode="none">
              {a().note}
            </text>
          </box>
        )}
      </Show>
    </box>
  )
}

// ----- pieces -----

export function Item(props: { theme: Theme; first: boolean; bar?: boolean; selected?: boolean; onClick: () => void; children: JSX.Element }) {
  const body = () => (
    <Clickable theme={props.theme} onClick={props.onClick}>
      <box flexDirection="column" flexGrow={1} minWidth={0} backgroundColor={props.selected ? props.theme.background.raised.high : undefined}>
        {props.children}
      </box>
    </Clickable>
  )
  // A rule above every row but the first; nested routes hang off a bar on the left instead. A box
  // given any border colour draws all four sides, so the first row gets no border props at all.
  return (
    <Show
      when={props.bar || !props.first}
      fallback={
        <box flexDirection="column" paddingBottom={1}>
          {body()}
        </box>
      }
    >
      <box flexDirection="column" border={props.bar ? ["left"] : ["top"]} borderColor={props.theme.border.base} paddingLeft={props.bar ? 1 : 0} paddingBottom={1}>
        {body()}
      </box>
    </Show>
  )
}

export function Section(props: { theme: Theme; title: string; children: JSX.Element }) {
  return (
    <box flexDirection="column" border={["top"]} borderColor={props.theme.border.base} marginTop={1}>
      <text fg={props.theme.text.muted} wrapMode="none">
        {props.title}
      </text>
      {props.children}
    </box>
  )
}

export function Button(props: { theme: Theme; label: string; onClick: () => void }) {
  return (
    <Clickable theme={props.theme} onClick={props.onClick}>
      <text fg={props.theme.text.base} bg={props.theme.background.raised.high} wrapMode="none">
        {` ${props.label} `}
      </text>
    </Clickable>
  )
}

export function Rule(props: { theme: Theme }) {
  return <box border={["top"]} borderColor={props.theme.border.base} flexShrink={0} />
}

export function Muted(props: { theme: Theme; text: string }) {
  return (
    <text fg={props.theme.text.muted} wrapMode="word">
      {props.text}
    </text>
  )
}

function Move(props: { theme: Theme; move?: number }) {
  return (
    <Show when={props.move !== undefined}>
      <span
        style={{
          fg:
            Math.abs(props.move!) < 0.0005
              ? props.theme.text.muted
              : props.move! > 0
                ? props.theme.text.feedback.success.base
                : props.theme.text.feedback.error.base,
        }}
      >
        {`  ${props.move! > 0 ? "+" : props.move! < 0 ? "−" : ""}${(Math.abs(props.move!) * 100).toFixed(1)}`}
      </span>
      <span style={{ fg: props.theme.text.muted }}> this week</span>
    </Show>
  )
}

export function Money(props: { theme: Theme; value?: number }) {
  return (
    <Show when={props.value !== undefined}>
      <span style={{ fg: props.value! >= 0 ? props.theme.text.feedback.success.base : props.theme.text.feedback.error.base }}>
        {`${props.value! >= 0 ? "+" : "−"}$${Math.abs(props.value!).toFixed(2)}`}
      </span>
    </Show>
  )
}

/** The account figure at the right end of the tab bar: "paper $10,007.69 +$7.69". Opens the portfolio. */
export function AccountFigure(props: { theme: Theme; account: { account: "paper" | "live"; equity: number; pnl: number }; onOpen: () => void }) {
  const sign = () => (props.account.pnl >= 0 ? "+" : "−")
  return (
    // Kept well clear of the last session tab, so the bar does not read as one run of text.
    <box flexDirection="row" paddingLeft={4} paddingRight={2} flexShrink={0}>
      <Clickable theme={props.theme} onClick={props.onOpen}>
        <text fg={props.theme.text.muted} wrapMode="none">{`${props.account.account} `}</text>
        <text fg={props.theme.text.base} wrapMode="none">
          {dollars(props.account.equity)}
        </text>
        <Show when={Math.abs(props.account.pnl) >= 0.005}>
          <text fg={props.account.pnl >= 0 ? props.theme.text.feedback.success.base : props.theme.text.feedback.error.base} wrapMode="none">
            {` ${sign()}${dollars(Math.abs(props.account.pnl))}`}
          </text>
        </Show>
      </Clickable>
    </box>
  )
}

// ----- helpers -----

function chips(tab: Tab, counts: Record<string, number> = {}) {
  const n = (key: string) => (counts[key] === undefined ? "" : ` ${counts[key]}`)
  if (tab === "markets") return [{ label: `All${n("all")}`, filter: undefined }, { label: `You hold${n("holds")}`, filter: "holds" }, { label: `Moved${n("moved")}`, filter: "moved" }]
  if (tab === "theses")
    return [
      { label: `All${n("all")}`, filter: undefined },
      { label: `Active${n("active")}`, filter: "active" },
      { label: `Forming${n("forming")}`, filter: "forming" },
      { label: `Closed${n("closed")}`, filter: "closed" },
    ]
  if (tab === "routes") return [{ label: `All${n("all")}`, filter: undefined }, { label: `Open${n("open")}`, filter: "open" }, { label: `Against you${n("against")}`, filter: "against" }]
  if (tab === "evidence") return [{ label: `All${n("all")}`, filter: undefined }, { label: `For${n("for")}`, filter: "for" }, { label: `Against${n("against")}`, filter: "against" }]
  return [{ label: `All${n("all")}`, filter: undefined }, { label: `In your theses${n("theses")}`, filter: "theses" }, { label: `Proposed${n("proposed")}`, filter: "proposed" }]
}

function rowsOf(data: unknown) {
  return ((data as { rows?: unknown[] } | undefined)?.rows ?? []) as unknown[]
}

export const cents = (p?: number) => (p === undefined ? "—" : `${(p * 100).toFixed(1)}¢`)
export const round = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))
export const pad = (text: string, width: number) => text.padEnd(width)
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`
export const dollars = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
export const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
export const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
const shortUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "")
/** A ticker's outcome word: "FED-INCR-DEC26.Y" is Yes, ".N" No. */
export const outcomeOf = (ticker?: string) => (ticker?.endsWith(".N") ? "No" : ticker?.endsWith(".Y") ? "Yes" : "")
const yesTicker = (ticker: string) => ticker.replace(/\.(Y|N)$/, ".Y")
const noTicker = (ticker: string) => ticker.replace(/\.(Y|N)$/, ".N")

export { clip }
