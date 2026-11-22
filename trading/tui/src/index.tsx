import {
  defaultRegistry,
  price,
  type ExploredData,
  type MarketData,
  orderLines,
  type OrderData,
  type PaperData,
  type PortfolioData,
  type Result,
  type SearchData,
  type ThesisListData,
} from "@aryabhata/functions"
import { Definition } from "@aryabhata/plugin/rpc"
import { Plugin } from "@opencode/plugin/tui"
import type { PanelInput } from "@opencode/plugin/tui/context"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, For, on, onCleanup, Show } from "solid-js"
import { AccountFigure, type PanelActions, type Scope, TabsPanel, type Tab } from "./panel"
import { Rail } from "./rail"
import { open, summary } from "./research"
import { Clickable, clip, RANGES, Widget } from "./widgets"

const PANEL = "aryabhata.market"
/** The right panel with the five tabs (behind the trading_panel flag). */
const TABS_PANEL = "aryabhata.panel"
const TABS_PANEL_WIDTH = 56
/** Below this terminal width the panel does not open by itself; ctrl+] opens it over the chat. */
const TABS_PANEL_MIN_TERMINAL = 140
const ACCOUNT_REFRESH_MS = 60_000
const MARKETS_CHAT = "Markets"
const HISTORY = 30
const BOOK_REFRESH_MS = 60_000
const FOCUS_REFRESH_MS = 4_000

const focusOf = (entry?: { ticker?: string; price?: number }) => (entry?.ticker ? { ticker: entry.ticker, price: entry.price } : undefined)

/**
 * The views a market can be shown in, as panel tabs and keys. Event appears when the market is one of
 * several in an event; Map when the causal map has links that touch it.
 */
const VIEWS = [
  { fn: "market", label: "Overview", key: "o" },
  { fn: "chart", label: "Chart", key: "c" },
  { fn: "book", label: "Book", key: "b" },
  { fn: "event", label: "Event", key: "e", when: "group" },
  { fn: "view", label: "My view", key: "v" },
  { fn: "map", label: "Map", key: "m", when: "map" },
] as const

interface History {
  results: Result[]
  index: number
  /** Ticker of the market the chat is looking at, for the status bar and the view tabs. */
  ticker?: string
  price?: number
  /** Whether the market in focus belongs to an event, and has links on the map: which tabs to show. */
  group?: boolean
  map?: boolean
}

/**
 * TUI half of the trading plugin.
 * - Slash commands run on the server through the trading RPC, so the TUI and the agent tools read one store.
 * - Results open in the session side panel, which keeps a back/forward history, view tabs and clickable rows.
 * - What the trader did is logged on the server and reaches the desk in its context, not as chat lines.
 */
