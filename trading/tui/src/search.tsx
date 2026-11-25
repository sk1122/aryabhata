import type { SearchData } from "@aryabhata/functions"
import type { InputRenderable } from "@opentui/core"
import type { Plugin } from "@opencode/plugin/tui"
import { createMemo, createSignal, For, onMount, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { cents } from "./panel"
import { clip } from "./widgets"

/**
 * Find markets (screen 11): search the venue, see results grouped by event with how many of each event's
 * markets this chat already follows, open an event to see its markets, and add one to the chat (enter)
 * or open it in the panel (tab). Built on the event-first /search.
 */

type Group = SearchData["groups"][number]
type Filter = "open" | "month" | "study"
type Row = { kind: "event"; group: Group } | { kind: "market"; group: Group; market: Group["rows"][number] }

export function FindMarkets(props: {
  context: Plugin.Context
  initial?: string
  width: number
  /** Tickers this chat follows, and tickers anywhere in the study. */
  chat: Set<string>
  study: Set<string>
  search: (query: string) => Promise<SearchData>
  add: (ticker: string) => void
  open: (ticker: string) => void
  close: () => void
}) {
  const t = () => props.context.theme
  const [store, setStore] = createStore({
    query: props.initial ?? "",
    groups: [] as Group[],
    searching: false,
    error: "",
    filter: "open" as Filter,
    expanded: [] as string[],
    selected: 0,
  })
  let input: InputRenderable | undefined
  const monthEnd = (() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime()
  })()
  const keep = (market: Group["rows"][number]) => {
    if (store.filter === "month") return Boolean(market.endDate && Date.parse(market.endDate) < monthEnd)
    if (store.filter === "study") return props.study.has(market.ticker)
    return market.trading !== false
  }
  const groups = createMemo(() =>
    store.groups.map((g) => ({ ...g, rows: g.rows.filter(keep) })).filter((g) => g.rows.length > 0),
  )
  const rows = createMemo(() =>
    groups().flatMap((group): Row[] => [
      { kind: "event", group },
      ...(store.expanded.includes(group.id) ? group.rows.map((market): Row => ({ kind: "market", group, market })) : []),
    ]),
  )
  const counts = () => ({ events: groups().length, markets: groups().reduce((n, g) => n + g.rows.length, 0) })

  const run = async (query: string) => {
    if (!query.trim()) return
    setStore({ searching: true, error: "", selected: 0, expanded: [] })
    const found = await props.search(query.trim()).then(
      // A server started before an update sends events without tags.
      (data) => data.groups.map((group) => ({ ...group, tags: group.tags ?? [] })),
      (cause: unknown) => {
        setStore("error", cause instanceof Error ? cause.message : String(cause))
        return [] as Group[]
      },
    )
    // A single event opens straight away, so its markets show without another key.
    setStore({ groups: found, searching: false, expanded: found.length === 1 ? [found[0]!.id] : [] })
  }
  onMount(() => {
    input?.focus()
    if (props.initial) void run(props.initial)
  })

  const current = () => rows()[store.selected]
  /** The market a key acts on: the selected market, or a one-market event's only market. */
  const target = () => {
    const row = current()
    if (!row) return undefined
    if (row.kind === "market") return row.market.ticker
    return row.group.rows.length === 1 ? row.group.rows[0]!.ticker : undefined
  }
  const toggle = (id: string, open?: boolean) =>
    setStore("expanded", (list) => {
      const isOpen = list.includes(id)
      if (open === true || (open === undefined && !isOpen)) return isOpen ? list : [...list, id]
      return list.filter((x) => x !== id)
    })

  // A dialog takes the keyboard in "modal" mode; base layers stay silent while it is open.
  props.context.keymap.layer(() => ({
    mode: "modal",
    commands: [
      { title: "Move down", group: "Find markets", bind: "down", run: () => setStore("selected", (i) => Math.min(rows().length - 1, i + 1)) },
      { title: "Move up", group: "Find markets", bind: "up", run: () => setStore("selected", (i) => Math.max(0, i - 1)) },
      {
        title: "Show markets",
        group: "Find markets",
        bind: "right",
        run: () => {
          const row = current()
          if (row?.kind === "event") toggle(row.group.id, true)
        },
      },
      {
        title: "Hide markets",
        group: "Find markets",
        bind: "left",
        run: () => {
          const row = current()
          if (!row) return
          toggle(row.group.id, false)
          if (row.kind === "market") setStore("selected", rows().findIndex((r) => r.kind === "event" && r.group.id === row.group.id))
        },
      },
      {
        title: "Add to this chat",
        group: "Find markets",
        bind: "return",
        run: () => {
          // Enter in the box searches; on a result it adds the market to the chat.
          if (!rows().length || store.query.trim() !== lastQuery()) return void run(store.query).then(() => setLast(store.query.trim()))
          const ticker = target()
          if (ticker) return props.add(ticker)
          const row = current()
          if (row?.kind === "event") toggle(row.group.id)
        },
      },
      {
        title: "Open on the right",
        group: "Find markets",
        bind: "tab",
        run: () => {
          const ticker = target()
          if (ticker) props.open(ticker)
        },
      },
      { title: "Close", group: "Find markets", bind: "escape", run: props.close },
    ],
  }))
  const [lastQuery, setLast] = createSignal(props.initial?.trim() ?? "")

  const inChat = (group: Group) => group.rows.filter((r) => props.chat.has(r.ticker)).length
  const ends = (group: Group) => {
    const dates = group.rows.flatMap((r) => (r.endDate ? [Date.parse(r.endDate)] : [])).sort((a, b) => a - b)
    return dates[0] ? `ends ${new Date(dates[0]).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""
  }
  const inner = () => Math.max(40, props.width - 6)

  return (
    <box flexDirection="column" paddingLeft={2} paddingRight={2} paddingTop={1} paddingBottom={1} gap={1}>
      <box flexDirection="row" justifyContent="space-between">
        <text fg={t().text.base} wrapMode="none">
          <b>Find markets</b>
        </text>
        <text fg={t().text.faint} wrapMode="none">
          esc
        </text>
      </box>
      <box border borderColor={t().border.base} paddingLeft={1} paddingRight={1}>
        <input
          ref={(node: InputRenderable) => (input = node)}
          placeholder="Search Polymarket: fed december, oil #commodities (--closed for settled ones)"
          value={store.query}
          onInput={(value: string) => setStore("query", value)}
          textColor={t().text.base}
          focusedTextColor={t().text.base}
          placeholderColor={t().text.faint}
          cursorColor={t().text.base}
        />
      </box>
      <box flexDirection="row" justifyContent="space-between">
        <box flexDirection="row" gap={1}>
          <For each={[["open", "Open"], ["month", "Ending this month"], ["study", "In this study"]] as const}>
            {([key, label]) => (
              <text
                fg={store.filter === key ? t().text.base : t().text.muted}
                bg={store.filter === key ? t().background.raised.high : undefined}
                wrapMode="none"
                onMouseUp={() => setStore({ filter: key, selected: 0 })}
              >
                {` ${label} `}
              </text>
            )}
          </For>
        </box>
        <text fg={t().text.faint} wrapMode="none">
          {store.searching ? "searching…" : `${counts().events} events · ${counts().markets} markets`}
        </text>
      </box>
      <scrollbox height={20} scrollbarOptions={{ visible: false }}>
        <Show when={!store.error} fallback={<text fg={t().text.feedback.error.base} wrapMode="word">{store.error}</text>}>
          <Show
            when={rows().length}
            fallback={
              <text fg={t().text.muted} wrapMode="word">
                {store.searching ? "Searching Polymarket…" : lastQuery() ? "Nothing open matches. Try other words or another filter." : "Type what to look for and press enter."}
              </text>
            }
          >
            <For each={rows()}>
              {(row, index) => (
                <Show
                  when={row.kind === "market" && row}
                  fallback={
                    <box
                      flexDirection="row"
                      gap={1}
                      border={["top"]}
                      borderColor={t().border.base}
                      paddingLeft={1}
                      paddingRight={1}
                      backgroundColor={store.selected === index() ? t().background.raised.high : undefined}
                      onMouseUp={() => {
                        setStore("selected", index())
                        toggle(row.group.id)
                      }}
                    >
                      <text fg={t().text.faint} wrapMode="none">
                        {store.expanded.includes(row.group.id) ? "−" : "+"}
                      </text>
                      <text fg={t().text.base} wrapMode="word" flexGrow={1} minWidth={0}>
                        <b>{row.group.title}</b>
                        <Show when={row.group.tags.length}>
                          <span style={{ fg: t().text.faint }}>{`  ${row.group.tags.slice(0, 3).map((tag) => `#${tag.toLowerCase().replace(/\s+/g, "-")}`).join(" ")}`}</span>
                        </Show>
                      </text>
                      <text wrapMode="none" flexShrink={0}>
                        <span style={{ fg: t().text.faint }}>{`${row.group.rows.length} market${row.group.rows.length === 1 ? "" : "s"} · ${ends(row.group)}`}</span>
                        <Show when={inChat(row.group)}>
                          <span style={{ fg: t().text.link }}>{`  ${inChat(row.group)} in this chat`}</span>
                        </Show>
                      </text>
                    </box>
                  }
                >
                  {(market) => (
                    <box
                      flexDirection="row"
                      gap={1}
                      paddingLeft={4}
                      paddingRight={1}
                      backgroundColor={store.selected === index() ? t().background.raised.high : undefined}
                      onMouseUp={() => props.add(market().market.ticker)}
                    >
                      <text fg={t().text.base} wrapMode="none" flexGrow={1} minWidth={0}>
                        {clip(market().market.label, inner() - 34)}
                      </text>
                      <text fg={t().text.link} wrapMode="none" width={14}>
                        {props.chat.has(market().market.ticker) ? "in this chat" : ""}
                      </text>
                      <text wrapMode="none" width={12}>
                        <span style={{ fg: t().text.faint }}>Yes </span>
                        <span style={{ fg: t().text.base }}>{cents(market().market.mid)}</span>
                      </text>
                    </box>
                  )}
                </Show>
              )}
            </For>
          </Show>
        </Show>
      </scrollbox>
      <box border={["top"]} borderColor={t().border.base}>
        <text fg={t().text.faint} wrapMode="none">
          {"↑↓ move   → show markets   enter add to this chat   tab open on the right"}
        </text>
      </box>
    </box>
  )
}
