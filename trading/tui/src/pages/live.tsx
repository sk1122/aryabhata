import type { InputRenderable } from "@opentui/core"
import type { Plugin } from "@opencode/plugin/tui"
import { createSignal, For, type JSX, Show } from "solid-js"
import { cents, dollars, Money, Muted, round } from "../panel"
import { Clickable, clip } from "../widgets"

/**
 * Live trading (screen 8c and Portfolio's Live view). Setup takes four steps: the public Polymarket
 * address, the signer the trader starts and types the key into, the limits, and the rule that every
 * order asks first. Aryabhata never sees the key; the signer holds it and keeps its own caps.
 */

type Theme = Plugin.Context["theme"]

export interface LiveData {
  page: "live"
  address?: string
  cash?: number
  value?: number
  open?: number
  limits: { event: number; cluster: number; day_loss: number }
  rows?: { instrumentId: string; ticker?: string; question: string; side?: string; shares: number; avgCost?: number; now?: number; value?: number; pnl?: number; resolved: boolean }[]
  signer:
    | { running: true; address: string; signer: string; test: boolean; caps: { order: number; day: number }; spentToday: number }
    | { running: false; reason: string }
  orders: { id: string; side: "buy" | "sell"; limitPrice: number; shares: number; filled: number; question: string; outcome?: string }[]
}

/** Setup is done when the account is known and the signer is ready for that same account. */
export function liveReady(data: LiveData | undefined) {
  if (!data?.address || !data.signer.running) return false
  return data.signer.test || data.signer.address.toLowerCase() === data.address.toLowerCase()
}

export function LiveSetupPage(props: {
  context: Plugin.Context
  data?: LiveData
  setup: (address: string) => Promise<void>
  finish: () => void
  back: () => void
  panel: JSX.Element
  wide: boolean
}) {
  const t = () => props.context.theme
  const [editing, setEditing] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  let input: InputRenderable | undefined
  const submit = () => {
    const address = input?.value.trim()
    if (!address || busy()) return
    setBusy(true)
    void props.setup(address).then(
      () => {
        setBusy(false)
        setEditing(false)
      },
      () => setBusy(false),
    )
  }
  return (
    <box flexDirection="row" flexGrow={1} minHeight={0}>
      <box flexDirection="column" flexGrow={1} minWidth={0} paddingLeft={2} paddingRight={2} paddingTop={1}>
        <Clickable theme={t()} onClick={props.back}>
          <text fg={t().text.muted} wrapMode="none">
            {"‹ back"}
          </text>
        </Clickable>
        <box height={1} />
        <text fg={t().text.base} wrapMode="word">
          <b>Trade live</b>
          <span style={{ fg: t().text.muted }}>{"  your Polymarket account, with a signer you run"}</span>
        </text>
        <Show when={props.data} fallback={<Muted theme={t()} text="Loading…" />}>
          {(data) => (
            <scrollbox flexGrow={1} minHeight={0} scrollbarOptions={{ visible: false }}>
              <Step theme={t()} n={1} title="ACCOUNT" done={Boolean(data().address)}>
                <Show
                  when={data().address && !editing()}
                  fallback={
                    <box flexDirection="column">
                      <box border borderColor={t().border.base} paddingLeft={1}>
                        <input
                          ref={(node: InputRenderable) => {
                            input = node
                            node.focus()
                          }}
                          placeholder="0x… your Polymarket address, from polymarket.com/settings"
                          textColor={t().text.base}
                          focusedTextColor={t().text.base}
                          placeholderColor={t().text.faint}
                          cursorColor={t().text.base}
                          onSubmit={submit}
                        />
                      </box>
                      <Muted theme={t()} text={busy() ? "Reading the account…" : "Public address only. Aryabhata reads your balance and positions; it cannot move funds. Enter to save."} />
                    </box>
                  }
                >
                  <text fg={t().text.base} wrapMode="word">
                    {data().address}
                    <span style={{ fg: t().text.muted }}>{`  ·  ${data().cash === undefined ? "cash unknown" : `${dollars(data().cash!)} pUSD`}  ·  ${data().rows?.length ?? 0} position${data().rows?.length === 1 ? "" : "s"}`}</span>
                  </text>
                  <Clickable theme={t()} onClick={() => setEditing(true)}>
                    <text fg={t().text.link} wrapMode="none">
                      change
                    </text>
                  </Clickable>
                </Show>
              </Step>
              <Step theme={t()} n={2} title="SIGNER" done={data().signer.running}>
                <Show
                  when={data().signer.running ? data().signer : undefined}
                  fallback={
                    <box flexDirection="column">
                      <text fg={t().text.base} wrapMode="word">
                        In another terminal, run this and type your key into it:
                      </text>
                      <text fg={t().text.link} wrapMode="none">
                        {"  aryabhata signer"}
                      </text>
                      <Muted
                        theme={t()}
                        text="The key stays in that window's memory. Aryabhata only sends it orders you approved; it never sees the key. Waiting for the signer…"
                      />
                    </box>
                  }
                >
                  {(signer) => {
                    const ready = signer() as Extract<LiveData["signer"], { running: true }>
                    const mismatch = () => !ready.test && data().address && ready.address.toLowerCase() !== data().address!.toLowerCase()
                    return (
                      <box flexDirection="column">
                        <text fg={t().text.base} wrapMode="word">
                          {ready.test ? "Ready with a test key: it signs and places nothing." : "Ready."}
                          <span style={{ fg: t().text.muted }}>{`  signing key ${short(ready.signer)} · account ${short(ready.address)}`}</span>
                        </text>
                        <Show when={mismatch()}>
                          <text fg={t().text.feedback.warning.base} wrapMode="word">
                            {`The signer is set up for ${short(ready.address)}, not ${short(data().address!)}. Restart it with the right account.`}
                          </text>
                        </Show>
                      </box>
                    )
                  }}
                </Show>
              </Step>
              <Step theme={t()} n={3} title="LIMITS" done={data().signer.running}>
                <text fg={t().text.base} wrapMode="word">
                  {`One event ${pct(data().limits.event)} · linked markets ${pct(data().limits.cluster)} · loss in a day ${pct(data().limits.day_loss)}`}
                  <span style={{ fg: t().text.muted }}>{"  the same limits as paper"}</span>
                </text>
                <Show
                  when={data().signer.running ? (data().signer as Extract<LiveData["signer"], { running: true }>) : undefined}
                  fallback={<Muted theme={t()} text="The signer adds its own caps: $50 an order and $200 a day unless you change them." />}
                >
                  {(signer) => (
                    <text fg={t().text.base} wrapMode="word">
                      {`Signer caps ${dollars(signer().caps.order)} an order · ${dollars(signer().caps.day)} a day`}
                      <span style={{ fg: t().text.muted }}>{"  it refuses more, whatever Aryabhata asks · edit ~/.config/aryabhata/signer.json"}</span>
                    </text>
                  )}
                </Show>
              </Step>
              <Step theme={t()} n={4} title="EVERY ORDER ASKS FIRST" done={liveReady(data())}>
                <text fg={t().text.base} wrapMode="word">
                  Every live order shows the same card as paper, headed ORDER, with Cancel selected. Nothing is placed until you choose Place order.
                </text>
              </Step>
            </scrollbox>
          )}
        </Show>
        <box flexDirection="row" gap={2} paddingTop={1} paddingBottom={1} flexShrink={0}>
          <Show
            when={liveReady(props.data)}
            fallback={
              <text fg={t().text.faint} bg={t().background.raised.base} wrapMode="none">
                {" Finish setup "}
              </text>
            }
          >
            <Clickable theme={t()} onClick={props.finish}>
              <text fg={t().text.base} bg={t().background.raised.high} wrapMode="none">
                {" Finish setup "}
              </text>
            </Clickable>
          </Show>
          <text fg={t().text.muted} wrapMode="none">
            {liveReady(props.data) ? "opens Portfolio on Live · ctrl+f" : "waits for the account and the signer"}
          </text>
        </box>
      </box>
      <Show when={props.wide}>{props.panel}</Show>
    </box>
  )
}

