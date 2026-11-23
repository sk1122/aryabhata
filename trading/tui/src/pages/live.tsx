import type { InputRenderable } from "@opentui/core"
import type { Plugin } from "@opencode/plugin/tui"
import { createSignal, For, type JSX, Match, Show, Switch } from "solid-js"
import { cents, dollars, Money, Muted, round } from "../panel"
import { Clickable, clip } from "../widgets"

/**
 * Portfolio's Live view. With no wallet it offers to create one or import a private key or seed phrase;
 * the key goes into the OS keychain and Aryabhata signs from there. With a wallet it shows the real
 * account's money, positions and open orders.
 */

type Theme = Plugin.Context["theme"]

type WalletStatus =
  | { state: "none" }
  | { state: "needs-builder"; signer: string; reason: string }
  | { state: "error"; signer: string; reason: string }
  | { state: "ready"; signer: string; wallet: string; walletType: string; caps: { order: number; day: number }; spentToday: number }

export interface LiveData {
  page: "live"
  address?: string
  cash?: number
  value?: number
  open?: number
  limits: { event: number; cluster: number; day_loss: number }
  rows?: { instrumentId: string; ticker?: string; question: string; side?: string; shares: number; avgCost?: number; now?: number; value?: number; pnl?: number; resolved: boolean }[]
  wallet: WalletStatus
  orders: { id: string; side: "buy" | "sell"; limitPrice: number; shares: number; filled: number; question: string; outcome?: string }[]
}

export interface WalletActions {
  create: () => void
  import: () => void
  builder: () => void
  remove: () => void
  retry: () => void
  cancel: (id: string) => void
}

export function LiveView(props: { theme: Theme; data: LiveData; width: number; actions: WalletActions }) {
  const t = () => props.theme
  return (
    <Switch>
      {/* A background server started before an update still sends the old page, without the wallet. */}
      <Match when={!props.data.wallet}>
        <Muted theme={t()} text="The background server is older than this screen. Quit Aryabhata, run `bun run dev service restart` from the repo, and open it again." />
      </Match>
      <Match when={props.data.wallet?.state === "none"}>
        <AddWallet theme={t()} actions={props.actions} />
      </Match>
      <Match when={props.data.wallet?.state === "needs-builder" || props.data.wallet?.state === "error" ? (props.data.wallet as Extract<WalletStatus, { reason: string }>) : undefined}>
        {(wallet) => (
          <box flexDirection="column" flexShrink={0}>
            <text fg={t().text.base} wrapMode="word">
              {`Wallet ${wallet().signer}`}
            </text>
            <text fg={t().text.feedback.warning.base} wrapMode="word">
              {wallet().reason}
            </text>
            <box height={1} />
            <box flexDirection="row" gap={2}>
              <Show when={wallet().state === "needs-builder"} fallback={<Button theme={t()} label="Try again" onClick={props.actions.retry} />}>
                <Button theme={t()} label="Add Builder API key" onClick={props.actions.builder} />
              </Show>
              <Button theme={t()} label="Remove wallet" quiet onClick={props.actions.remove} />
            </box>
            <Show when={wallet().state === "needs-builder"}>
              <Muted theme={t()} text="Make one at polymarket.com → Settings → Builders. It is used once to deploy this wallet and stays in your keychain." />
            </Show>
          </box>
        )}
      </Match>
      <Match when={props.data.wallet?.state === "ready"}>
        <LiveHoldings theme={t()} data={props.data} width={props.width} actions={props.actions} />
      </Match>
    </Switch>
  )
}

function AddWallet(props: { theme: Theme; actions: WalletActions }) {
  const t = () => props.theme
  return (
    <box flexDirection="column" flexShrink={0}>
      <text fg={t().text.base} wrapMode="word">
        <b>Trade with real money</b>
      </text>
      <text fg={t().text.muted} wrapMode="word">
        Add a wallet for Polymarket. Its key is kept in your Mac's Keychain and never shown to the desk. Every live order still asks first, with Cancel selected.
      </text>
      <box height={1} />
      <box flexDirection="row" gap={2}>
        <Button theme={t()} label="Create a wallet" onClick={props.actions.create} />
        <Button theme={t()} label="Import a private key or seed phrase" onClick={props.actions.import} />
      </box>
      <box height={1} />
      <Muted theme={t()} text="Import the key behind your polymarket.com account to trade its balance here." />
    </box>
  )
}