export default Plugin.define({
  id: "aryabhata.trading",
  setup(context) {
    const rpc = context.client.rpc(Definition)
    const [state, setState] = context.storage.memory<{
      sessions: Record<string, History>
      book?: PortfolioData
      theses?: ThesisListData
      /** Each chat's exploration, for the rail's one line. */
      explored: Record<string, ExploredData>
      /** The paper book, for the rail. */
      paper?: PaperData
      /** The market each chat is focused on, as the server has it (the desk can move it). */
      focus: Record<string, { ticker: string; price?: number }>
      /** Whether the new right panel is on (the trading_panel flag), once the server has said. */
      panel?: boolean
      /** The account figure for the tab bar. */
      account?: { account: "paper" | "live"; equity: number; pnl: number }
      /** The selected tab per chat ("home" for the home screen). */
      tabs: Record<string, Tab>
      /** Bumped when the server says something changed, so open tabs read again. */
      version: number
    }>(
      "aryabhata.trading",
      { initial: { sessions: {}, explored: {}, focus: {}, tabs: {}, version: 0 } },
    )
    const history = (sessionID: string) => state.sessions[sessionID]
    const current = (sessionID: string) => {
      const entry = history(sessionID)
      return entry ? entry.results[entry.index] : undefined
    }

    /**
     * Runs a command. From the prompt it uses the open chat; from the home screen it runs first and only then opens
     * (or reuses) the Markets chat, so a mistyped command never leaves an empty chat behind.
     */
    /** The book for the rail. Read quietly: it is not added to any chat. */
    const refreshBook = () =>
      Promise.all([
        call(() => rpc.run({ name: "portfolio" }, locationOf())).then(
          (result) =>
            setState((draft) => {
              draft.book = (result as Result).data as PortfolioData
            }),
          () => undefined,
        ),
        call(() => rpc.run({ name: "thesis" }, locationOf())).then(
          (result) =>
            setState((draft) => {
              draft.theses = (result as Result).data as ThesisListData
            }),
          () => undefined,
        ),
        call(() => rpc.run({ name: "paper" }, locationOf())).then(
          (result) =>
            setState((draft) => {
              draft.paper = (result as Result).data as PaperData
            }),
          () => undefined,
        ),
      ])

    /** The chat's focus as the server has it: the desk opening a market moves it too. */
    const refreshFocus = (sessionID: string) =>
      rpc.state({ sessionID }, locationOf(sessionID)).then(
        (state) =>
          setState((draft) => {
            if (state.focus) draft.focus[sessionID] = state.focus
          }),
        () => undefined,
      )

    /** The chat's exploration, read quietly for the rail. */
    const refreshExplored = (sessionID: string) =>
      call(() => rpc.run({ name: "explored", sessionID, quiet: true }, locationOf(sessionID))).then(
        (result) =>
          setState((draft) => {
            draft.explored[sessionID] = (result as Result).data as ExploredData
          }),
        () => undefined,
      )

    /**
     * Runs a command and shows its result in the panel. What the trader did reaches the desk through its
     * context on the next message, not as lines in the chat. Typed commands keep the keyboard in the
     * prompt; picking from a list or clicking in the panel moves it to the panel, where Esc goes back.
     */
    const run = async (name: string, input?: string, from: { sessionID?: string; panel?: boolean } = {}): Promise<Result | undefined> => {
      if ((name === "buy" || name === "sell") && !input?.split(/\s+/).includes("place")) return order(name, input, from)
      // A bare /search asks what to look for.
      if (name === "search" && !input) {
        const query = await context.ui.dialog.prompt({ title: "Search markets", placeholder: "fed rate cut, bitcoin 120k…" })
        if (!query?.trim()) return undefined
        input = query.trim()
      }
      const route = context.ui.router.current()
      const open = from.sessionID ?? (route.type === "session" ? route.sessionID : undefined)
      const result = (await call(() => rpc.run({ name, input, sessionID: open }, locationOf(open)))) as Result
      const sessionID = open ?? (await marketsChat())
      if (!open && result.focus) await call(() => rpc.focus({ sessionID, instrumentId: result.focus! }, locationOf(sessionID)))
      record(sessionID, result)
      void refreshFocus(sessionID)
      context.ui.panel.open(PANEL)
      context.keymap.dispatch(from.panel ? "pane.focus.right" : "pane.focus.left")
      if (name === "search" && !from.panel) void pick(result.data as SearchData, sessionID)
      if (["account", "portfolio", "thesis", "claim", "buy", "sell", "paper"].includes(name)) void refreshBook()
      return result
    }

    /**
     * A paper order: ask the size if missing, price it against the live book, show the fill, fees, worst
     * case and any broken limit, and place it only when the trader chooses Place.
     */
    const order = async (side: "buy" | "sell", input: string | undefined, from: { sessionID?: string; panel?: boolean }) => {
      const words = (input ?? "").trim().split(/\s+/).filter(Boolean)
      const sized = words.some((w) => /^\$?\d/.test(w))
      if (side === "buy" && !sized) {
        const size = await context.ui.dialog.prompt({ title: "How much?", placeholder: "200 for shares, $500 for dollars" })
        if (!size?.trim()) return undefined
        words.push(size.trim())
      }
      const route = context.ui.router.current()
      const sessionID = from.sessionID ?? (route.type === "session" ? route.sessionID : undefined)
      const preview = (await call(() => rpc.run({ name: side, input: words.join(" "), sessionID, quiet: true }, locationOf(sessionID)))) as Result
      const data = preview.data as OrderData
      // Over a limit, Cancel is the highlighted choice: Enter keeps the trader inside their limits,
      // and only picking "Place anyway" (never Esc) overrides them.
      const breached = data.breaches.length > 0
      const answer = await context.ui.dialog.confirm({
        title: breached ? "Over your limits: place anyway?" : "Place this paper order?",
        message: orderLines(data).join("\n"),
        label: breached ? { confirm: "Cancel", cancel: "Place anyway" } : { confirm: "Place", cancel: "Cancel" },
      })
      const place = breached ? answer === false : answer === true
      if (!place) return undefined
      return run(side, [...words, "place", ...(data.breaches.length ? ["override"] : [])].join(" "), from)
    }

    const tryRun = (name: string, input?: string, from?: { sessionID?: string; panel?: boolean }) =>
      run(name, input, from).then(
        () => undefined,
        (cause: unknown) => context.ui.toast.show({ title: `/${name}`, message: messageOf(cause), variant: "warning" }),
      )

    const record = (sessionID: string, result: Result) =>
      setState((draft) => {
        const entry = (draft.sessions[sessionID] ??= { results: [], index: -1 })
        entry.results = [...entry.results.slice(0, entry.index + 1), result].slice(-HISTORY)
        entry.index = entry.results.length - 1
        const data = result.data as { ticker?: string; quote?: { mid?: number }; last?: number; mid?: number; market?: number; marketPrice?: number }
        if (data.ticker) {
          if (data.ticker !== entry.ticker) {
            entry.group = undefined
            entry.map = undefined
          }
          entry.ticker = data.ticker
          entry.price = data.quote?.mid ?? data.last ?? data.mid ?? data.market ?? data.marketPrice ?? entry.price
        }
        if (result.fn === "market") {
          entry.group = Boolean((result.data as MarketData).group)
          entry.map = (result.data as MarketData).mapLinks > 0
        }
        if (result.fn === "event") entry.group = true
      })

    const step = (sessionID: string, by: number) =>
      setState((draft) => {
        const entry = draft.sessions[sessionID]
        if (!entry) return
        entry.index = Math.min(entry.results.length - 1, Math.max(0, entry.index + by))
      })

    /**
     * A picker over the search results, one row per event. Choosing a one-market event opens the market;
     * any other opens the event card. The last row always searches Polymarket again with what was typed,
     * so a filter that matches nothing is never a dead end.
     */
    const pick = async (data: SearchData, sessionID: string) => {
      type Choice = { group: number } | { again: string }
      const options = data.groups.map((group, index) => ({
        title: group.title,
        value: { group: index } as Choice,
        description: summary(group.rows, group.shape),
        footer: group.rows.length > 1 ? `${group.rows.length} markets` : undefined,
      }))
      const again = (query: string) => ({
        title: query.trim() ? `Search Polymarket for “${query.trim()}”` : "Search again…",
        value: { again: query.trim() } as Choice,
      })
      const chosen = await context.ui.dialog.select<Choice>({
        title: data.groups.length ? `Events for “${data.query}”` : `Nothing open matches “${data.query}”`,
        placeholder: "Filter, or type new words",
        options: [...options, again("")],
        search: (query, all) => {
          const words = query.toLowerCase().split(/\s+/).filter(Boolean)
          const matches = all.filter((o) => "group" in o.value && words.every((w) => `${o.title} ${o.description ?? ""}`.toLowerCase().includes(w)))
          return [...matches, again(query)]
        },
      })
      if (!chosen) return context.keymap.dispatch("pane.focus.left")
      if ("again" in chosen) return tryRun("search", chosen.again || undefined, { sessionID })
      open({ run: (name, input) => void tryRun(name, input, { sessionID, panel: true }) }, data.groups[chosen.group]!)
    }

    /** The most recent Markets chat, or a new one. */
    const marketsChat = async () => {
      const existing = context.data.session
        .list()
        .filter((s) => s.title === MARKETS_CHAT && !s.parentID && !s.time.archived)
        .sort((a, b) => b.time.updated - a.time.updated)[0]
      const sessionID =
        existing?.id ?? (await context.client.session.create({ title: MARKETS_CHAT, location: { directory: context.data.location.default().directory } })).id
      context.ui.router.navigate({ type: "session", sessionID })
      return sessionID
    }

    /** The chat's location, or the TUI's default one from the home screen, so the call reaches a loaded server. */
    const locationOf = (sessionID?: string) => ({
      location: { directory: (sessionID ? context.data.session.get(sessionID)?.location.directory : undefined) ?? context.data.location.default().directory },
    })

    /**
     * Plugins load asynchronously and the server never waits for them, so a call right after start-up or into a
     * fresh location can find the trading RPC not registered yet. Clients wait: retry for up to ten seconds.
     */
    const call = async <T,>(send: () => Promise<T>): Promise<T> => {
      for (let attempt = 0; ; attempt++) {
        const outcome = await send().then(
          (value) => ({ value }),
          (error: unknown) => ({ error }),
        )
        if ("value" in outcome) return outcome.value
        if (attempt >= 20 || !messageOf(outcome.error).includes("RPC is unavailable")) throw outcome.error
        await Bun.sleep(500)
      }
    }

    context.ui.slot({
      append: "app",
      render() {
        context.keymap.layer(() => ({
          mode: "global",
          commands: defaultRegistry()
            .all()
            .map((fn) => ({
              id: `aryabhata.${fn.name}`,
              title: fn.title,
              description: `${fn.description}${fn.usage ? ` · /${fn.name} ${fn.usage}` : ""}`,
              group: "Markets",
              palette: true as const,
              suggested: true,
              // Commands without arguments run as soon as they are picked from completion.
              slash: fn.usage ? { name: fn.name, arguments: true as const } : { name: fn.name },
              run: (input?: string) => tryRun(fn.name, input?.trim() || undefined),
            })),
        }))
        return null
      },
    })

    /** The account figure and the panel flag, from the server. */
    const refreshAccount = () =>
      call(() => rpc.header({}, locationOf())).then(
        (header) =>
          setState((draft) => {
            draft.panel = header.panel
            draft.account = { account: header.account, equity: header.equity, pnl: header.pnl }
          }),
        // No answer (a server without the trading plugin): keep the rail.
        () =>
          setState((draft) => {
            draft.panel ??= false
          }),
      )

    const openTabs = (narrow: boolean) =>
      context.ui.panel.open(TABS_PANEL, { width: TABS_PANEL_WIDTH, presentation: narrow ? "fullscreen" : "panel", replacesSidebar: true })

    /** The study's chats: the top-level sessions in the TUI's default location. */
    const studyChats = () => {
      const directory = context.data.location.default().directory
      return context.data.session
        .list()
        .filter((s) => !s.parentID && !s.time.archived && s.location.directory === directory)
        .map((s) => s.id)
    }

    context.ui.slot({
      append: "app",
      render() {
        const dimensions = useTerminalDimensions()
        const narrow = () => dimensions().width < TABS_PANEL_MIN_TERMINAL
        // The server says what changed; refresh only that. The balance also moves with prices, so it refreshes slowly too.
        onCleanup(
          rpc.events.on("changed", (event) => {
            if (event.data.kind === "paper" || event.data.kind === "markets") void refreshAccount()
            setState((draft) => {
              draft.version++
            })
          }),
        )
        // Prices move without anything changing on the server's side: read again now and then.
        const timer = setInterval(() => {
          void refreshAccount()
          setState((draft) => {
            draft.version++
          })
        }, ACCOUNT_REFRESH_MS)
        onCleanup(() => clearInterval(timer))
        // A chat opens with the panel beside it when the terminal is wide enough; narrow, it stays closed.
        createEffect(
          on(
            () => {
              const route = context.ui.router.current()
              return state.panel && route.type === "session" && !narrow() ? route.sessionID : undefined
            },
            (sessionID) => {
              if (sessionID && !context.ui.panel.current()) openTabs(false)
            },
          ),
        )
        context.keymap.layer(() => ({
          mode: "global",
          enabled: () => state.panel === true,
          commands: [
            {
              id: "aryabhata.panel.toggle",
              title: "Right panel",
              group: "Markets",
              palette: true as const,
              bind: "ctrl+]",
              run: () => {
                if (context.ui.panel.current()?.name === TABS_PANEL) return context.ui.panel.close()
                openTabs(narrow())
              },
            },
            {
              id: "aryabhata.portfolio.open",
              title: "Portfolio",
              group: "Markets",
              palette: true as const,
              run: () => tryRun("paper"),
            },
          ],
        }))
        return null
      },
    })

    // Both layouts are registered now; each draws only once the server has said which one is on.
    void refreshAccount()
    registerPanel()
    registerRail()


    /** What the panel can do, for a chat (sessionID) or for home (no chat to ask in). */
    const panelActions = (sessionID?: string): PanelActions => ({
      read: (input) => call(() => rpc.tab({ ...input, scope: input.scope as Scope }, locationOf(sessionID))),
      run: (name, input) => void tryRun(name, input, { sessionID, panel: true }),
      ask: sessionID
        ? (text) =>
            void context.client.session.prompt({ sessionID, text }).catch((cause: unknown) =>
              context.ui.toast.show({ title: "Desk", message: messageOf(cause), variant: "warning" }),
            )
        : undefined,
      openSession: (id) => context.ui.router.navigate({ type: "session", sessionID: id }),
      cancelOrder: (id) =>
        void call(() => rpc.limit({ id, action: "cancel" }, locationOf(sessionID))).catch((cause: unknown) =>
          context.ui.toast.show({ title: "Cancel", message: messageOf(cause), variant: "warning" }),
        ),
    })

    function registerPanel() {
      context.ui.slot({
        append: "session.panel",
        render: (input) => (
          <Show when={state.panel && input.name === TABS_PANEL}>
            <PanelKeys input={input} context={context} />
            <TabsPanel
              theme={context.theme}
              width={input.width}
              version={state.version}
              actions={panelActions(input.sessionID)}
              keymap={context.keymap}
              focused={() => input.focused}
              scope={{ sessionID: input.sessionID }}
              tab={state.tabs[input.sessionID] ?? "markets"}
              onTab={(tab) =>
                setState((draft) => {
                  draft.tabs[input.sessionID] = tab
                })
              }
            />
          </Show>
        ),
      })
      context.ui.slot({
        append: "home.panel",
        render: (input) => (
          <Show when={state.panel}>
          <TabsPanel
            theme={context.theme}
            width={input.width}
            version={state.version}
            actions={panelActions()}
            keymap={context.keymap}
            focused={() => false}
            scope={{ sessionIDs: studyChats() }}
            tab={state.tabs.home ?? "theses"}
            onTab={(tab) =>
              setState((draft) => {
                draft.tabs.home = tab
              })
            }
          />
          </Show>
        ),
      })
      context.ui.slot({
        append: "tabs.right",
        render: () => (
          <Show when={state.panel && state.account}>
            {(account) => <AccountFigure theme={context.theme} account={account()} onOpen={() => void tryRun("paper")} />}
          </Show>
        ),
      })
    }

    context.ui.slot({
      append: "session.panel",
      render: (input) => (
        <Show when={input.name === PANEL && current(input.sessionID)}>
          {(result) => (
            <Panel
              input={input}
              result={result()}
              entry={history(input.sessionID)!}
              context={context}
              run={(name, args) => tryRun(name, args, { sessionID: input.sessionID, panel: true })}
              step={(by) => step(input.sessionID, by)}
            />
          )}
        </Show>
      ),
    })

    function registerRail() {
    context.ui.slot({
      append: "session.rail",
      render: (input) => (
        <Show when={state.panel === false}>
        <box width={input.width} height="100%">
        <Rail
          book={state.book}
          theses={state.theses?.theses}
          explored={state.explored[input.sessionID]}
          paper={state.paper}
          onMount={() => {
            // Load the book only while a rail is on screen, and keep it fresh while it stays.
            void refreshBook()
            void refreshExplored(input.sessionID)
            void refreshFocus(input.sessionID)
            const slow = setInterval(() => {
              void refreshBook()
              void refreshExplored(input.sessionID)
            }, BOOK_REFRESH_MS)
            // Focus is a local read; poll it often so the rail follows the desk.
            const fast = setInterval(() => void refreshFocus(input.sessionID), FOCUS_REFRESH_MS)
            return () => {
              clearInterval(slow)
              clearInterval(fast)
            }
          }}
          focus={state.focus[input.sessionID] ?? focusOf(history(input.sessionID))}
          width={input.width}
          theme={context.theme}
          run={(name, args) => tryRun(name, args, { sessionID: input.sessionID })}
        />
        </box>
        </Show>
      ),
    })
    }

    // The market in focus, beside the prompt; click to reopen it.
    context.ui.slot({
      append: "prompt.footer.status",
      render: (input) => (
        <Show when={input.sessionID && history(input.sessionID)?.ticker}>
          {(ticker) => (
            <Clickable theme={context.theme} onClick={() => tryRun("market", ticker(), { sessionID: input.sessionID })}>
              <text fg={context.theme.text.muted} wrapMode="none">
                {`◆ ${ticker()} ${price(history(input.sessionID!)?.price)}`}
              </text>
            </Clickable>
          )}
        </Show>
      ),
    })

  },
})

