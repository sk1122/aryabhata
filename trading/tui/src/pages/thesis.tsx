import type { readPage } from "@aryabhata/functions"
import type { InputRenderable } from "@opentui/core"
import type { Plugin } from "@opencode/plugin/tui"
import { For, type JSX, Show } from "solid-js"
import { cents, longDate, Money, Muted, outcomeOf, plural, round, Rule, Section, shortDate, time } from "../panel"
import { Clickable } from "../widgets"

/**
 * The thesis page (screen 6): the thesis as a document you read and edit, with the panel beside it
 * scoped to the thesis. Its Markets tab shows the thesis's P&L, its markets and its trades.
 */

type Theme = Plugin.Context["theme"]
export type ThesisData = Extract<Awaited<ReturnType<typeof readPage>>, { page: "thesis"; thesis: unknown }>

export function ThesisPage(props: {
  context: Plugin.Context
  data?: ThesisData
  back: () => void
  /** A market named in the document was clicked: open it in the panel. */
  openMarket: (eventId: string) => void
  edit: (file: string) => void
  ask: (text: string) => void
  panel: JSX.Element
  wide: boolean
}) {
  const t = () => props.context.theme
  let input: InputRenderable | undefined
  return (
    <box flexDirection="row" flexGrow={1} minHeight={0}>
      <box flexDirection="column" flexGrow={1} minWidth={0} paddingLeft={2} paddingRight={2} paddingTop={1}>
        <Clickable theme={t()} onClick={props.back}>
          <text fg={t().text.muted} wrapMode="none">
            {"‹ back to chat"}
          </text>
        </Clickable>
        <box height={1} />
        <Show when={props.data} fallback={<Muted theme={t()} text="Loading…" />}>
          {(data) => (
            <>
              <box flexDirection="row" justifyContent="space-between" gap={2} flexShrink={0}>
                <text fg={t().text.muted} wrapMode="none" flexGrow={1} minWidth={0} truncate>
                  {[
                    data().thesis.status === "draft" ? "forming" : data().thesis.status,
                    `saved ${shortDate(data().thesis.createdAt)}`,
                    `edited ${shortDate(data().thesis.updatedAt)}`,
                    `theses/${data().thesis.file.split("/").at(-1)}`,
                  ].join(" · ")}
                </text>
                <Clickable theme={t()} onClick={() => props.edit(data().thesis.file)}>
                  <text fg={t().text.link} wrapMode="none">
                    edit
                  </text>
                </Clickable>
              </box>
              <box paddingTop={1} flexShrink={0}>
                <Rule theme={t()} />
              </box>
              <scrollbox flexGrow={1} minHeight={0} scrollbarOptions={{ visible: false }}>
                <box flexDirection="column" paddingTop={1} maxWidth={88}>
                  <text fg={t().text.base} wrapMode="word">
                    <b>{data().thesis.title}</b>
                  </text>
                  <Show when={data().thesis.kill || data().thesis.horizon}>
                    <box border={["left"]} borderColor={t().text.feedback.warning.base} paddingLeft={1} marginTop={1}>
                      <text fg={t().text.base} wrapMode="word">
                        <Show when={data().thesis.kill}>
                          <b>Wrong if </b>
                          {`${data().thesis.kill}${data().thesis.kill?.endsWith(".") ? "" : "."} `}
                        </Show>
                        <Show when={data().thesis.horizon}>{`Horizon: ${data().thesis.horizon}.`}</Show>
                      </text>
                    </box>
                  </Show>
                  <box height={1} />
                  <Show when={data().thesis.body.trim()} fallback={<Muted theme={t()} text="No document yet. Edit the file to write one." />}>
                    {/* Market names in the document are links; a click on one opens it in the panel instead of
                        the browser, so it is caught here before the app's own link handling. */}
                    <box
                      onMouseUp={(event) => {
                        const url = props.context.renderer.getLinkAt(event.x, event.y)
                        if (!url?.startsWith(MARKET_LINK)) return
                        event.stopPropagation()
                        props.openMarket(url.slice(MARKET_LINK.length))
                      }}
                    >
                      <markdown
                        content={linkMarkets(data().thesis.body, data().markets)}
                        syntaxStyle={props.context.markdown.syntax()}
                        conceal
                        internalBlockMode="top-level"
                        fg={t().text.base}
                      />
                    </box>
                  </Show>
                  <Show when={data().thesis.outcome}>
                    {(outcome) => <Muted theme={t()} text={`Score: ${outcome() === "right" ? "right" : "wrong"} once its markets resolved.`} />}
                  </Show>
                </box>
              </scrollbox>
              <box flexDirection="column" paddingTop={1} paddingBottom={1} flexShrink={0}>
                <box border={["left"]} borderColor={t().text.link} backgroundColor={t().background.raised.base} paddingLeft={2} paddingRight={2} flexDirection="column">
                  <input
                    ref={(node: InputRenderable) => (input = node)}
                    placeholder="Ask anything…"
                    textColor={t().text.base}
                    focusedTextColor={t().text.base}
                    placeholderColor={t().text.faint}
                    cursorColor={t().text.base}
                    onSubmit={() => {
                      const text = input?.value.trim()
                      if (!text) return
                      input!.value = ""
                      props.ask(text)
                    }}
                  />
                  <text wrapMode="none">
                    <span style={{ fg: t().text.link }}>Desk</span>
                    <span style={{ fg: t().text.muted }}> · asks in a new chat about this thesis</span>
                  </text>
                </box>
              </box>
            </>
          )}
        </Show>
      </box>
      <Show when={props.wide}>{props.panel}</Show>
    </box>
  )
}

