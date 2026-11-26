import type { Plugin } from "@opencode/plugin/tui"
import type { InputRenderable } from "@opentui/core"
import type { JSX } from "solid-js"
import { createSignal, For, Match, onCleanup, onMount, Show, Switch } from "solid-js"
import { dollars, Muted, Rule } from "../panel"
import { clip, Clickable, messageOf } from "../widgets"
import { type CompanyActions, type CompanyData, type CompanyView, Chip, COMPANY_VIEWS, day, Link, Pair, type Theme, VIEW_LABEL } from "./company/shared"
import { Model } from "./company/model"
import { Overview, Filings } from "./company/overview"
import { Table, Legend } from "./company/table"

/**
 * A company's page (screens 17 and 18): what it is, what is coming, its filings and reported figures, and
 * its model. The input talks to the desk about this company without leaving the page.
 */

export { COMPANY_VIEWS, type CompanyActions, type CompanyData, type CompanyView } from "./company/shared"
export { CompanyMarkets } from "./company/markets"

type Message = Awaited<ReturnType<Plugin.Context["client"]["message"]["list"]>>["data"][number]

/** What was last asked on a company's page and what the desk has said since, in plain words. */
export function lastExchange(messages: readonly Message[]) {
  const at = messages.findLastIndex((m) => m.type === "user" && m.text.trim())
  const asked = messages[at]
  if (asked?.type !== "user") return undefined
  const said = messages
    .slice(at + 1)
    .flatMap((m) => (m.type === "assistant" ? m.content.flatMap((part) => (part.type === "text" && part.text.trim() ? [part.text] : [])) : []))
    .at(-1)
  return { you: plain(asked.text), desk: said && plain(said), at: asked.time.created }
}

