import type { Plugin } from "@opencode/plugin/tui"
import { createMemo, createSignal, For, Show } from "solid-js"
import { Item, Muted, time } from "../panel"
import { Clickable, clip } from "../widgets"

/**
 * Home (screen 8) and first run (screen 13), drawn above the engine's prompt. Home says what moved since
 * the trader was last here and lists the study's chats; a study with no chats and no theses shows first
 * run instead, with three questions about markets that are moving now.
 */

type Theme = Plugin.Context["theme"]

export interface HomeData {
  briefing?: { text: string; sources: number; writtenAt: string }
  firstRun: boolean
  /** The desk is still writing the briefing (or reading what is moving). */
  pending?: boolean
  starters: { question: string; ticker: string; market: string; change24h: number }[]
}

export interface Chat {
  id: string
  title: string
  updated: number
  last?: string
}

export function HomeBody(props: {
  theme: Theme
  width: number
  data?: HomeData
  chats: Chat[]
  since: Date
  openChat: (id: string) => void
  start: (question: string) => void
}) {
  const t = () => props.theme
  return (
    <Show when={props.data} fallback={<Muted theme={t()} text="Loading…" />}>
      {(data) => (
        <Show when={!data().firstRun} fallback={<FirstRun theme={t()} data={data()} start={props.start} />}>
          <Home theme={t()} width={props.width} data={data()} chats={props.chats} since={props.since} openChat={props.openChat} />
        </Show>
      )}
    </Show>
  )
}

function Home(props: { theme: Theme; width: number; data: HomeData; chats: Chat[]; since: Date; openChat: (id: string) => void }) {
  const t = () => props.theme
  const [filter, setFilter] = createSignal("")
  const chats = createMemo(() => {
    const words = filter().toLowerCase().split(/\s+/).filter(Boolean)
    return props.chats.filter((c) => words.every((w) => `${c.title} ${c.last ?? ""}`.toLowerCase().includes(w)))
  })
  return (
    <box flexDirection="column" flexGrow={1} minHeight={0}>
      <text fg={t().text.base} wrapMode="none">
        <b>{greeting()}</b>
      </text>
      <box height={1} />
      <Show
        when={props.data.briefing}
        fallback={
          <Muted
            theme={t()}
            text={
              props.data.pending
                ? `The desk is writing your briefing for what changed since ${when(props.since)}…`
                : `Since ${when(props.since)}: nothing in your chats moved more than 2 points, and no new evidence was filed.`
            }
          />
        }
      >
        {(briefing) => (
          <>
            <text fg={t().text.base} wrapMode="word">
              {briefing().text}
            </text>
            <Muted theme={t()} text={`${briefing().sources} source${briefing().sources === 1 ? "" : "s"} · written by the desk at ${time(briefing().writtenAt)}`} />
          </>
        )}
      </Show>
      <box border={["top"]} borderColor={t().border.base} marginTop={1} flexShrink={0}>
        <text fg={t().text.muted} wrapMode="none">
          CHATS
        </text>
      </box>
      <box border borderColor={t().border.base} paddingLeft={1} marginTop={1} flexShrink={0}>
        <input
          placeholder="Filter chats…"
          value={filter()}
          onInput={(v: string) => setFilter(v)}
          textColor={t().text.base}
          focusedTextColor={t().text.base}
          placeholderColor={t().text.faint}
          cursorColor={t().text.base}
        />
      </box>
      <box height={1} />
      <scrollbox flexGrow={1} minHeight={0} scrollbarOptions={{ visible: false }}>
        <For each={chats()} fallback={<Muted theme={t()} text="No chats match." />}>
          {(chat, index) => (
            <Item theme={t()} first={index() === 0} onClick={() => props.openChat(chat.id)}>
              <box flexDirection="row" justifyContent="space-between">
                <text fg={t().text.base} wrapMode="none">
                  <b>{clip(chat.title, props.width - 14)}</b>
                </text>
                <text fg={t().text.muted} wrapMode="none">
                  {ago(chat.updated)}
                </text>
              </box>
              <Show when={chat.last}>
                <text fg={t().text.muted} wrapMode="none">
                  {clip(chat.last!, props.width)}
                </text>
              </Show>
            </Item>
          )}
        </For>
      </scrollbox>
    </box>
  )
}

function FirstRun(props: { theme: Theme; data: HomeData; start: (question: string) => void }) {
  const t = () => props.theme
  return (
    <box flexDirection="column" flexGrow={1} minHeight={0}>
      <text fg={t().text.base} wrapMode="word">
        <b>A research desk for prediction markets.</b>
      </text>
      <box height={1} />
      <text fg={t().text.base} wrapMode="word">
        Ask about any market or situation. The desk researches both sides, files its sources, and gives its forecast. You trade on
        paper with $10,000 until you choose to go live.
      </text>
      <box border={["top"]} borderColor={t().border.base} marginTop={1} flexShrink={0}>
        <text fg={t().text.muted} wrapMode="none">
          START WITH WHAT IS MOVING
        </text>
      </box>
      <box height={1} />
      <For
        each={props.data.starters}
        fallback={<Muted theme={t()} text={props.data.pending ? "Reading what is moving on Polymarket…" : "Could not read what is moving on Polymarket right now."} />}
      >
        {(starter, index) => (
          <Item theme={t()} first={index() === 0} onClick={() => props.start(starter.question)}>
            <text wrapMode="word">
              <span style={{ fg: t().text.link }}>{"› "}</span>
              <span style={{ fg: t().text.base }}>{starter.question}</span>
            </text>
            <text wrapMode="word">
              <span style={{ fg: t().text.link }}>{`  ${starter.market}`}</span>
              <span style={{ fg: t().text.muted }}>{` · ${starter.change24h >= 0 ? "+" : "−"}${Math.abs(starter.change24h * 100).toFixed(1)} today`}</span>
            </text>
          </Item>
        )}
      </For>
      <Muted theme={t()} text="picked from the markets that moved most since yesterday" />
    </box>
  )
}

function greeting() {
  const hour = new Date().getHours()
  return hour < 12 ? "Good morning." : hour < 18 ? "Good afternoon." : "Good evening."
}

/** "yesterday 18:40", "15:38", or "19 Nov 09:10". */
function when(date: Date) {
  const today = new Date()
  const days = Math.round((startOf(today) - startOf(date)) / 86_400_000)
  const hm = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
  if (days === 0) return hm
  if (days === 1) return `yesterday ${hm}`
  return `${date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${hm}`
}

/** A chat's time in the list: "15:38", "yesterday", "19 Nov". */
function ago(ms: number) {
  const date = new Date(ms)
  const days = Math.round((startOf(new Date()) - startOf(date)) / 86_400_000)
  if (days === 0) return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
  if (days === 1) return "yesterday"
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
}

const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

export { Clickable }
