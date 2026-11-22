import { price, signedUsd, usd, type PortfolioData } from "@aryabhata/functions"
import type { ResolvedTheme } from "@opencode/theme/tui"
import { For, onCleanup, onMount, Show } from "solid-js"
import { Clickable, clip } from "./widgets"

/**
 * The left rail: the trader's book at a glance, and the market in focus. Quiet by design;
 * the numbers that matter are bold, everything else is muted.
 */
export function Rail(props: {
  book?: PortfolioData
  focus?: { ticker: string; price?: number }
  width: number
  theme: ResolvedTheme
  run: (name: string, input?: string) => void
  /** Called once when the rail appears; the returned function runs when it goes. */
  onMount: () => () => void
}) {
  onMount(() => onCleanup(props.onMount()))
  const inner = () => props.width - 3
  const open = () => (props.book?.rows ?? []).filter((r) => r.status !== "resolved")
  const settled = () => (props.book?.rows ?? []).filter((r) => r.status === "resolved")
  const pnlColor = (value?: number) =>
    !value ? props.theme.text.muted : value > 0 ? props.theme.text.feedback.success.base : props.theme.text.feedback.error.base
  const rule = () => <text fg={props.theme.border.base}>{"─".repeat(inner())}</text>
  return (
    <box flexDirection="column" paddingLeft={2} paddingRight={1} paddingTop={1} height="100%" backgroundColor={props.theme.background.raised.base}>
      <text fg={props.theme.text.muted}>Book</text>
      <Show
        when={props.book && props.book.accounts > 0}
        fallback={
          <box flexDirection="column">
            <text fg={props.theme.text.faint}>Add a wallet to see your positions:</text>
            <text fg={props.theme.text.base}>/account add 0x…</text>
          </box>
        }
      >
        <text fg={props.theme.text.base}>
          <b>{usd(props.book!.totalValueUsd)}</b>
        </text>
        <text fg={pnlColor(props.book!.totalPnlUsd)}>{`${signedUsd(props.book!.totalPnlUsd)} unrealized`}</text>
        <box height={1} />
        <For each={open()}>
          {(row) => (
            <Clickable theme={props.theme} onClick={() => props.run("market", row.ticker)}>
              <box flexDirection="column">
                <text fg={props.theme.text.base} wrapMode="none">
                  {clip(row.name.replace(/\s+—\s+(Yes|No)$/, ""), inner())}
                </text>
                <text wrapMode="none">
                  <span style={{ fg: props.theme.text.muted }}>{`${price(row.mark)} · ${usd(row.valueUsd)}  `}</span>
                  <span style={{ fg: pnlColor(row.pnlUsd) }}>{signedUsd(row.pnlUsd)}</span>
                </text>
              </box>
            </Clickable>
          )}
        </For>
        <Show when={settled().length > 0}>
          <text fg={props.theme.text.faint}>{`+ ${settled().length} settled`}</text>
        </Show>
      </Show>
      <box height={1} />
      {rule()}
      <text fg={props.theme.text.muted}>Looking at</text>
      <Show when={props.focus} fallback={<text fg={props.theme.text.faint}>Nothing yet. /search to start.</text>}>
        {(focus) => (
          <Clickable theme={props.theme} onClick={() => props.run("market", focus().ticker)}>
            <box flexDirection="column">
              <text fg={props.theme.text.base} wrapMode="none">
                {clip(focus().ticker, inner())}
              </text>
              <text fg={props.theme.text.base}>
                <b>{price(focus().price)}</b>
              </text>
            </box>
          </Clickable>
        )}
      </Show>
      <box flexGrow={1} />
      {rule()}
      <For each={["search", "portfolio"]}>
        {(name) => (
          <Clickable theme={props.theme} onClick={() => props.run(name)}>
            <text fg={props.theme.text.faint}>{`/${name}`}</text>
          </Clickable>
        )}
      </For>
    </box>
  )
}