/** The panel's Markets tab on a thesis page: its P&L, each market with price, forecast, position and order, then its trades. */
export function ThesisMarkets(props: {
  theme: Theme
  data?: ThesisData
  cancelOrder: (id: number) => void
}) {
  const t = () => props.theme
  return (
    <Show when={props.data} fallback={<Muted theme={t()} text="Loading…" />}>
      {(data) => (
        <box flexDirection="column">
          <text wrapMode="none">
            <span style={{ fg: t().text.muted }}>Paper P&amp;L  </span>
            <Money theme={t()} value={data().pnl.open + data().pnl.realised} />
            <span style={{ fg: t().text.muted }}>{`   ${plural(data().pnl.positions, "position")} · ${plural(data().pnl.trades, "trade")}`}</span>
          </text>
          <Section theme={t()} title="MARKETS">
            <For each={data().markets} fallback={<Muted theme={t()} text="This thesis names no markets." />}>
              {(m) => (
                <box flexDirection="column" paddingBottom={1}>
                  <text fg={t().text.link} wrapMode="word">
                    {m.question}
                  </text>
                  <text wrapMode="none">
                    <span style={{ fg: t().text.muted }}>Yes </span>
                    <span style={{ fg: t().text.base }}>
                      <b>{cents(m.yes)}</b>
                    </span>
                    <Show when={m.forecast}>
                      {(f) => (
                        <>
                          <span style={{ fg: t().text.muted }}>   forecast </span>
                          <span style={{ fg: t().text.base }}>
                            <b>{`${Math.round(f().probability * 100)}%`}</b>
                          </span>
                        </>
                      )}
                    </Show>
                  </text>
                  <Show when={m.position} fallback={<Muted theme={t()} text="no position" />}>
                    {(p) => (
                      <text wrapMode="none">
                        <span style={{ fg: t().text.feedback.warning.base }}>{`${round(p().shares)} ${outcomeOf(m.ticker)} @ ${cents(p().avgCost)}  `}</span>
                        <Money theme={t()} value={p().pnl} />
                      </text>
                    )}
                  </Show>
                  <For each={m.orders}>
                    {(o) => (
                      <box flexDirection="row">
                        <text wrapMode="none">
                          <span style={{ fg: t().text.muted }}>order  </span>
                          <span style={{ fg: t().text.base }}>{`${o.side === "buy" ? "Buy" : "Sell"} ${round(o.shares)} ${outcomeOf(m.ticker)} @ ${cents(o.limitPrice)}  `}</span>
                        </text>
                        <Clickable theme={t()} onClick={() => props.cancelOrder(o.id)}>
                          <text fg={t().text.link} wrapMode="none">
                            cancel
                          </text>
                        </Clickable>
                      </box>
                    )}
                  </For>
                </box>
              )}
            </For>
          </Section>
          <Section theme={t()} title="TRADES">
            <For each={data().trades.slice(0, 12)} fallback={<Muted theme={t()} text="No trades on this thesis yet." />}>
              {(trade) => (
                <box flexDirection="column" paddingBottom={1}>
                  <text fg={t().text.base} wrapMode="none">
                    {`${trade.side === "buy" ? "Bought" : "Sold"} ${round(trade.shares)} ${outcomeOf(trade.ticker)} @ ${cents(trade.price)}`}
                  </text>
                  <text wrapMode="none">
                    <span style={{ fg: t().text.link }}>{trade.ticker ?? ""}</span>
                    <span style={{ fg: t().text.muted }}>{` · ${shortDate(trade.at)} ${time(trade.at)} · paper`}</span>
                  </text>
                </box>
              )}
            </For>
          </Section>
        </box>
      )}
    </Show>
  )
}

const MARKET_LINK = "aryabhata-market:"

/**
 * Turns the thesis's markets into links wherever the document names them, by question or by ticker
 * (with or without its outcome suffix). Text already inside a link or code is left alone.
 */
export function linkMarkets(body: string, markets: { eventId?: string; ticker?: string; question: string }[]) {
  const names = markets.flatMap((m) =>
    m.eventId
      ? [m.question, m.ticker, m.ticker?.replace(/\.[A-Z0-9]+$/, "")].flatMap((name) => (name && name.length > 5 ? [{ name, eventId: m.eventId! }] : []))
      : [],
  )
  // Longest names first, so a ticker with its suffix wins over the same ticker without it.
  const sorted = names.toSorted((a, b) => b.name.length - a.name.length)
  if (!sorted.length) return body
  const pattern = new RegExp(`(\\[[^\\]]*\\]\\([^)]*\\)|\`[^\`]*\`)|(${sorted.map((n) => escape(n.name)).join("|")})`, "g")
  return body.replace(pattern, (match, skip: string | undefined, name: string | undefined) => {
    if (skip || !name) return match
    const found = sorted.find((n) => n.name === name)
    return found ? `[${name}](${MARKET_LINK}${found.eventId})` : match
  })
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

export { longDate }
