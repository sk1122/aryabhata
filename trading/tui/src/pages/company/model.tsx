import { asOf, type ModelCell, type ModelData, type ModelRow, show } from "@aryabhata/functions"
import { createEffect, createSignal, For, on, Match, Show, Switch } from "solid-js"
import { Muted } from "../../panel"
import { Clickable, pad } from "../../widgets"
import { Block, Chip, Link, minus, Pair, type Theme } from "./shared"
import { Legend, rowId, type Picked, Table } from "./table"

export const MODEL_TABS = ["summary", "drivers", "statements", "schedules", "valuation", "log"] as const
export type ModelTab = (typeof MODEL_TABS)[number]
const TAB_LABEL: Record<ModelTab, string> = { summary: "Summary", drivers: "Drivers", statements: "Statements", schedules: "Schedules", valuation: "Valuation", log: "Log" }

export interface ModelProps {
  theme: Theme
  ticker: string
  model: ModelData
  width: number
  ask: (text: string) => void
  undo: () => void
  open: (url: string) => void
  /** Puts text in the page's input and focuses it. */
  prefill: (text: string) => void
}

export function Model(props: ModelProps) {
  const t = () => props.theme
  const [tab, setTab] = createSignal<ModelTab>("summary")
  const [period, setPeriod] = createSignal<"quarters" | "years">("quarters")
  const [picked, setPicked] = createSignal<Picked>()
  createEffect(on([tab, period], () => setPicked(undefined), { defer: true }))
  const sheet = () => props.model[period()]
  const rows = () => {
    const name = tab()
    if (name === "summary" || name === "drivers" || name === "statements" || name === "schedules") return sheet()[name]
    return []
  }
  /** Until the trader picks a cell, a built model opens on free cash flow in its first forecast period. */
  /** The summary row opened by default: the model's focus when it has a forecast value, else the first row that does. */
  const focusRow = () => {
    const first = sheet().columns.findIndex((c) => c.forecast)
    const forecasted = (row: ModelRow) => row.cells[first]?.v !== undefined
    const rows = sheet().summary
    const focus = rows.find((r) => r.key === props.model.focus)
    return (focus && forecasted(focus) ? focus : rows.find(forecasted))?.key
  }
  const selection = () => {
    if (picked()) return picked()
    const first = sheet().columns.find((c) => c.forecast)
    const row = focusRow()
    return tab() === "summary" && props.model.version && first && row ? { row, column: first.key } : undefined
  }
  const opened = () => {
    const at = selection()
    if (!at) return undefined
    const row = rows().find((r) => rowId(r) === at.row)
    const index = sheet().columns.findIndex((c) => c.key === at.column)
    const cell = row?.cells[index]
    return row && cell ? { row, cell, column: sheet().columns[index]! } : undefined
  }
  return (
    <box flexDirection="column" flexGrow={1} minHeight={0}>
      {/* The strip's bottom line is the rule under the tabs; under the selected tab it takes the link colour. */}
      <box flexDirection="row" flexShrink={0}>
        <For each={MODEL_TABS}>
          {(name) => (
            <Clickable theme={t()} onClick={() => setTab(name)}>
              <box flexDirection="row" flexShrink={0}>
                <box height={2} border={["bottom"]} borderColor={tab() === name ? t().text.link : t().border.base}>
                  <text fg={tab() === name ? t().text.base : t().text.muted} wrapMode="none">
                    {tab() === name ? <b>{TAB_LABEL[name]}</b> : TAB_LABEL[name]}
                  </text>
                </box>
                {/* The space between tabs carries the rule on. */}
                <box width={2} height={2} border={["bottom"]} borderColor={t().border.base} />
              </box>
            </Clickable>
          )}
        </For>
        <box flexGrow={1} height={2} border={["bottom"]} borderColor={t().border.base} flexDirection="row" justifyContent="flex-end" gap={1}>
          {/* The valuation and the log have no periods to switch. */}
          <Show when={tab() !== "valuation" && tab() !== "log"}>
            <Chip theme={t()} label="Quarters" on={period() === "quarters"} onClick={() => setPeriod("quarters")} />
            <Chip theme={t()} label="Years" on={period() === "years"} onClick={() => setPeriod("years")} />
          </Show>
        </box>
      </box>
      <scrollbox flexGrow={1} minHeight={0} scrollbarOptions={{ visible: false }}>
        <box flexDirection="column">
          <Switch>
            <Match when={tab() === "log"}>
              <Log theme={t()} model={props.model} undo={props.undo} />
            </Match>
            <Match when={tab() === "valuation"}>
              <Valuation theme={t()} ticker={props.ticker} model={props.model} ask={props.ask} />
            </Match>
            <Match when={true}>
              <Show when={rows().length} fallback={<Muted theme={t()} text="No reported figures to build a model from." />}>
                <Table
                  theme={t()}
                  columns={sheet().columns}
                  rows={rows()}
                  width={props.width}
                  summary={tab() === "summary"}
                  picked={selection()}
                  onPick={setPicked}
                />
              </Show>
              <Legend theme={t()} />
              <Show when={!props.model.version && props.model.forecast.length}>
                <box flexDirection="row" gap={2} paddingTop={1}>
                  <Clickable theme={t()} onClick={() => props.ask(`Build the model for ${props.ticker}.`)}>
                    <text fg={t().text.base} bg={t().background.raised.high} wrapMode="none">
                      {" Build the model "}
                    </text>
                  </Clickable>
                  <text fg={t().text.muted} wrapMode="word">
                    the desk reads the filings and sets the assumptions
                  </text>
                </box>
              </Show>
              <For each={props.model.warnings}>
                {(warning) => (
                  <text fg={t().text.feedback.warning.base} wrapMode="word" paddingTop={1}>
                    {warning}
                  </text>
                )}
              </For>
              <Show when={opened()}>
                {(open) => <Selected theme={t()} row={open().row} column={open().column.label} cell={open().cell} prefill={props.prefill} open={props.open} />}
              </Show>
            </Match>
          </Switch>
        </box>
      </scrollbox>
    </box>
  )
}