/** The real account's money and one table of positions and open orders. */
function LiveHoldings(props: { theme: Theme; data: LiveData; width: number; actions: WalletActions }) {
  const t = () => props.theme
  const ready = () => props.data.wallet as Extract<WalletStatus, { state: "ready" }>
  const quarter = () => Math.floor(props.width / 4)
  const cols = () => ({ market: Math.floor(props.width * 0.36), holding: Math.floor(props.width * 0.26), now: 8, pnl: Math.max(10, props.width - Math.floor(props.width * 0.36) - Math.floor(props.width * 0.26) - 8) })
  return (
    <box flexDirection="column" flexGrow={1} minHeight={0}>
      <box flexDirection="row" flexShrink={0}>
        <Stat theme={t()} width={quarter()} label="Value" value={<b>{dollars(props.data.value ?? 0)}</b>} />
        <Stat theme={t()} width={quarter()} label="Cash" value={props.data.cash === undefined ? "unknown" : dollars(props.data.cash)} />
        <Stat theme={t()} width={quarter()} label="Open P&L" value={<Money theme={t()} value={props.data.open ?? 0} />} />
        <Stat theme={t()} width={quarter()} label="Today" value={`${dollars(ready().spentToday)} of ${dollars(ready().caps.day)}`} />
      </box>
      <box flexDirection="row" gap={2} flexShrink={0}>
        <text fg={t().text.muted} wrapMode="none">
          {clip(`Deposit to ${ready().wallet} · cap ${dollars(ready().caps.order)} an order`, Math.max(20, props.width - 18))}
        </text>
        <Clickable theme={t()} onClick={props.actions.remove}>
          <text fg={t().text.link} wrapMode="none">
            remove wallet
          </text>
        </Clickable>
      </box>
      <box border={["top"]} borderColor={t().border.base} marginTop={1} flexShrink={0}>
        <text fg={t().text.muted} wrapMode="none">
          POSITIONS AND ORDERS
        </text>
      </box>
      <box flexDirection="row" flexShrink={0}>
        <For each={[["Market", cols().market], ["Holding", cols().holding], ["Now", cols().now], ["P&L", cols().pnl]] as const}>
          {([label, width]) => (
            <text fg={t().text.muted} wrapMode="none" width={width}>
              {label}
            </text>
          )}
        </For>
      </box>
      <scrollbox flexGrow={1} minHeight={0} scrollbarOptions={{ visible: false }}>
        <For each={props.data.orders}>
          {(order) => (
            <box flexDirection="row" border={["top"]} borderColor={t().border.base} paddingBottom={1}>
              <box width={cols().market} paddingRight={2}>
                <text fg={t().text.link} wrapMode="word">
                  {order.question}
                </text>
              </box>
              <box flexDirection="column" width={cols().holding} paddingRight={2}>
                <text fg={t().text.base} wrapMode="none">
                  {`${order.side === "buy" ? "Buy" : "Sell"} ${round(order.shares)} ${order.outcome ?? ""} @ ${cents(order.limitPrice)}`}
                </text>
                <text fg={t().text.muted} wrapMode="none">
                  {order.filled > 0 ? `open order · ${round(order.filled)} filled` : "open order"}
                </text>
              </box>
              <box width={cols().now} />
              <Clickable theme={t()} onClick={() => props.actions.cancel(order.id)}>
                <text fg={t().text.link} wrapMode="none">
                  cancel
                </text>
              </Clickable>
            </box>
          )}
        </For>
        <For
          each={props.data.rows ?? []}
          fallback={
            <Show when={props.data.orders.length === 0}>
              <Muted theme={t()} text="No positions yet. Deposit to the address above, then ask the desk to trade on your live account." />
            </Show>
          }
        >
          {(row) => (
            <box flexDirection="row" border={["top"]} borderColor={t().border.base} paddingBottom={1}>
              <box width={cols().market} paddingRight={2}>
                <text fg={t().text.link} wrapMode="word">
                  {row.question}
                </text>
              </box>
              <box flexDirection="column" width={cols().holding} paddingRight={2}>
                <text fg={t().text.base} wrapMode="none">
                  {`${round(row.shares)} ${row.side ?? ""} @ ${cents(row.avgCost)}`}
                </text>
                <Show when={row.resolved}>
                  <text fg={t().text.muted} wrapMode="none">
                    resolved · redeem on polymarket.com
                  </text>
                </Show>
              </box>
              <text fg={t().text.base} wrapMode="none" width={cols().now}>
                {cents(row.now)}
              </text>
              <text wrapMode="none" width={cols().pnl}>
                <Money theme={t()} value={row.pnl} />
              </text>
            </box>
          )}
        </For>
      </scrollbox>
    </box>
  )
}

