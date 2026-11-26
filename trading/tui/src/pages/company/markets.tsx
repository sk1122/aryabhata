import { points } from "@aryabhata/functions"
import { createSignal, For, Show } from "solid-js"
import { cents, Muted, Rule } from "../../panel"
import { Clickable, pad } from "../../widgets"
import { type CompanyData, minus, type Theme } from "./shared"

/** The panel's Markets tab on a company page: the open markets that name the company, filterable. */
export function CompanyMarkets(props: { theme: Theme; data?: CompanyData; openMarket: (ticker: string) => void }) {
  const t = () => props.theme
  const [query, setQuery] = createSignal("")
  const [holding, setHolding] = createSignal(false)
  const rows = () => props.data?.markets.flatMap((group) => group.rows) ?? []
  const groups = () => {
    const text = query().trim().toLowerCase()
    const match = (word: string) => word.toLowerCase().includes(text)
    return (props.data?.markets ?? []).flatMap((group) => {
      const shown = group.rows.filter((row) => (!holding() || row.holds) && (!text || match(group.title) || match(row.label)))
      return shown.length ? [{ title: group.title, rows: shown }] : []
    })
  }
  return (
    <Show when={props.data} fallback={<Muted theme={t()} text="Loading…" />}>
      {(data) => (
        <Show when={rows().length} fallback={<Muted theme={t()} text={`No open markets name ${data().company.shortName}.`} />}>
          <box flexDirection="column" flexGrow={1} minHeight={0}>
            <box border borderColor={t().border.base} paddingLeft={1} paddingRight={1} flexShrink={0}>
              <input
                placeholder="Filter markets…"
                value={query()}
                onInput={(value: string) => setQuery(value)}
                textColor={t().text.base}
                focusedTextColor={t().text.base}
                placeholderColor={t().text.faint}
                cursorColor={t().text.base}
              />
            </box>
            <box flexDirection="row" justifyContent="space-between" paddingTop={1} paddingBottom={1} flexShrink={0}>
              <box flexDirection="row" gap={1}>
                <Clickable theme={t()} onClick={() => setHolding(false)}>
                  <text fg={t().text.base} bg={!holding() ? t().background.raised.high : undefined} wrapMode="none">{` All ${rows().length} `}</text>
                </Clickable>
                <Clickable theme={t()} onClick={() => setHolding(true)}>
                  <text fg={holding() ? t().text.base : t().text.muted} bg={holding() ? t().background.raised.high : undefined} wrapMode="none">{` Holding ${rows().filter((row) => row.holds).length} `}</text>
                </Clickable>
              </box>
              <text fg={t().text.faint} wrapMode="none">
                {`about ${data().company.shortName}`}
              </text>
            </box>
            <Rule theme={t()} />
            <scrollbox flexGrow={1} minHeight={0} scrollbarOptions={{ visible: false }}>
              <box flexDirection="column" paddingTop={1}>
                <Show when={groups().length} fallback={<Muted theme={t()} text="No markets match." />}>
                  <For each={groups()}>
                    {(group) => (
                      <box flexDirection="column" paddingBottom={1}>
                        <text fg={t().text.link} wrapMode="word">
                          {group.title}
                        </text>
                        <For each={group.rows}>
                          {(row) => (
                            <Clickable theme={t()} onClick={() => props.openMarket(row.ticker)}>
                              <box flexDirection="row" justifyContent="space-between" gap={2} flexGrow={1}>
                                <text fg={t().text.base} wrapMode="none" flexShrink={1} truncate>
                                  {row.label}
                                </text>
                                <text wrapMode="none" flexShrink={0}>
                                  <span style={{ fg: t().text.faint }}>{"Yes "}</span>
                                  <span style={{ fg: t().text.base }}>
                                    <b>{pad(cents(row.yes), 6, true)}</b>
                                  </span>
                                  <Show when={row.move !== undefined}>
                                    <span style={{ fg: Math.abs(row.move!) < 0.0005 ? t().text.muted : row.move! > 0 ? t().text.feedback.success.base : t().text.feedback.error.base }}>
                                      {`  ${minus(points(row.move!))}`}
                                    </span>
                                  </Show>
                                </text>
                              </box>
                            </Clickable>
                          )}
                        </For>
                      </box>
                    )}
                  </For>
                  <text fg={t().text.faint} wrapMode="none">
                    Weekly change
                  </text>
                </Show>
              </box>
            </scrollbox>
          </box>
        </Show>
      )}
    </Show>
  )
}