/** The chosen cell: how its number is made, the range it could take, why, and where it comes from. */
function Selected(props: { theme: Theme; row: ModelRow; column: string; cell: ModelCell; prefill: (text: string) => void; open: (url: string) => void }) {
  const t = () => props.theme
  const detail = () => props.cell.detail
  /** Wide enough for the longest assumption's name, so none is cut off. */
  const labels = () => Math.max(22, ...(detail()?.ranges ?? []).map((range) => range.label.length + 1))
  return (
    <box flexDirection="column" border={["top"]} borderColor={t().border.base} marginTop={1} flexShrink={0}>
      <box flexDirection="row" justifyContent="space-between" gap={2}>
        <text fg={t().text.muted} wrapMode="none">
          {`${props.row.label} · ${props.column}`.toUpperCase()}
        </text>
        <Show when={detail()?.set}>{(set) => <Link theme={t()} label="set it yourself" onClick={() => props.prefill(set())} />}</Show>
      </box>
      <Show when={detail()}>
        {(d) => (
          <box flexDirection="column">
            <Show when={d().formula}>
              {(formula) => (
                <Pair theme={t()} label="Formula" width={labels()}>
                  <span style={{ fg: t().text.base }}>{formula()}</span>
                </Pair>
              )}
            </Show>
            <For each={d().ranges}>
              {(range) => (
                <Pair theme={t()} label={range.label} width={labels()}>
                  <Range theme={t()} low={range.low} base={range.base} high={range.high} />
                </Pair>
              )}
            </For>
            <For each={d().notes}>
              {([label, value]) => (
                <Pair theme={t()} label={label} width={labels()}>
                  <span style={{ fg: t().text.base }}>{value}</span>
                </Pair>
              )}
            </For>
            <Show when={d().source}>
              {(source) => (
                <box flexDirection="row" gap={2}>
                  <box width={labels()} flexShrink={0}>
                    <text fg={t().text.faint} wrapMode="none">
                      Source
                    </text>
                  </box>
                  <text fg={t().text.base} wrapMode="none">
                    {source().text}
                  </text>
                  <Show when={source().url}>{(url) => <Link theme={t()} label="open" onClick={() => props.open(url())} />}</Show>
                </box>
              )}
            </Show>
          </box>
        )}
      </Show>
    </box>
  )
}

function Log(props: { theme: Theme; model: ModelData; undo: () => void }) {
  const t = () => props.theme
  return (
    <box flexDirection="column">
      <Block theme={t()} title="CHANGES" first>
        <Show when={props.model.log.length} fallback={<Muted theme={t()} text="No changes yet." />}>
          <Link theme={t()} label="undo the last change" onClick={props.undo} />
          <For each={props.model.log}>
            {(entry) => (
              <box flexDirection="column" paddingTop={1}>
                <text fg={t().text.faint} wrapMode="none">
                  {`version ${entry.version} · ${asOf(entry.at)} · ${entry.author === "trader" ? "you" : entry.author === "desk" ? "the desk" : "undo"}`}
                </text>
                <text fg={t().text.base} wrapMode="word">
                  {entry.summary}
                </text>
              </box>
            )}
          </For>
        </Show>
      </Block>
      <Block theme={t()} title="FORECAST AGAINST ACTUAL">
        <Show when={props.model.scores.length} fallback={<Muted theme={t()} text="Nothing scored yet. A quarter is scored once the company reports it." />}>
          <For each={props.model.scores}>
            {(score) => {
              const unit = score.row === "eps" ? ("eps" as const) : ("bn" as const)
              return (
                <text fg={t().text.base} wrapMode="none">
                  {`${pad(score.quarter, 8)}${pad(score.label, 18)}forecast ${pad(show(score.forecast, unit), 8, true)}  reported ${pad(show(score.actual, unit), 8, true)}`}
                </text>
              )
            }}
          </For>
        </Show>
      </Block>
    </box>
  )
}