/** Keys while the tabs panel has focus: Esc returns to the chat, or closes the panel when it covers the chat. */
function PanelKeys(props: { input: PanelInput; context: Plugin.Context }) {
  props.context.keymap.layer(() => ({
    enabled: () => props.input.focused,
    commands: [
      {
        title: "Back to chat",
        group: "Markets",
        bind: "escape",
        run: () => (props.input.presentation === "fullscreen" ? props.input.close() : props.context.keymap.dispatch("pane.focus.left")),
      },
    ],
  }))
  return null
}

function Panel(props: {
  input: PanelInput
  result: Result
  entry: History
  context: Plugin.Context
  run: (name: string, input?: string) => void
  step: (by: number) => void
}) {
  const theme = props.context.theme
  const dimensions = useTerminalDimensions()
  const width = () => Math.max(30, props.input.width - 2)
  // The panel spans the terminal below the tab bar and above the status bar.
  const height = () => Math.max(12, dimensions().height - 6)
  const ticker = () => props.entry.ticker
  const isView = () => VIEWS.some((v) => v.fn === props.result.fn)
  const views = () => VIEWS.filter((v) => !("when" in v) || props.entry[v.when])
  const canBack = () => props.entry.index > 0
  const canForward = () => props.entry.index < props.entry.results.length - 1
  const chartRange = () => (props.result.data as { range?: string }).range ?? "1w"
  const focusKey = () => props.context.keymap.shortcuts("pane.focus.right")[0]

  props.context.keymap.layer(() => ({
    enabled: () => props.input.focused,
    commands: [
      { title: "Back", group: "Markets", bind: "left,h", run: () => props.step(-1) },
      { title: "Forward", group: "Markets", bind: "right,l", run: () => props.step(1) },
      { title: "Back to chat", group: "Markets", bind: "escape", run: () => props.context.keymap.dispatch("pane.focus.left") },
      ...VIEWS.map((view) => ({
        title: view.label,
        group: "Markets",
        bind: view.key,
        enabled: () => Boolean(ticker()) && views().includes(view),
        run: () => props.run(view.fn, view.fn === "chart" ? `${ticker()} ${chartRange()}` : ticker()),
      })),
      ...RANGES.map((range, i) => ({
        title: `Chart ${range}`,
        group: "Markets",
        bind: String(i + 1),
        enabled: () => Boolean(ticker()),
        run: () => props.run("chart", `${ticker()} ${range}`),
      })),
      { title: "Portfolio", group: "Markets", bind: "p", run: () => props.run("portfolio") },
      { title: "Refresh", group: "Markets", bind: "r", run: () => props.run(props.result.fn, lastInput(props.result, ticker())) },
    ],
  }))

  return (
    <box flexDirection="column" paddingLeft={1} paddingRight={1}>
      <box flexDirection="row" gap={1}>
        <Clickable theme={theme} onClick={() => canBack() && props.step(-1)}>
          <text fg={canBack() ? theme.text.base : theme.text.faint}>‹</text>
        </Clickable>
        <Clickable theme={theme} onClick={() => canForward() && props.step(1)}>
          <text fg={canForward() ? theme.text.base : theme.text.faint}>›</text>
        </Clickable>
        <text fg={theme.text.base} wrapMode="none">
          <b>{clip(props.result.title, width() - 6)}</b>
        </text>
      </box>
      <Show when={ticker() && isView()}>
        <box flexDirection="row" gap={1}>
          <For each={views()}>
            {(view) => (
              <Clickable
                theme={theme}
                onClick={() => props.run(view.fn, view.fn === "chart" ? `${ticker()} ${chartRange()}` : ticker())}
              >
                <text
                  fg={props.result.fn === view.fn ? theme.background.base : theme.text.muted}
                  bg={props.result.fn === view.fn ? theme.text.base : undefined}
                  wrapMode="none"
                >
                  {` ${view.label} `}
                </text>
              </Clickable>
            )}
          </For>
        </box>
      </Show>
      <box height={1} />
      <Widget
        result={props.result}
        width={width()}
        height={height() - 4}
        theme={theme}
        act={{ run: (name, input) => props.run(name, input) }}
      />
      <box flexGrow={1} />
      <text fg={theme.text.faint} wrapMode="none">
        {clip(
          props.input.focused
            ? `${ticker() && isView() ? `${views().map((v) => v.key).join(" ")} views · 1-4 range · ` : ""}←/→ history · r refresh · esc back to chat`
            : `Click rows and tabs${focusKey() ? ` · ${focusKey()} for keys` : ""}`,
          width(),
        )}
      </text>
    </box>
  )
}

/** The arguments that re-run a result: its ticker plus the chart range or book size it used. */
function lastInput(result: Result, ticker?: string) {
  const data = result.data as { query?: string; range?: string; size?: number }
  if (result.fn === "search") return data.query
  if (result.fn === "chart") return `${ticker ?? ""} ${data.range ?? ""}`.trim()
  if (result.fn === "book") return `${ticker ?? ""} ${data.size ?? ""}`.trim()
  if (result.fn === "market") return ticker
  return undefined
}

function messageOf(cause: unknown) {
  if (cause instanceof Error) return cause.message
  if (typeof cause === "object" && cause && "message" in cause) return String(cause.message)
  return String(cause)
}
