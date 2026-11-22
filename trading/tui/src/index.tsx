import { defaultRegistry, price, type PortfolioData, type Result, type SearchData } from "@aryabhata/functions"
import { Definition } from "@aryabhata/plugin/rpc"
import { Plugin } from "@opencode/plugin/tui"
import type { PanelInput } from "@opencode/plugin/tui/context"
import { useTerminalDimensions } from "@opentui/solid"
import { For, Show } from "solid-js"
import { Rail } from "./rail"
import { Clickable, clip, RANGES, Widget } from "./widgets"

const PANEL = "aryabhata.market"
const MARKETS_CHAT = "Markets"
const HISTORY = 30
const BOOK_REFRESH_MS = 60_000

/** The views a market can be shown in, as panel tabs and keys. */
const VIEWS = [
  { fn: "market", label: "Overview", key: "o" },
  { fn: "chart", label: "Chart", key: "c" },
  { fn: "book", label: "Book", key: "b" },
] as const

interface History {
  results: Result[]
  index: number
  /** Ticker of the market the chat is looking at, for the status bar and the view tabs. */
  ticker?: string
  price?: number
}

/**
 * TUI half of the trading plugin.
 * - Slash commands run on the server through the trading RPC, so the TUI and the agent tools read one store.
 * - Results open in the session side panel, which keeps a back/forward history, view tabs and clickable rows.
 * - Each result is also added to the chat as a synthetic message, so the agent knows what the trader looked at.
 */
export default Plugin.define({
  id: "aryabhata.trading",
  setup(context) {
    const rpc = context.client.rpc(Definition)
    const [state, setState] = context.storage.memory<{ sessions: Record<string, History>; book?: PortfolioData }>(
      "aryabhata.trading",
      { initial: { sessions: {} } },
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
      call(() => rpc.run({ name: "portfolio" }, locationOf())).then(
        (result) =>
          setState((draft) => {
            draft.book = (result as Result).data as PortfolioData
          }),
        () => undefined,
      )

    const run = async (name: string, input?: string, from: { sessionID?: string; panel?: boolean } = {}) => {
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
      context.ui.panel.open(PANEL)
      // Keep typing in the chat unless the trader is working in the panel.
      if (!from.panel) context.keymap.dispatch("pane.focus.left")
      if (name === "search" && !from.panel) void pick(result.data as SearchData, sessionID)
      if (name === "account" || name === "portfolio") void refreshBook()
      void context.client.session
        .synthetic({
          sessionID,
          text: `[/${name}${input ? ` ${input}` : ""}]\n${result.text}`,
          description: result.notice,
          metadata: { source: "aryabhata", fn: result.fn },
          resume: false,
        })
        .catch(() => undefined)
      return result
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
        const data = result.data as { ticker?: string; quote?: { mid?: number }; last?: number; mid?: number }
        if (data.ticker) {
          entry.ticker = data.ticker
          entry.price = data.quote?.mid ?? data.last ?? data.mid ?? entry.price
        }
      })

    const step = (sessionID: string, by: number) =>
      setState((draft) => {
        const entry = draft.sessions[sessionID]
        if (!entry) return
        entry.index = Math.min(entry.results.length - 1, Math.max(0, entry.index + by))
      })

    /** A picker over the search results; choosing one opens it. */
    const pick = async (data: SearchData, sessionID: string) => {
      if (data.markets.length === 0) return
      const chosen = await context.ui.dialog.select({
        title: `Markets for “${data.query}”`,
        placeholder: "Filter",
        options: data.markets.map((market) => ({
          title: `${price(market.outcomes.find((o) => o.ticker === market.ticker)?.mid).padStart(6)}  ${market.title}`,
          value: market.ticker,
          description: market.outcomes.map((o) => `${o.outcome ?? "?"} ${price(o.mid)}`).join(" · "),
          footer: market.ticker.replace(/\.[A-Z0-9]+$/, ""),
        })),
      })
      if (chosen) await tryRun("market", chosen, { sessionID })
    }

    /** The most recent Markets chat, or a new one. */
    const marketsChat = async () => {
      const existing = context.data.session
        .list()
        .filter((s) => s.title === MARKETS_CHAT && !s.parentID && !s.time.archived)
        .sort((a, b) => b.time.updated - a.time.updated)[0]
      const sessionID = existing?.id ?? (await context.client.session.create({ title: MARKETS_CHAT })).id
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

    context.ui.slot({
      append: "session.rail",
      render: (input) => (
        <Rail
          book={state.book}
          onMount={() => {
            // Load the book only while a rail is on screen, and keep it fresh while it stays.
            void refreshBook()
            const timer = setInterval(() => void refreshBook(), BOOK_REFRESH_MS)
            return () => clearInterval(timer)
          }}
          focus={
            history(input.sessionID)?.ticker
              ? { ticker: history(input.sessionID)!.ticker!, price: history(input.sessionID)!.price }
              : undefined
          }
          width={input.width}
          theme={context.theme}
          run={(name, args) => tryRun(name, args, { sessionID: input.sessionID })}
        />
      ),
    })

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
  const canBack = () => props.entry.index > 0
  const canForward = () => props.entry.index < props.entry.results.length - 1
  const chartRange = () => (props.result.data as { range?: string }).range ?? "1w"
  const focusKey = () => props.context.keymap.shortcuts("pane.focus.right")[0]

  props.context.keymap.layer(() => ({
    enabled: () => props.input.focused,
    commands: [
      { title: "Back", group: "Markets", bind: "left,h", run: () => props.step(-1) },
      { title: "Forward", group: "Markets", bind: "right,l", run: () => props.step(1) },
      ...VIEWS.map((view) => ({
        title: view.label,
        group: "Markets",
        bind: view.key,
        enabled: () => Boolean(ticker()),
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
          <For each={VIEWS}>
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
            ? "←/→ history · o c b views · 1-4 range · p portfolio · r refresh"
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
