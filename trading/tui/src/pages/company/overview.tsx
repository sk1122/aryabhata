import { blockArea, type ModelRow, show } from "@aryabhata/functions"
import { createSignal, For, Show } from "solid-js"
import { Muted } from "../../panel"
import { Clickable, clip, pad } from "../../widgets"
import { Block, type CompanyActions, type CompanyData, day, DATE_WIDTH, minus, percent, type Theme } from "./shared"

const CHART_WIDTH = 30
/** Right-hand columns of the last quarter: the latest reported quarter, then the same quarter a year before. */
const NOW_WIDTH = 19
const BEFORE_WIDTH = 14

/** Billions as "$19.35bn" or "−$5.40bn", EPS as "$1.56", percentages as "34.8%". */
function money(v: number | undefined, unit: ModelRow["unit"], key: string) {
  if (v === undefined) return ""
  if (unit === "pct") return minus(show(v, "pct", key))
  const sign = v < 0 ? "−" : ""
  if (unit === "eps") return `${sign}$${Math.abs(v).toFixed(2)}`
  const billions = Math.abs(v) / 1e9
  return `${sign}$${billions.toFixed(billions >= 100 ? 1 : 2)}bn`
}

/** Outlets by their short names; anything else is its host. */
export function outlet(source: string) {
  if (source.includes("finance.yahoo.com")) return "Yahoo"
  if (source.includes("fool.com")) return "Motley Fool"
  return source.replace(/^www\./, "")
}