/** The valuation: each method's basis, multiple and value a share, then the sensitivity table. */
function Valuation(props: { theme: Theme; ticker: string; model: ModelData; ask: (text: string) => void }) {
  const t = () => props.theme
  const valuation = () => props.model.valuation
  return (
    <box flexDirection="column">
      <Show when={valuation().missing}>
        {(why) => (
          <box flexDirection="column" flexShrink={0}>
            <Muted theme={t()} text={why()} />
            <box paddingTop={1}>
              <Clickable theme={t()} onClick={() => props.ask(`Set valuation multiples for ${props.ticker}.`)}>
                <text fg={t().text.base} bg={t().background.raised.high} wrapMode="none">
                  {" Set the multiples "}
                </text>
              </Clickable>
            </box>
          </box>
        )}
      </Show>
      <For each={valuation().methods}>
        {(method, index) => {
          const money = (n: number) => `$${n.toFixed(2)}`
          const times = (n: number) => (method.multiple.unit === "bn" ? `$${n.toFixed(2)}bn` : `${n.toFixed(1)}x`)
          return (
            <Block theme={t()} title={method.label.toUpperCase()} first={index() === 0 && !valuation().missing}>
              <Pair theme={t()} label="Based on" width={16}>
                <span style={{ fg: t().text.base }}>{method.basis}</span>
              </Pair>
              <Pair theme={t()} label="Multiple" width={16}>
                <Range theme={t()} low={times(method.multiple.low)} base={times(method.multiple.base)} high={times(method.multiple.high)} />
              </Pair>
              <Pair theme={t()} label="Why" width={16}>
                <span style={{ fg: t().text.base }}>{method.multiple.why}</span>
              </Pair>
              <Pair theme={t()} label="Value a share" width={16}>
                <Range theme={t()} low={money(method.value.low)} base={money(method.value.base)} high={money(method.value.high)} />
              </Pair>
            </Block>
          )
        }}
      </For>
      <Show when={valuation().price !== undefined}>
        <Block theme={t()}>
          <text fg={t().text.base} wrapMode="none">
            {`Price now $${valuation().price!.toFixed(2)}`}
          </text>
        </Block>
      </Show>
      <Show when={valuation().sensitivity}>
        {(grid) => <Sensitivity theme={t()} grid={grid()} />}
      </Show>
    </box>
  )
}

/** Low, base and high, with the base in bold. */
function Range(props: { theme: Theme; low: string; base: string; high: string }) {
  return (
    <>
      <span style={{ fg: props.theme.text.faint }}>low </span>
      <span style={{ fg: props.theme.text.base }}>{minus(props.low)}</span>
      <span style={{ fg: props.theme.text.faint }}>{"  base "}</span>
      <span style={{ fg: props.theme.text.base }}>
        <b>{minus(props.base)}</b>
      </span>
      <span style={{ fg: props.theme.text.faint }}>{"  high "}</span>
      <span style={{ fg: props.theme.text.base }}>{minus(props.high)}</span>
    </>
  )
}

function Sensitivity(props: { theme: Theme; grid: NonNullable<ModelData["valuation"]["sensitivity"]> }) {
  const t = () => props.theme
  const width = () => Math.max(props.grid.rowLabel.length, ...props.grid.rows.map((row) => row.label.length)) + 2
  return (
    <Block theme={t()}>
      <box flexDirection="row">
        <box width={width()} flexShrink={0} />
        <text fg={t().text.faint} wrapMode="none">
          {props.grid.columnLabel}
        </text>
      </box>
      <box flexDirection="row">
        <box width={width()} flexShrink={0}>
          <text fg={t().text.faint} wrapMode="none">
            {props.grid.rowLabel}
          </text>
        </box>
        <For each={props.grid.columns}>{(column) => <text fg={t().text.faint} wrapMode="none">{pad(column, 10, true)}</text>}</For>
      </box>
      <For each={props.grid.rows}>
        {(row) => (
          <box flexDirection="row">
            <box width={width()} flexShrink={0}>
              <text fg={t().text.base} wrapMode="none">
                {row.label}
              </text>
            </box>
            <For each={row.values}>{(value) => <text fg={t().text.base} wrapMode="none">{pad(value, 10, true)}</text>}</For>
          </box>
        )}
      </For>
    </Block>
  )
}
