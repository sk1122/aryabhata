import { price, signedUsd, usd, type ExploredData, type PaperData, type PortfolioData } from "@aryabhata/functions"
import type { ResolvedTheme } from "@opencode/theme/tui"
import { For, onCleanup, onMount, Show } from "solid-js"
import { Clickable, clip } from "./widgets"

/**
 * The left rail: the trader's book at a glance, and the market in focus. Quiet by design;
 * the numbers that matter are bold, everything else is muted.
 */
export function Rail(props: {
  book?: PortfolioData
  theses?: { id: string; title: string; status: string }[]
  focus?: { ticker: string; price?: number }
  /** This chat's exploration; the rail shows one line, and only when there is one. */
  explored?: ExploredData
  /** The paper book; shown once the trader has traded on paper. */
  paper?: PaperData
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
      <Show when={props.paper && (props.paper.positions.length > 0 || props.paper.orders.length > 0)}>
        <box height={1} />
        {rule()}
        <Clickable theme={props.theme} onClick={() => props.run("paper")}>
          <box flexDirection="column">
            <text fg={props.theme.text.muted}>Paper</text>
            <text wrapMode="none">
              <span style={{ fg: props.theme.text.base }}>
                <b>{usd(props.paper!.equity)}</b>
              </span>
              <span style={{ fg: pnlColor(props.paper!.pnl) }}>{`  ${signedUsd(props.paper!.pnl)}`}</span>
            </text>
            <For each={props.paper!.positions.filter((p) => !p.settled).slice(0, 4)}>
              {(p) => (
                <text wrapMode="none">
                  <span style={{ fg: props.theme.text.muted }}>{`${clip(p.ticker, inner() - signedUsd(p.pnl).length - 1)} `}</span>
                  <span style={{ fg: pnlColor(p.pnl) }}>{signedUsd(p.pnl)}</span>
                </text>
              )}
            </For>
          </box>
        </Clickable>
      </Show>
      <box height={1} />
      {rule()}
      <text fg={props.theme.text.muted}>Theses</text>
      <Show
        when={(props.theses ?? []).filter((t) => t.status !== "closed").length > 0}
        fallback={<text fg={props.theme.text.faint}>None yet. The desk offers one when a view takes shape.</text>}
      >
        <For each={(props.theses ?? []).filter((t) => t.status !== "closed").slice(0, 6)}>
          {(t) => (
            <Clickable theme={props.theme} onClick={() => props.run("thesis", t.id)}>
              <text wrapMode="none">
                <span style={{ fg: props.theme.text.base }}>{clip(t.title, inner() - (t.status === "draft" ? 7 : 0))}</span>
                <span style={{ fg: props.theme.text.feedback.warning.base }}>{t.status === "draft" ? " draft" : ""}</span>
              </text>
            </Clickable>
          )}
        </For>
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
      <Show when={props.explored && props.explored.branches.length > 0}>
        <box height={1} />
        {rule()}
        <Clickable theme={props.theme} onClick={() => props.run("explored")}>
          <box flexDirection="column">
            <text fg={props.theme.text.muted}>This chat explored</text>
            <text fg={props.theme.text.base} wrapMode="none">
              {clip(
                [
                  `✓ ${count(props.explored!, "explored")}`,
                  `○ ${count(props.explored!, "open")}`,
                  `✕ ${count(props.explored!, "ruled_out")}`,
                  props.explored!.branches.some((b) => b.stale) ? `${props.explored!.branches.filter((b) => b.stale).length} moved` : "",
                ]
                  .filter(Boolean)
                  .join("  "),
                inner(),
              )}
            </text>
          </box>
        </Clickable>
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

const count = (explored: ExploredData, state: string) => explored.branches.filter((b) => b.state === state).length