export function Overview(props: { theme: Theme; data: CompanyData; width: number; actions: CompanyActions }) {
  const t = () => props.theme
  const company = () => props.data.company
  const [allNews, setAllNews] = createSignal(false)
  /** The latest reported quarter's column, and the same quarter a year before. */
  const latest = () => {
    const sheet = props.data.model.quarters
    const at = sheet.columns.findLastIndex((c) => !c.forecast)
    if (at < 0) return undefined
    const rows = props.data.model.lastQuarter.flatMap((want) => {
      const row = sheet.summary.find((r) => r.key === want.key) ?? sheet.statements.find((r) => r.key === want.key)
      return row && row.cells[at]?.v !== undefined ? [{ key: want.key, label: want.label, unit: want.unit, now: row.cells[at]?.v, before: row.cells[at - 4]?.v }] : []
    })
    return { now: new Date(`${sheet.columns[at]!.key}-01`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }), rows }
  }
  const consensus = (what: string) => (what === "Results" ? company().consensus[0] : undefined)
  return (
    <box flexDirection="column">
      <Show when={company().price}>
        {(price) => (
          <box flexDirection="row" justifyContent="space-between" gap={2} flexShrink={0} paddingBottom={1}>
            <box flexDirection="column" flexShrink={1}>
              <text wrapMode="none">
                <b>
                  <span style={{ fg: t().text.base }}>{`$${price().last.toFixed(2)}`}</span>
                </b>
                <span style={{ fg: price().change < 0 ? t().text.feedback.error.base : t().text.feedback.success.base }}>{`  ${percent(price().change)}`}</span>
                <span style={{ fg: t().text.faint }}>{` on ${day(price().on)}`}</span>
              </text>
              <text wrapMode="none">
                <span style={{ fg: t().text.faint }}>{"52 weeks  "}</span>
                <span style={{ fg: t().text.base }}>{`$${price().low.toFixed(2)} to $${price().high.toFixed(2)}`}</span>
              </text>
            </box>
            <box flexDirection="row" gap={2} flexShrink={0}>
              <box flexDirection="column">
                <For each={blockArea(price().month, CHART_WIDTH, 2)}>
                  {(row) => (
                    <text fg={price().monthChange < 0 ? t().text.feedback.error.base : t().text.feedback.success.base} wrapMode="none">
                      {row}
                    </text>
                  )}
                </For>
              </box>
              <box flexDirection="column">
                <text fg={t().text.faint} wrapMode="none">
                  1 month
                </text>
                <text fg={price().monthChange < 0 ? t().text.feedback.error.base : t().text.feedback.success.base} wrapMode="none">
                  {percent(price().monthChange)}
                </text>
              </box>
            </box>
          </box>
        )}
      </Show>
      <Block theme={t()} title="NEXT DATES">
        <Show when={company().dates.length} fallback={<Muted theme={t()} text="No dates found." />}>
          <For each={company().dates}>
            {(date) => (
              <box flexDirection="row" gap={2}>
                <box width={DATE_WIDTH} flexShrink={0}>
                  <text fg={t().text.base} wrapMode="none">
                    <b>{day(date.on)}</b>
                  </text>
                </box>
                <box flexGrow={1} flexShrink={1} minWidth={0}>
                  <text wrapMode="none">
                    <span style={{ fg: t().text.base }}>{date.what}</span>
                    <span style={{ fg: t().text.faint }}>{date.note ? ` ${date.note}` : ""}</span>
                  </text>
                </box>
                <Show when={consensus(date.what)}>
                  {(estimate) => (
                    <text wrapMode="none">
                      <span style={{ fg: t().text.faint }}>consensus EPS </span>
                      <span style={{ fg: t().text.base }}>
                        <b>{`$${estimate().eps.toFixed(2)}`}</b>
                      </span>
                    </text>
                  )}
                </Show>
              </box>
            )}
          </For>
        </Show>
      </Block>
      <Show when={latest()}>
        {(quarter) => (
          <Block theme={t()} title="LAST QUARTER" link={{ label: "all numbers", onClick: () => props.actions.onView("numbers") }}>
            <box flexDirection="row">
              <box flexGrow={1} />
              <box width={NOW_WIDTH} paddingRight={5} flexShrink={0}>
                <text fg={t().text.faint} wrapMode="none">
                  {quarter().now}
                </text>
              </box>
              <box width={BEFORE_WIDTH} flexShrink={0}>
                <text fg={t().text.faint} wrapMode="none">
                  {pad("a year earlier", BEFORE_WIDTH, true)}
                </text>
              </box>
            </box>
            <For each={quarter().rows}>
              {(row) => (
                <box flexDirection="row">
                  <box flexGrow={1} flexShrink={1} minWidth={0}>
                    <text fg={t().text.base} wrapMode="none">
                      {row.label}
                    </text>
                  </box>
                  <box width={NOW_WIDTH} paddingRight={5} flexShrink={0}>
                    <text fg={t().text.base} wrapMode="none">
                      <b>{money(row.now, row.unit, row.key)}</b>
                    </text>
                  </box>
                  <box width={BEFORE_WIDTH} flexShrink={0}>
                    <text fg={t().text.muted} wrapMode="none">
                      {pad(money(row.before, row.unit, row.key), BEFORE_WIDTH, true)}
                    </text>
                  </box>
                </box>
              )}
            </For>
          </Block>
        )}
      </Show>
      <Block
        theme={t()}
        title="NEWS"
        link={company().news.length > 3 ? { label: allNews() ? "less news" : "more news", onClick: () => setAllNews(!allNews()) } : undefined}
      >
        <Show when={company().news.length} fallback={<Muted theme={t()} text="No recent headlines." />}>
          <For each={company().news.slice(0, allNews() ? 15 : 3)}>
            {(story) => (
              <Clickable theme={t()} onClick={() => props.actions.open(story.url)}>
                <box flexDirection="row" gap={2} flexGrow={1}>
                  <box width={DATE_WIDTH} flexShrink={0}>
                    <text fg={t().text.base} wrapMode="none">
                      {day(story.on)}
                    </text>
                  </box>
                  <box flexGrow={1} flexShrink={1} minWidth={0}>
                    <text fg={t().text.base} wrapMode="none">
                      {clip(story.title, props.width - DATE_WIDTH - outlet(story.source).length - 6)}
                    </text>
                  </box>
                  <text fg={t().text.faint} wrapMode="none">
                    {outlet(story.source)}
                  </text>
                </box>
              </Clickable>
            )}
          </For>
        </Show>
      </Block>
      <Block theme={t()} title="FILINGS" link={{ label: "all filings", onClick: () => props.actions.onView("filings") }}>
        <Filings theme={t()} filings={company().filings.slice(0, 3)} open={props.actions.open} />
      </Block>
    </box>
  )
}

/** Filing dates, forms and what each one is. */
export function Filings(props: { theme: Theme; filings: CompanyData["company"]["filings"]; open: (url: string) => void }) {
  return (
    <box flexDirection="column">
      <Show when={props.filings.length} fallback={<Muted theme={props.theme} text="No filings found." />}>
        <For each={props.filings}>
          {(filing) => (
            <Clickable theme={props.theme} onClick={() => props.open(filing.url)}>
              <box flexDirection="row" gap={2} flexGrow={1}>
                <box width={DATE_WIDTH} flexShrink={0}>
                  <text fg={props.theme.text.base} wrapMode="none">
                    {day(filing.filed)}
                  </text>
                </box>
                <box width={9} flexShrink={0}>
                  <text fg={props.theme.text.provenance.consensus} wrapMode="none">
                    {filing.form}
                  </text>
                </box>
                <box flexGrow={1} flexShrink={1} minWidth={0}>
                  <text fg={props.theme.text.base} wrapMode="none">
                    {filing.what}
                  </text>
                </box>
              </box>
            </Clickable>
          )}
        </For>
      </Show>
    </box>
  )
}