/** Portfolio's Live view: the real account's money and one table of positions and open orders. */
export function LiveHoldings(props: { theme: Theme; data: LiveData; width: number; cancel: (id: string) => void; setup: () => void }) {
  const t = () => props.theme
  const quarter = () => Math.floor(props.width / 4)
  const cols = () => ({ market: Math.floor(props.width * 0.36), holding: Math.floor(props.width * 0.26), now: 8, pnl: Math.max(10, props.width - Math.floor(props.width * 0.36) - Math.floor(props.width * 0.26) - 8) })
  return (
    <box flexDirection="column" flexGrow={1} minHeight={0}>
      <box flexDirection="row" flexShrink={0}>
        <Stat theme={t()} width={quarter()} label="Value" value={<b>{dollars(props.data.value ?? 0)}</b>} />
        <Stat theme={t()} width={quarter()} label="Cash" value={props.data.cash === undefined ? "unknown" : `${dollars(props.data.cash)} pUSD`} />
        <Stat theme={t()} width={quarter()} label="Open P&L" value={<Money theme={t()} value={props.data.open ?? 0} />} />
        <Stat theme={t()} width={quarter()} label="Account" value={short(props.data.address ?? "")} />
      </box>
      <box border={["top"]} borderColor={t().border.base} marginTop={1} flexDirection="row" justifyContent="space-between" flexShrink={0}>
        <text fg={t().text.muted} wrapMode="none">
          POSITIONS AND ORDERS
        </text>
        <text fg={props.data.signer.running ? t().text.muted : t().text.feedback.warning.base} wrapMode="none">
          {props.data.signer.running ? `signer ready · ${dollars(props.data.signer.spentToday)} of ${dollars(props.data.signer.caps.day)} today` : "signer not running"}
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
              <text fg={t().text.muted} wrapMode="none" width={cols().now}>
                {""}
              </text>
              <Clickable theme={t()} onClick={() => props.cancel(order.id)}>
                <text fg={t().text.link} wrapMode="none">
                  cancel
                </text>
              </Clickable>
            </box>
          )}
        </For>
        <For each={props.data.rows ?? []} fallback={<Show when={props.data.orders.length === 0}><Muted theme={t()} text="No positions on this account yet." /></Show>}>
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
      <Show when={!props.data.signer.running}>
        <Clickable theme={t()} onClick={props.setup}>
          <text fg={t().text.link} wrapMode="none">
            {clip("Start the signer to place or cancel live orders: open live setup", props.width)}
          </text>
        </Clickable>
      </Show>
    </box>
  )
}

function Step(props: { theme: Theme; n: number; title: string; done: boolean; children: JSX.Element }) {
  return (
    <box border={["top"]} borderColor={props.theme.border.base} marginTop={1} flexDirection="column" flexShrink={0}>
      <text wrapMode="none">
        <span style={{ fg: props.done ? props.theme.text.feedback.success.base : props.theme.text.muted }}>{props.done ? "✓ " : `${props.n} `}</span>
        <span style={{ fg: props.theme.text.muted }}>{props.title}</span>
      </text>
      {props.children}
    </box>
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

const short = (address: string) => (address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address)
const pct = (n: number) => `${(n * 100).toFixed(1).replace(/\.0$/, "")}%`