/**
 * A dialog for a secret: what is typed shows as dots, never as text. The value stays in the TUI and goes
 * straight to the keychain.
 */
export function SecretPrompt(props: { context: Plugin.Context; title: string; description: string; placeholder: string; submit: (value: string) => void; close: () => void }) {
  const t = () => props.context.theme
  const [length, setLength] = createSignal(0)
  let input: InputRenderable | undefined
  props.context.keymap.layer(() => ({
    mode: "modal",
    commands: [
      { title: "Save", group: props.title, bind: "return", run: () => void (input?.value.trim() ? props.submit(input.value) : undefined) },
      { title: "Close", group: props.title, bind: "escape", run: props.close },
    ],
  }))
  return (
    <box flexDirection="column" paddingLeft={2} paddingRight={2} paddingTop={1} paddingBottom={1} gap={1}>
      <box flexDirection="row" justifyContent="space-between">
        <text fg={t().text.base} wrapMode="none">
          <b>{props.title}</b>
        </text>
        <text fg={t().text.faint} wrapMode="none">
          esc
        </text>
      </box>
      <text fg={t().text.muted} wrapMode="word">
        {props.description}
      </text>
      <box border borderColor={t().border.base} paddingLeft={1} paddingRight={1} flexDirection="column">
        {/* The input's text is drawn in the background colour; the dots below stand in for it. */}
        <input
          ref={(node: InputRenderable) => {
            input = node
            node.focus()
          }}
          placeholder={props.placeholder}
          textColor={t().background.base}
          focusedTextColor={t().background.base}
          placeholderColor={t().text.faint}
          cursorColor={t().text.base}
          onInput={(value: string) => setLength(value.length)}
        />
      </box>
      <text fg={t().text.base} wrapMode="none">
        {length() ? "•".repeat(Math.min(length(), 64)) : " "}
      </text>
      <text fg={t().text.faint} wrapMode="none">
        enter saves to your keychain · esc cancels
      </text>
    </box>
  )
}

/** Shows a new wallet's recovery words once. */
export function RecoveryWords(props: { context: Plugin.Context; address: string; phrase: string; done: () => void }) {
  const t = () => props.context.theme
  props.context.keymap.layer(() => ({ mode: "modal", commands: [{ title: "Done", group: "New wallet", bind: "return", run: props.done }] }))
  const words = props.phrase.split(" ")
  return (
    <box flexDirection="column" paddingLeft={2} paddingRight={2} paddingTop={1} paddingBottom={1} gap={1}>
      <text fg={t().text.base} wrapMode="none">
        <b>Your new wallet</b>
      </text>
      <text fg={t().text.feedback.warning.base} wrapMode="word">
        Write these 12 words down and keep them offline. They are the only way to recover this wallet if this Mac's Keychain is lost. Aryabhata will not show them again.
      </text>
      <box flexDirection="column">
        <For each={[0, 1, 2]}>
          {(row) => (
            <text fg={t().text.base} wrapMode="none">
              {words
                .slice(row * 4, row * 4 + 4)
                .map((w, i) => `${String(row * 4 + i + 1).padStart(2)}. ${w.padEnd(10)}`)
                .join("  ")}
            </text>
          )}
        </For>
      </box>
      <text fg={t().text.muted} wrapMode="word">
        {`Signing address ${props.address}`}
      </text>
      <Button theme={t()} label="I wrote them down" onClick={props.done} />
    </box>
  )
}

function Button(props: { theme: Theme; label: string; onClick: () => void; quiet?: boolean }) {
  return (
    <Clickable theme={props.theme} onClick={props.onClick}>
      <text fg={props.quiet ? props.theme.text.muted : props.theme.text.base} bg={props.quiet ? undefined : props.theme.background.raised.high} wrapMode="none">
        {` ${props.label} `}
      </text>
    </Clickable>
  )
}

function Stat(props: { theme: Theme; width: number; label: string; value: JSX.Element }) {
  return (
    <box flexDirection="column" width={props.width}>
      <text fg={props.theme.text.muted} wrapMode="none">
        {props.label}
      </text>
      <text fg={props.theme.text.base} wrapMode="none">
        {props.value}
      </text>
    </box>
  )
}