/** One run of text: tables are left to the full chat and the table above, and Markdown's marks are dropped. */
const plain = (text: string) =>
  text
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("|"))
    .join(" ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>]+/g, "")
    .replace(/\s+/g, " ")
    .trim()

export function CompanyPage(props: {
  theme: Theme
  ticker: string
  view: CompanyView
  data?: CompanyData
  /** Why the page could not be read. */
  error?: unknown
  /** The last exchange in this company's chat. */
  said?: { you: string; desk?: string; at?: number }
  actions: CompanyActions
  panel: JSX.Element
  wide: boolean
  /** Columns the page itself has, without the panel. */
  width: number
  /** The folder the page is for, shown as the study. */
  study: string
  /** The account figure; the top line shows nothing without it. */
  account?: { account: "paper" | "live"; equity: number; pnl: number }
  onAccount: () => void
  /** The model the input talks to, when one is selected. */
  model?: { providerID: string; modelID: string }
}) {
  const t = () => props.theme
  let input: InputRenderable | undefined
  // The page opens ready to be typed into. Focus waits a tick, until the input is on screen.
  onMount(() => {
    const timer = setTimeout(() => input?.focus(), 1)
    onCleanup(() => clearTimeout(timer))
  })
  const prefill = (text: string) => {
    if (!input) return
    input.value = text
    input.focus()
  }
  /** The reply's undo: only for the newest change, when it came after the question. */
  const undoable = () => {
    const last = props.data?.model.log[0]
    return last !== undefined && last.author !== "undo" && props.said?.at !== undefined && Date.parse(last.at) >= props.said.at
  }
  return (
    <box flexDirection="column" flexGrow={1} minHeight={0}>
      <TopLine theme={t()} study={props.study} name={props.data?.company.shortName ?? props.ticker} account={props.account} onAccount={props.onAccount} />
      <box flexDirection="row" flexGrow={1} minHeight={0}>
        <box flexDirection="column" flexGrow={1} minWidth={0} paddingLeft={3} paddingRight={3} paddingTop={1} paddingBottom={1}>
          <Clickable theme={t()} onClick={props.actions.back}>
            <text fg={t().text.muted} wrapMode="none">
              {"‹ back"}
            </text>
          </Clickable>
          <box height={1} flexShrink={0} />
          <Show
            when={props.data}
            fallback={
              <box flexGrow={1}>
                <Muted theme={t()} text={props.error === undefined ? `Reading ${props.ticker} from the SEC and the market feeds…` : `Could not open ${props.ticker}: ${messageOf(props.error)}`} />
              </box>
            }
          >
            {(data) => (
              <>
                <Header theme={t()} data={data()} view={props.view} onView={props.actions.onView} width={props.width} />
                <Rule theme={t()} />
                <Switch>
                  <Match when={props.view === "model"}>
                    <Model
                      theme={t()}
                      ticker={data().company.ticker}
                      model={data().model}
                      width={props.width}
                      ask={props.actions.ask}
                      undo={() => props.actions.undo()}
                      open={props.actions.open}
                      prefill={prefill}
                    />
                  </Match>
                  <Match when={true}>
                    <scrollbox flexGrow={1} minHeight={0} scrollbarOptions={{ visible: false }}>
                      <box flexDirection="column">
                        <For each={data().company.notes}>
                          {(note) => (
                            <text fg={t().text.feedback.warning.base} wrapMode="word">
                              {note}
                            </text>
                          )}
                        </For>
                        <Switch>
                          <Match when={props.view === "overview"}>
                            <Overview theme={t()} data={data()} width={props.width} actions={props.actions} />
                          </Match>
                          <Match when={props.view === "filings"}>
                            <Filings theme={t()} filings={data().company.filings} open={props.actions.open} />
                          </Match>
                          <Match when={props.view === "numbers"}>
                            <Numbers theme={t()} data={data()} width={props.width} />
                          </Match>
                        </Switch>
                      </box>
                    </scrollbox>
                  </Match>
                </Switch>
              </>
            )}
          </Show>
          <box flexDirection="column" flexShrink={0} paddingTop={1}>
            <Show when={props.said}>
              {(said) => (
                <box flexDirection="column" border={["top"]} borderColor={t().border.base} paddingBottom={1}>
                  <Pair theme={t()} label="You" width={6}>
                    <span style={{ fg: t().text.muted }}>{clip(said().you, props.width * 3)}</span>
                  </Pair>
                  <Pair theme={t()} label="Desk" width={6} maxHeight={3}>
                    {/* Three lines at most; the rest is in the chat. */}
                    <span style={{ fg: said().desk ? t().text.base : t().text.muted }}>{said().desk ? clip(said().desk!, Math.floor((props.width - 8) * 2.7)) : "working…"}</span>
                  </Pair>
                  <Show when={undoable()}>
                    <box flexDirection="row" paddingLeft={8}>
                      <Link theme={t()} label="undo" onClick={() => props.actions.undo(props.said?.at)} />
                    </box>
                  </Show>
                </box>
              )}
            </Show>
            <box border={["left"]} borderColor={t().text.link} backgroundColor={t().background.raised.base} paddingLeft={2} paddingRight={2} flexDirection="column">
              <input
                ref={(node: InputRenderable) => (input = node)}
                placeholder={props.view === "model" ? "Ask about the model, or change it…" : "Ask anything…"}
                textColor={t().text.base}
                focusedTextColor={t().text.base}
                placeholderColor={t().text.faint}
                cursorColor={t().text.base}
                onSubmit={() => {
                  const text = input?.value.trim()
                  if (!text || !props.data) return
                  input!.value = ""
                  props.actions.ask(text)
                }}
              />
              <Show
                when={props.model}
                fallback={
                  <text wrapMode="none">
                    <span style={{ fg: t().text.link }}>Desk</span>
                    <span style={{ fg: t().text.faint }}> · no model yet · /connect</span>
                  </text>
                }
              >
                {(model) => (
                  <text wrapMode="none">
                    <span style={{ fg: t().text.link }}>Desk</span>
                    <span style={{ fg: t().text.faint }}> · </span>
                    <span style={{ fg: t().text.base }}>{model().modelID}</span>
                    <span style={{ fg: t().text.faint }}>{` ${model().providerID}`}</span>
                  </text>
                )}
              </Show>
            </box>
            <box flexDirection="row" justifyContent="space-between" gap={2} paddingTop={1}>
              <text wrapMode="none">
                <span style={{ fg: t().text.muted }}>tab</span>
                <span style={{ fg: t().text.faint }}>{" views   "}</span>
                <span style={{ fg: t().text.muted }}>esc</span>
                <span style={{ fg: t().text.faint }}>{" back   "}</span>
                <span style={{ fg: t().text.muted }}>ctrl+p</span>
                <span style={{ fg: t().text.faint }}>{" commands"}</span>
              </text>
              <Show when={props.actions.openChat}>{(open) => <Link theme={t()} label="open chat" onClick={() => open()()} />}</Show>
            </box>
          </box>
        </box>
        <Show when={props.wide}>{props.panel}</Show>
      </box>
    </box>
  )
}

/** The study and company on the left; the account figure on the right, which opens the portfolio. */
function TopLine(props: {
  theme: Theme
  study: string
  name: string
  account?: { account: "paper" | "live"; equity: number; pnl: number }
  onAccount: () => void
}) {
  const t = () => props.theme
  return (
    <box flexDirection="row" justifyContent="space-between" flexShrink={0} paddingLeft={3} paddingRight={3} border={["bottom"]} borderColor={t().border.base}>
      <text wrapMode="none">
        <span style={{ fg: t().text.link }}>{props.study}</span>
        <span style={{ fg: t().text.faint }}>{" › "}</span>
        <b>
          <span style={{ fg: t().text.base }}>{props.name}</span>
        </b>
      </text>
      <Show when={props.account}>
        {(account) => (
          <Clickable theme={t()} onClick={props.onAccount}>
            <text wrapMode="none">
              <span style={{ fg: t().text.faint }}>{`${account().account} `}</span>
              <span style={{ fg: t().text.base }}>
                <b>{dollars(account().equity)}</b>
              </span>
              <Show when={Math.abs(account().pnl) >= 0.005}>
                <span style={{ fg: account().pnl >= 0 ? t().text.feedback.success.base : t().text.feedback.error.base }}>
                  {` ${account().pnl >= 0 ? "+" : "−"}${dollars(Math.abs(account().pnl))}`}
                </span>
              </Show>
            </text>
          </Clickable>
        )}
      </Show>
    </box>
  )
}

function Header(props: { theme: Theme; data: CompanyData; view: CompanyView; onView: (view: CompanyView) => void; width: number }) {
  const company = () => props.data.company
  const facts = () => {
    if (props.view !== "model") return [company().industry, company().fiscalYearEnd ? `fiscal year ends ${company().fiscalYearEnd}` : ""].filter(Boolean).join(" · ")
    const model = props.data.model
    return model.version ? `${model.packLabel} · version ${model.version} · ${day(model.updatedAt!)}` : `${model.packLabel} · no assumptions yet`
  }
  const listing = () => [company().ticker, company().exchange].filter(Boolean).join(" · ")
  /** As many of the company's other tickers as fit; a bank can have a dozen. */
  const also = () => {
    const others = company().otherTickers
    if (props.view !== "overview" || !others.length) return ""
    // Each chip is its label between spaces, one apart, and two columns from the text. Where not even one
    // ticker fits beside them, the views move to their own line and the list may take the whole of this one.
    const chips = COMPANY_VIEWS.reduce((total, view) => total + VIEW_LABEL[view].length + 3, 1)
    const room = props.width - company().shortName.length - listing().length - 3
    const lists = others.map((_, i) => `   also ${others.slice(0, others.length - i).join(", ")}${i ? ` +${i}` : ""}`)
    return lists.find((text) => text.length <= room - chips) ?? lists.find((text) => text.length <= room) ?? ""
  }
  return (
    <box flexDirection="column" flexShrink={0}>
      <box flexDirection="row" flexWrap="wrap" justifyContent="space-between" columnGap={2}>
        <text wrapMode="none">
          <b>
            <span style={{ fg: props.theme.text.base }}>{company().shortName}</span>
          </b>
          <span style={{ fg: props.theme.text.muted }}>{`   ${listing()}`}</span>
          <span style={{ fg: props.theme.text.faint }}>{also()}</span>
        </text>
        <box flexDirection="row" gap={1}>
          <For each={COMPANY_VIEWS}>{(view) => <Chip theme={props.theme} label={VIEW_LABEL[view]} on={props.view === view} onClick={() => props.onView(view)} />}</For>
        </box>
      </box>
      <text fg={props.theme.text.faint} wrapMode="none">
        {clip(facts(), props.width)}
      </text>
    </box>
  )
}

/** Every reported line: quarters or years, with the same table as the model. */
function Numbers(props: { theme: Theme; data: CompanyData; width: number }) {
  const [period, setPeriod] = createSignal<"quarters" | "years">("quarters")
  const sheet = () => props.data.model[period()]
  const rows = () => sheet().statements.filter((row) => row.cells.some((cell) => cell.v !== undefined))
  return (
    <box flexDirection="column" paddingTop={1}>
      <box flexDirection="row" gap={1}>
        <Chip theme={props.theme} label="Quarters" on={period() === "quarters"} onClick={() => setPeriod("quarters")} />
        <Chip theme={props.theme} label="Years" on={period() === "years"} onClick={() => setPeriod("years")} />
      </box>
      <box height={1} />
      <Show when={rows().length} fallback={<Muted theme={props.theme} text="No reported figures read." />}>
        <Table theme={props.theme} columns={sheet().columns} rows={rows()} width={props.width} reportedOnly onPick={() => {}} />
      </Show>
      <Legend theme={props.theme} />
    </box>
  )
}
