import { type ModelCell, type ModelColumn, type ModelRow, show } from "@aryabhata/functions"
import { For, Show } from "solid-js"
import { clip, pad } from "../../widgets"
import { minus, type Theme } from "./shared"

const CELL = 8
const SUMMARY_LABEL = 20
const LABEL_LIMIT = 32

/** A row's identity: schedules repeat keys under different headings. */
export const rowId = (row: ModelRow) => (row.section ? `${row.section}/${row.key}` : row.key)

export interface Picked {
  row: string
  column: string
}

/** One printed line: a schedule's heading (no row) or a row. */
interface Item {
  text: string
  row?: ModelRow
}

/**
 * Rows down, periods across. Up to five reported and three forecast periods; a line separates what was
 * reported from what is forecast. Narrower terminals drop reported periods first, then forecast ones.
 */
export function Table(props: {
  theme: Theme
  columns: ModelColumn[]
  rows: ModelRow[]
  width: number
  summary?: boolean
  reportedOnly?: boolean
  picked?: Picked
  onPick: (at: Picked) => void
}) {
  const t = () => props.theme
  // The summary gives its labels more than the usual room only while all eight periods still fit beside them.
  const labelWidth = () => {
    const longest = Math.max(0, ...props.rows.map((row) => row.label.length + (row.indent ? 2 : 0)))
    if (!props.summary) return Math.min(LABEL_LIMIT, longest + 2)
    return Math.max(SUMMARY_LABEL, Math.min(longest + 1, props.width - 8 * CELL - 2))
  }
  const items = (): Item[] =>
    props.rows.flatMap((row, i) => {
      const heading = row.section && row.section !== props.rows[i - 1]?.section ? [{ text: row.section }] : []
      return [...heading, { text: row.label, row }]
    })
  const shown = () => {
    const reported = props.columns.flatMap((c, i) => (c.forecast ? [] : [i]))
    const ahead = props.columns.flatMap((c, i) => (c.forecast ? [i] : []))
    // Reported figures on their own have room for more of the past.
    let past = Math.min(props.reportedOnly ? 8 : 5, reported.length)
    let forecast = props.reportedOnly ? 0 : Math.min(3, ahead.length)
    const fits = () => labelWidth() + (past + forecast) * CELL + (forecast ? 2 : 0) <= props.width
    while (!fits() && past > 1) past--
    while (!fits() && forecast > 2) forecast--
    return { reported: reported.slice(Math.max(0, reported.length - past)), forecast: ahead.slice(0, forecast) }
  }
  const basisColour = (cell: ModelCell) => {
    if (cell.basis === "estimate") return t().text.provenance.estimate
    if (cell.basis === "yours") return t().text.provenance.yours
    if (cell.basis === "consensus") return t().text.provenance.consensus
    if (cell.basis === "worked" || cell.basis === "read") return t().text.muted
    return t().text.base
  }
  const group = (indexes: number[], forecast: boolean) => (
    // Setting a border colour at all draws a box, so only the forecast side gets one, on its left.
    <box flexDirection="column" flexShrink={0} {...(forecast ? { border: ["left" as const], borderColor: t().border.base, paddingLeft: 1 } : {})}>
      <box flexDirection="row">
        <For each={indexes}>
          {(i) => (
            <text fg={forecast ? t().text.provenance.estimate : t().text.faint} wrapMode="none">
              {forecast ? <b>{pad(`${props.columns[i]!.label} `, CELL, true)}</b> : pad(`${props.columns[i]!.label} `, CELL, true)}
            </text>
          )}
        </For>
      </box>
      <For each={items()}>
        {(item) => (
          <Show when={item.row} fallback={<text wrapMode="none">{pad("", CELL * indexes.length)}</text>}>
            {(row) => (
              <box flexDirection="row">
                <For each={indexes}>
                  {(i) => {
                    const cell = () => row().cells[i] ?? {}
                    const picked = () => props.picked?.row === rowId(row()) && props.picked.column === props.columns[i]!.key
                    const value = () => show(cell().v, row().unit, row().key)
                    // Nothing reported shows as a dash; the Wall Street row has nothing to show for a past quarter.
                    const text = () => {
                      if (cell().v === undefined) return !forecast && row().key !== "consensus" ? pad("— ", CELL, true) : pad("", CELL, true)
                      if (picked() || cell().basis === "yours") return pad(`[${minus(value())}]`, CELL, true)
                      return pad(`${minus(value())} `, CELL, true)
                    }
                    return (
                      <box width={CELL} flexShrink={0} onMouseUp={() => cell().v !== undefined && props.onPick({ row: rowId(row()), column: props.columns[i]!.key })}>
                        <text
                          fg={picked() ? t().text.link : cell().v === undefined ? t().text.faint : basisColour(cell())}
                          bg={cell().changed ? t().background.raised.high : undefined}
                          wrapMode="none"
                        >
                          {text()}
                        </text>
                      </box>
                    )
                  }}
                </For>
              </box>
            )}
          </Show>
        )}
      </For>
    </box>
  )
  return (
    <box flexDirection="row">
      <box flexDirection="column" width={labelWidth()} flexShrink={0}>
        <text fg={t().text.faint} wrapMode="none">
          $ billions
        </text>
        <For each={items()}>
          {(item) => (
            <text fg={item.row ? t().text.base : t().text.muted} wrapMode="none">
              {item.row ? clip(`${item.row.indent ? "  " : ""}${item.row.label}`, labelWidth() - 1) : item.text}
            </text>
          )}
        </For>
      </box>
      {group(shown().reported, false)}
      <Show when={shown().forecast.length}>{group(shown().forecast, true)}</Show>
    </box>
  )
}

/** The swatches under a table: what each colour means. */
export function Legend(props: { theme: Theme }) {
  const t = () => props.theme
  return (
    <box flexDirection="row" flexWrap="wrap" columnGap={3} paddingTop={1}>
      <text wrapMode="none">
        <span style={{ fg: t().text.base }}>{"■ "}</span>
        <span style={{ fg: t().text.faint }}>filed</span>
      </text>
      <text wrapMode="none">
        <span style={{ fg: t().text.muted }}>{"■ "}</span>
        <span style={{ fg: t().text.faint }}>worked out</span>
      </text>
      <text wrapMode="none">
        <span style={{ fg: t().text.provenance.estimate }}>{"■ "}</span>
        <span style={{ fg: t().text.faint }}>AI estimate</span>
      </text>
      <text wrapMode="none">
        <span style={{ fg: t().text.provenance.yours }}>{"□ "}</span>
        <span style={{ fg: t().text.faint }}>yours</span>
      </text>
      <text wrapMode="none">
        <span style={{ bg: t().background.raised.high }}>{"  "}</span>
        <span style={{ fg: t().text.faint }}>{" just changed"}</span>
      </text>
    </box>
  )
}
