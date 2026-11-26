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
  type ChartData,
  type SearchData,
  type ThesisListData,
} from "@aryabhata/functions"
import { Definition } from "@aryabhata/plugin/rpc"
import { Plugin } from "@opencode/plugin/tui"
import type { PanelInput } from "@opencode/plugin/tui/context"
import { openUrl } from "@opencode/util/open"
import { useTerminalDimensions } from "@opentui/solid"
import { spawn } from "node:child_process"
import { createEffect, createResource, createSignal, For, on, onCleanup, onMount, Show } from "solid-js"
import { COMPANY_VIEWS, CompanyMarkets, CompanyPage, type CompanyData, type CompanyView, lastExchange } from "./pages/company"
import { type Chat, type HomeData, HomeBody } from "./pages/home"
import { type LiveData, RecoveryWords, SecretPrompt, type WalletActions } from "./pages/live"
import { type HoldingsData, PortfolioPage, type RecordData } from "./pages/portfolio"
import { type ThesisData, ThesisMarkets, ThesisPage } from "./pages/thesis"
import { AccountFigure, type PanelActions, type Scope, TabsPanel, type Tab } from "./panel"
import { FindMarkets } from "./search"
import { Rail } from "./rail"
import { open, summary } from "./research"
import { messageOf, Clickable, clip, RANGES, Widget } from "./widgets"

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
/** How often a company page reads what the desk has said. */
const CHAT_REFRESH_MS = 1_500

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
      /** A row to open in a chat's panel, asked for from outside it (Find markets). */
      requests: Record<string, { tab: Tab; open: string; at: number }>
    }>(
      "aryabhata.trading",
      { initial: { sessions: {}, explored: {}, focus: {}, tabs: {}, version: 0, requests: {} } },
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
              run: (input?: string) => {
                // With the new screens, search and portfolio open their new homes instead of the rail.
                const route = context.ui.router.current()
                if (state.panel && fn.name === "search") return void openFind(route.type === "session" ? route.sessionID : undefined, input?.trim() || undefined)
                if (state.panel && fn.name === "portfolio") return openPage("portfolio")
                tryRun(fn.name, input?.trim() || undefined)
              },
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

    // One terminal-size subscription for the whole plugin, made by the always-mounted app slot; every screen
    // and dialog reads it, so opening pages and dialogs never adds resize listeners.
    const [terminalSource, setTerminal] = createSignal<() => { width: number; height: number }>()
    const terminal = () => terminalSource()?.() ?? { width: context.renderer.width, height: context.renderer.height }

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
        setTerminal(() => dimensions)
        const narrow = () => dimensions().width < TABS_PANEL_MIN_TERMINAL
        // Leaving home for a chat or a page marks the visit, so the next run's briefing starts from then.
        createEffect(
          on(
            () => context.ui.router.current().type,
            (type, previousType) => {
              if (previousType !== "home" || type === "home") return
              const directory = context.data.location.default().directory
              void setHome((draft) => void (draft.lastSeen[directory] = Date.now()))
            },
          ),
        )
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
              if (!sessionID || context.ui.panel.current()) return
              openTabs(false)
              // The host focuses a panel when it opens; one that opens by itself leaves the keyboard in the chat.
              setTimeout(() => context.keymap.dispatch("pane.focus.left"), 0)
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
              id: "aryabhata.find",
              title: "Find markets",
              group: "Markets",
              palette: true as const,
              run: () => {
                const route = context.ui.router.current()
                void openFind(route.type === "session" ? route.sessionID : undefined)
              },
            },
            {
              id: "aryabhata.portfolio.open",
              title: "Portfolio",
              group: "Markets",
              palette: true as const,
              run: () => openPage("portfolio"),
            },
            {
              id: "aryabhata.live.open",
              title: "Trade live",
              group: "Markets",
              palette: true as const,
              run: () => {
                setLiveState((draft) => void (draft.account = "live"))
                openPage("portfolio")
              },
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


    /** The tickers a scope follows, for "in this chat" and "In this study" in Find markets. */
    const tickersOf = async (scope: Scope, sessionID?: string) => {
      const data = (await call(() => rpc.tab({ scope, tab: "markets" }, locationOf(sessionID)))) as { rows?: { ticker: string }[] }
      return new Set((data.rows ?? []).map((r) => r.ticker))
    }

    /**
     * Find markets: search, then add a market to this chat or open it in the panel. Outside a chat (home,
     * Portfolio) the first market added starts a new chat about it.
     */
    const openFind = async (sessionID?: string, initial?: string) => {
      const [chat, study] = await Promise.all([
        sessionID ? tickersOf({ sessionID }, sessionID) : Promise.resolve(new Set<string>()),
        tickersOf({ sessionIDs: studyChats() }, sessionID),
      ]).catch(() => [new Set<string>(), new Set<string>()] as const)
      let chatID = sessionID
      const add = async (ticker: string) => {
        const created = chatID
          ? undefined
          : await context.client.session.create({ title: ticker, location: { directory: context.data.location.default().directory } })
        chatID ??= created?.id
        const id = chatID!
        // Running the market command in the chat records the market in it, as if the trader opened it.
        await call(() => rpc.run({ name: "market", input: ticker, sessionID: id }, locationOf(id)))
        chat.add(ticker)
        setState((draft) => {
          draft.version++
        })
        if (created) {
          context.ui.dialog.clear()
          context.ui.router.navigate({ type: "session", sessionID: id })
        }
        return id
      }
      context.ui.dialog.show(() => (
        <FindMarkets
          context={context}
          initial={initial}
          width={Math.min(100, terminal().width - 8)}
          chat={chat}
          study={study}
          search={(query) => call(() => rpc.run({ name: "search", input: query, sessionID, quiet: true }, locationOf(sessionID))).then((r) => (r as Result).data as SearchData)}
          add={(ticker) =>
            void add(ticker).then(
              () => context.ui.toast.show({ title: "Find markets", message: sessionID ? `Added ${ticker} to this chat.` : `Started a chat about ${ticker}.`, variant: "info" }),
              (cause: unknown) => context.ui.toast.show({ title: "Find markets", message: messageOf(cause), variant: "warning" }),
            )
          }
          open={(ticker) =>
            void add(ticker).then((id) => {
              context.ui.dialog.clear()
              if (!context.ui.panel.current()) openTabs(false)
              setState((draft) => {
                draft.requests[id] = { tab: "markets", open: ticker, at: Date.now() }
              })
            })
          }
          close={() => context.ui.dialog.clear()}
        />
      ))
      context.ui.dialog.set({ size: "large" })
    }

    /** Asks how much, then puts the order to the desk in the chat; the desk proposes it on the order card. */
    const tradeViaDesk = async (sessionID: string, side: "buy" | "sell", ticker: string) => {
      const size = await context.ui.dialog.prompt({ title: side === "buy" ? "How much?" : "How many shares?", placeholder: side === "buy" ? "200 for shares, $500 for dollars" : "all, or a number of shares" })
      if (!size?.trim()) return
      const outcome = ticker.endsWith(".N") ? "No" : "Yes"
      await context.client.session
        .prompt({ sessionID, text: `${side === "buy" ? "Buy" : "Sell"} ${size.trim()} ${outcome} on ${ticker} on paper.` })
        .catch((cause: unknown) => context.ui.toast.show({ title: "Order", message: messageOf(cause), variant: "warning" }))
    }

    /** What the panel can do, for a chat (sessionID) or for home (no chat to ask in). */
    const panelActions = (sessionID?: string): PanelActions => ({
      read: (input) => call(() => rpc.tab({ ...input, scope: input.scope as Scope }, locationOf(sessionID))),
      // Over SSH there may be no browser to open: the address is shown so it can be copied.
      open: (url) => void openUrl(url).catch(() => context.ui.toast.show({ title: "Open this in a browser", message: url, variant: "info" })),
      chart: (ticker, range) => call(() => rpc.run({ name: "chart", input: `${ticker} ${range}`, quiet: true }, locationOf(sessionID))).then((r) => (r as Result).data as ChartData),
      run: (name, input) => {
        // A trade from the panel goes to the desk as a request, so it comes back as the one order card,
        // with Cancel first, like every other order.
        if ((name === "buy" || name === "sell") && sessionID && input) return void tradeViaDesk(sessionID, name, input)
        void tryRun(name, input, { sessionID, panel: true })
      },
      ask: sessionID
        ? (text) =>
            void context.client.session.prompt({ sessionID, text }).catch((cause: unknown) =>
              context.ui.toast.show({ title: "Desk", message: messageOf(cause), variant: "warning" }),
            )
        : undefined,
      openSession: (id) => context.ui.router.navigate({ type: "session", sessionID: id }),
      openThesis: (id) => openPage("thesis", { id }),
      find: () => void openFind(sessionID),
      cancelOrder: (id) =>
        void call(() => rpc.limit({ id, action: "cancel" }, locationOf(sessionID))).catch((cause: unknown) =>
          context.ui.toast.show({ title: "Cancel", message: messageOf(cause), variant: "warning" }),
        ),
    })

    // ----- pages: thesis and portfolio take the screen; home's content sits above the engine's prompt -----

    const [home, setHome] = context.storage.store<{ lastSeen: Record<string, number> }>("aryabhata.home", { initial: { lastSeen: {} } })
    /** Where a page was opened from, so "‹ back" returns there. */
    let previous: ReturnType<typeof context.ui.router.current> | undefined
    const [liveState, setLiveState] = context.storage.store<{ account: "paper" | "live" }>("aryabhata.live", { initial: { account: "paper" } })

    /**
     * The live wallet's actions. The key is created or imported here in the TUI and written straight to the
     * OS keychain; the server is only told to read the keychain again.
     */
    const walletActions = (): WalletActions => {
      const connect = () =>
        call(() => rpc.live({ action: "connect" }, locationOf())).catch((cause: unknown) =>
          context.ui.toast.show({ title: "Wallet", message: messageOf(cause), variant: "warning" }),
        )
      const secret = (title: string, description: string, placeholder: string) =>
        new Promise<string | undefined>((resolve) => {
          context.ui.dialog.show(() => (
            <SecretPrompt
              context={context}
              title={title}
              description={description}
              placeholder={placeholder}
              submit={(value) => {
                context.ui.dialog.clear()
                resolve(value)
              }}
              close={() => {
                context.ui.dialog.clear()
                resolve(undefined)
              }}
            />
          ))
        })
      return {
        create: () =>
          void (async () => {
            const { createKey } = await import("@aryabhata/signer/keychain")
            const made = await createKey()
            await new Promise<void>((resolve) =>
              context.ui.dialog.show(() => (
                <RecoveryWords
                  context={context}
                  address={made.address}
                  phrase={made.phrase}
                  done={() => {
                    context.ui.dialog.clear()
                    resolve()
                  }}
                />
              )),
            )
            await connect()
          })().catch((cause: unknown) => context.ui.toast.show({ title: "Wallet", message: messageOf(cause), variant: "warning" })),
        import: () =>
          void (async () => {
            const value = await secret(
              "Import a wallet",
              "Paste a private key (64 hex characters) or a seed phrase (12 or 24 words). It goes into your Mac's Keychain and is never shown to the desk.",
              "private key or seed phrase",
            )
            if (!value) return
            const { importKey } = await import("@aryabhata/signer/keychain")
            const address = await importKey(value)
            context.ui.toast.show({ title: "Wallet", message: `Imported ${address}. Connecting to Polymarket…`, variant: "info" })
            await connect()
          })().catch((cause: unknown) => context.ui.toast.show({ title: "Wallet", message: messageOf(cause), variant: "warning" })),
        builder: () =>
          void (async () => {
            const key = await secret("Builder API key", "From polymarket.com → Settings → Builders: the API key.", "API key")
            if (!key) return
            const secretValue = await secret("Builder API key", "The secret shown with it.", "secret")
            if (!secretValue) return
            const passphrase = await secret("Builder API key", "The passphrase shown with it.", "passphrase")
            if (!passphrase) return
            const { saveBuilderKey } = await import("@aryabhata/signer/keychain")
            await saveBuilderKey({ key: key.trim(), secret: secretValue.trim(), passphrase: passphrase.trim() })
            await connect()
          })().catch((cause: unknown) => context.ui.toast.show({ title: "Wallet", message: messageOf(cause), variant: "warning" })),
        remove: () =>
          void (async () => {
            const sure = await context.ui.dialog.select({
              title: "Remove this wallet from Aryabhata?",
              options: [
                { title: "Keep it", value: false },
                { title: "Remove the key from the Keychain", value: true, description: "Funds stay on Polymarket. You need the key or the 12 words to use them again." },
              ],
            })
            if (!sure) return
            const { forgetKey } = await import("@aryabhata/signer/keychain")
            await forgetKey()
            await connect()
          })().catch((cause: unknown) => context.ui.toast.show({ title: "Wallet", message: messageOf(cause), variant: "warning" })),
        retry: () => void connect(),
        cancel: (id) =>
          void call(() => rpc.live({ action: "cancel", orderId: id }, locationOf())).then(
            () => context.ui.toast.show({ title: "Live order", message: "Cancelled on Polymarket.", variant: "success" }),
            (cause: unknown) => context.ui.toast.show({ title: "Live order", message: messageOf(cause), variant: "warning" }),
          ),
      }
    }
    const openPage = (name: "thesis" | "portfolio" | "company", data?: Record<string, string>) => {
      const route = context.ui.router.current()
      if (route.type !== "plugin") previous = { ...route }
      context.ui.dialog.clear()
      context.ui.router.navigate({ type: "plugin", name, data })
    }
    const back = () => context.ui.router.navigate(previous ?? { type: "home" })

    /**
     * Where home's briefing starts: the last time the trader left home in this study, read once per run so
     * that re-rendering home never moves it (and never asks for a new briefing).
     */
    const sinceByDirectory = new Map<string, Date>()
    const sinceOf = (directory: string) => {
      const known = sinceByDirectory.get(directory)
      if (known) return known
      const since = new Date(home.lastSeen[directory] ?? Date.now() - 24 * 60 * 60 * 1000)
      sinceByDirectory.set(directory, since)
      return since
    }

    /** Starts a chat in the study with a first message, and opens it. */
    const startChat = async (text: string, title?: string) => {
      const session = await context.client.session.create({ title, location: { directory: context.data.location.default().directory } })
      context.ui.router.navigate({ type: "session", sessionID: session.id })
      await context.client.session.prompt({ sessionID: session.id, text })
    }
    const tryStart = (text: string, title?: string) =>
      void startChat(text, title).catch((cause: unknown) => context.ui.toast.show({ title: "Desk", message: messageOf(cause), variant: "warning" }))

    /** Opens a file in the trader's editor ($VISUAL or $EDITOR), with the TUI stepped aside until it closes. */
    const editFile = async (file: string) => {
      const editor = process.env.VISUAL || process.env.EDITOR
      if (!editor) return context.ui.toast.show({ title: "Edit", message: `Set $VISUAL or $EDITOR to edit ${file}`, variant: "warning" })
      await context.renderer.suspend()
      try {
        await new Promise<void>((resolve) => {
          const parts = editor.split(" ")
          const child = spawn(parts[0]!, [...parts.slice(1), file], { stdio: "inherit" })
          child.on("error", () => resolve())
          child.on("exit", () => resolve())
        })
      } finally {
        await context.renderer.resume()
      }
      // The store reads an edited thesis file back the next time the thesis is read.
      setState((draft) => {
        draft.version++
      })
    }

    /** The study's chats for home: title, time and the last line said, newest first. */
    const homeChats = (): Chat[] => {
      const directory = context.data.location.default().directory
      return context.data.session
        .list()
        .filter((s) => !s.parentID && !s.time.archived && s.location.directory === directory)
        .sort((a, b) => b.time.updated - a.time.updated)
        .map((s) => ({ id: s.id, title: s.title || "Untitled chat", updated: s.time.updated, last: lastLine(s.id) }))
    }
    const lastLine = (sessionID: string) => {
      const said = context.data.session.message
        .list(sessionID)
        .flatMap((m) =>
          m.type === "user"
            ? [`You: ${m.text}`]
            : m.type === "assistant"
              ? m.content.flatMap((part) => (part.type === "text" && part.text.trim() ? [`Desk: ${part.text}`] : []))
              : [],
        )
        .at(-1)
      // One plain line: Markdown marks (**bold**, `code`, # headings) are dropped.
      return said?.replace(/[*_`#>]+/g, "").replace(/\s+/g, " ").trim()
    }

    const tabsPanel = (scope: Scope, key: string, sessionID?: string, markets?: Parameters<typeof TabsPanel>[0]["markets"]) => (
      <box width={TABS_PANEL_WIDTH} flexShrink={0} height="100%" backgroundColor={context.theme.background.raised.base} border={["left"]} borderColor={context.theme.border.base}>
        <TabsPanel
          theme={context.theme}
          width={TABS_PANEL_WIDTH - 1}
          version={state.version}
          actions={panelActions(sessionID)}
          keymap={context.keymap}
          focused={() => false}
          scope={scope}
          tab={state.tabs[key] ?? "markets"}
          markets={markets}
          request={state.requests[key]}
          onTab={(tab) =>
            setState((draft) => {
              draft.tabs[key] = tab
            })
          }
        />
      </box>
    )

    context.ui.router.register({
      name: "thesis",
      render: (input) => {
        const id = () => String(input.data?.id ?? "")
        const dimensions = terminal
        const [data] = createResource(
          () => ({ id: id(), version: state.version }),
          (key) => call(() => rpc.page({ page: "thesis", id: key.id }, locationOf())) as Promise<ThesisData>,
        )
        const thesis = () => {
          const value = data.state === "errored" ? undefined : data.latest
          return value && "thesis" in value ? value : undefined
        }
        context.keymap.layer(() => ({
          commands: [
            { title: "Back", group: "Thesis", bind: "escape", run: back },
            { title: "Edit thesis", group: "Thesis", bind: "ctrl+e", run: () => thesis() && void editFile(thesis()!.thesis.file) },
          ],
        }))
        return (
          <ThesisPage
            context={context}
            data={thesis()}
            back={back}
            openMarket={(eventId) =>
              setState((draft) => {
                draft.requests[`thesis:${id()}`] = { tab: "markets", open: eventId, at: Date.now() }
              })
            }
            edit={(file) => void editFile(file)}
            ask={(text) => tryStart(text, thesis()?.thesis.title)}
            wide={dimensions().width >= TABS_PANEL_MIN_TERMINAL}
            panel={tabsPanel({ thesisID: id() }, `thesis:${id()}`, undefined, {
              view: <ThesisMarkets theme={context.theme} data={thesis()} cancelOrder={(o) => panelActions().cancelOrder(o)} />,
              action: {
                label: "Trade on this thesis",
                note: "on paper",
                run: () => {
                  // No chat on a thesis page: the order starts one, named after the thesis, so it reaches the desk's order card.
                  const current = thesis()
                  const ticker = current?.markets[0]?.ticker
                  if (!current || !ticker) return
                  void context.ui.dialog.prompt({ title: "How much?", placeholder: "200 for shares, $500 for dollars" }).then((size) => {
                    if (size?.trim()) tryStart(`Buy ${size.trim()} Yes on ${ticker} on paper, for the thesis "${current.thesis.title}".`, current.thesis.title)
                  })
                },
              },
            })}
          />
        )
      },
    })

    // ----- company pages -----

    /** The chat each company's page talks in, so a question asked there continues the same one. */
    const [companies, setCompanies] = context.storage.store<{ chats: Record<string, string> }>("aryabhata.company", { initial: { chats: {} } })

    const openCompany = async (input?: string) => {
      const ticker = (input ?? (await context.ui.dialog.prompt({ title: "Company page", placeholder: "a US ticker, such as ORCL" })))?.trim().split(/\s+/)[0]
      if (ticker) openPage("company", { ticker: ticker.toUpperCase() })
    }

    const askCompany = async (ticker: string, name: string, text: string) => {
      const known = companies.chats[ticker]
      // A chat the trader has since deleted is replaced by a new one.
      const alive =
        known !== undefined &&
        (context.data.session.get(known) !== undefined ||
          (await context.client.session.get({ sessionID: known }).then(
            () => true,
            () => false,
          )))
      const sessionID = alive
        ? known!
        : (await context.client.session.create({ title: `${name} (${ticker})`, location: { directory: context.data.location.default().directory } })).id
      if (sessionID !== known) {
        // Linked before the first message, so the desk knows which company it is about.
        await call(() => rpc.model({ action: "link", ticker, sessionID }, locationOf()))
        await setCompanies((draft) => void (draft.chats[ticker] = sessionID))
      }
      await context.client.session.prompt({ sessionID, text })
    }

    context.ui.router.register({
      name: "company",
      render: (input) => {
        const ticker = () => String(input.data?.ticker ?? "")
        const dimensions = terminal
        const [view, setView] = createSignal<CompanyView>("overview")
        const sessionID = () => companies.chats[ticker()]
        // Read from the server: the app's own copy keeps messages only for chats that are open on screen.
        const [said, { refetch }] = createResource(sessionID, (id) =>
          context.client.message.list({ sessionID: id, limit: 40, order: "desc" }).then((page) => lastExchange(page.data.toReversed())),
        )
        const timer = setInterval(() => sessionID() && void refetch(), CHAT_REFRESH_MS)
        onCleanup(() => clearInterval(timer))
        const [data] = createResource(
          () => ({ ticker: ticker(), version: state.version }),
          (key) => call(() => rpc.page({ page: "company", id: key.ticker }, locationOf())) as Promise<CompanyData>,
        )
        const company = () => {
          // The read for another ticker is still held right after a switch: never draw it under this one.
          const value = data.state === "errored" ? undefined : data.latest
          return value?.company.ticker === ticker() ? value : undefined
        }
        context.keymap.layer(() => ({
          commands: [
            { title: "Back", group: "Company", bind: "escape", run: back },
            { title: "Next view", group: "Company", bind: "tab", run: () => setView((v) => COMPANY_VIEWS[(COMPANY_VIEWS.indexOf(v) + 1) % COMPANY_VIEWS.length]!) },
          ],
        }))
        const wide = () => dimensions().width >= TABS_PANEL_MIN_TERMINAL
        const warn = (cause: unknown) => context.ui.toast.show({ title: ticker(), message: messageOf(cause), variant: "warning" })
        return (
          <CompanyPage
            theme={context.theme}
            ticker={ticker()}
            view={view()}
            data={company()}
            error={data.state === "errored" ? data.error : undefined}
            said={said.state === "errored" ? undefined : said.latest}
            actions={{
              back,
              onView: setView,
              open: (url) => panelActions().open(url),
              ask: (text) => void askCompany(ticker(), company()?.company.shortName ?? ticker(), text).catch(warn),
              openChat: sessionID() ? () => context.ui.router.navigate({ type: "session", sessionID: sessionID()! }) : undefined,
              undo: (since) => void call(() => rpc.model({ action: "undo", ticker: ticker(), since }, locationOf())).catch(warn),
            }}
            wide={wide()}
            width={Math.max(40, dimensions().width - (wide() ? TABS_PANEL_WIDTH : 0) - 6)}
            study={context.data.location.default().directory.split("/").filter(Boolean).at(-1) ?? ""}
            account={state.account}
            onAccount={() => openPage("portfolio")}
            model={context.ui.model.current()}
            panel={tabsPanel({ sessionIDs: sessionID() ? [sessionID()!] : [] }, `company:${ticker()}`, sessionID(), {
              view: (
                <CompanyMarkets
                  theme={context.theme}
                  data={company()}
                  openMarket={(market) =>
                    setState((draft) => {
                      draft.requests[`company:${ticker()}`] = { tab: "markets", open: market, at: Date.now() }
                    })
                  }
                />
              ),
              action: { label: "Search all markets", note: "", run: () => void openFind(sessionID()) },
            })}
          />
        )
      },
    })

    context.ui.slot({
      append: "app",
      render() {
        context.keymap.layer(() => ({
          mode: "global",
          commands: [
            {
              id: "aryabhata.company.open",
              title: "Company page",
              description: "A company's filings, dates, news and model · /company ORCL",
              group: "Markets",
              palette: true as const,
              suggested: true,
              slash: { name: "company", arguments: true as const },
              run: (input?: string) => void openCompany(input?.trim() || undefined),
            },
          ],
        }))
        return null
      },
    })

    context.ui.router.register({
      name: "portfolio",
      render: () => {
        const dimensions = terminal
        const [view, setView] = createSignal<"holdings" | "record">("holdings")
        context.keymap.layer(() => ({
          commands: [
            { title: "Back", group: "Portfolio", bind: "escape", run: back },
            { title: "Holdings or Record", group: "Portfolio", bind: "tab", run: () => setView((v) => (v === "holdings" ? "record" : "holdings")) },
          ],
        }))
        const [holdings] = createResource(
          () => (view() === "holdings" ? state.version + 1 : 0),
          (key) => (key ? (call(() => rpc.page({ page: "holdings" }, locationOf())) as Promise<HoldingsData>) : Promise.resolve(undefined)),
        )
        const [record] = createResource(
          () => (view() === "record" ? state.version + 1 : 0),
          (key) => (key ? (call(() => rpc.page({ page: "record" }, locationOf())) as Promise<RecordData>) : Promise.resolve(undefined)),
        )
        const [live] = createResource(
          () => (view() === "holdings" && liveState.account === "live" ? state.version + 1 : 0),
          (key) => (key ? (call(() => rpc.page({ page: "live" }, locationOf())) as Promise<LiveData>) : Promise.resolve(undefined)),
        )
        return (
          <PortfolioPage
            context={context}
            view={view()}
            onView={setView}
            // A failed read throws when read, so errors are passed on to be shown in its place.
            holdings={holdings.state === "errored" ? undefined : holdings.latest}
            record={record.state === "errored" ? undefined : record.latest}
            error={[holdings, record, live].find((r) => r.state === "errored")?.error}
            back={back}
            cancelOrder={(id) => panelActions().cancelOrder(id)}
            tradeLive={() => setLiveState((draft) => void (draft.account = "live"))}
            account={liveState.account}
            onAccount={(account) => setLiveState((draft) => void (draft.account = account))}
            live={live.state === "errored" ? undefined : live.latest}
            wallet={walletActions()}
            wide={dimensions().width >= TABS_PANEL_MIN_TERMINAL}
            width={dimensions().width}
            panel={tabsPanel({ sessionIDs: studyChats() }, "home")}
          />
        )
      },
    })

    context.ui.slot({
      append: "home.body",
      render: (input) => {
        // Home switches to this layout only while the new panel is on.
        createEffect(() => input.setActive(state.panel === true))
        const dimensions = terminal
        const directory = context.data.location.default().directory
        const since = sinceOf(directory)
        const chats = () => homeChats()
        // The last lines come from each chat's messages, read once for the newest chats.
        for (const chat of chats().slice(0, 20)) void context.data.session.message.sync(chat.id).catch(() => undefined)
        const [data] = createResource(
          () => (input.active ? { sessionIDs: chats().map((c) => c.id), version: state.version } : undefined),
          (key) => call(() => rpc.page({ page: "home", sessionIDs: key.sessionIDs, since: since.getTime() }, locationOf())) as Promise<HomeData>,
        )
        return (
          <Show when={input.active}>
            <Show when={data.state === "errored"}>
              <text fg={context.theme.text.feedback.error.base} wrapMode="word">
                {`Could not read home: ${messageOf(data.error)}`}
              </text>
            </Show>
            <HomeBody
              theme={context.theme}
              width={Math.max(40, dimensions().width - (dimensions().width >= TABS_PANEL_MIN_TERMINAL ? TABS_PANEL_WIDTH : 0) - 6)}
              // A failed read throws when read; show the error above instead.
              data={data.state === "errored" ? undefined : data.latest}
              chats={chats()}
              since={since}
              openChat={(id) => context.ui.router.navigate({ type: "session", sessionID: id })}
              start={(question) => tryStart(question)}
            />
          </Show>
        )
      },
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
              request={state.requests[input.sessionID]}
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
            {(account) => <AccountFigure theme={context.theme} account={account()} onOpen={() => openPage("portfolio")} />}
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
        <Show when={input.sessionID}>
          {(sessionID) => (
            <FocusChip
              theme={context.theme}
              focus={() => state.focus[sessionID()] ?? focusOf(history(sessionID()))}
              refresh={() => void refreshFocus(sessionID())}
              open={(ticker) => tryRun("market", ticker, { sessionID: sessionID() })}
            />
          )}
        </Show>
      ),
    })

  },
})

/** The market in focus and its price, read again every few seconds while it is on screen. */
function FocusChip(props: {
  theme: Plugin.Context["theme"]
  focus: () => { ticker: string; price?: number } | undefined
  refresh: () => void
  open: (ticker: string) => void
}) {
  onMount(() => {
    props.refresh()
    const timer = setInterval(() => props.refresh(), FOCUS_REFRESH_MS)
    onCleanup(() => clearInterval(timer))
  })
  return (
    <Show when={props.focus()}>
      {(focus) => (
        <Clickable theme={props.theme} onClick={() => props.open(focus().ticker)}>
          <text fg={props.theme.text.muted} wrapMode="none">
            {`◆ ${focus().ticker} ${price(focus().price)}`}
          </text>
        </Clickable>
      )}
    </Show>
  )
}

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
