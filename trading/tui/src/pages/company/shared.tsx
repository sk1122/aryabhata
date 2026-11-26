import type { readPage } from "@aryabhata/functions"
import type { Plugin } from "@opencode/plugin/tui"
import { type JSX, Show } from "solid-js"
import { Clickable } from "../../widgets"

export type Theme = Plugin.Context["theme"]
export type CompanyData = Extract<Awaited<ReturnType<typeof readPage>>, { page: "company" }>

export const COMPANY_VIEWS = ["overview", "filings", "numbers", "model"] as const
export type CompanyView = (typeof COMPANY_VIEWS)[number]
export const VIEW_LABEL: Record<CompanyView, string> = { overview: "Overview", filings: "Filings", numbers: "Numbers", model: "Model" }

export interface CompanyActions {
  back: () => void
  onView: (view: CompanyView) => void
  /** Opens a web page: a filing or a story. */
  open: (url: string) => void
  /** Sends the desk a message about this company, from this page. */
  ask: (text: string) => void
  /** Opens the chat itself, where the desk's full answer and any question it asks are. */
  openChat?: () => void
  /** Undoes the last change, or everything saved since a moment. */
  undo: (since?: number) => void
}

/** A calendar day as written, whatever the reader's time zone. */
export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: iso.length > 10 ? undefined : "UTC" })

/** The page writes the minus sign, not a hyphen. */
export const minus = (text: string) => text.replace(/^-/, "−")

export const percent = (n: number) => minus(`${n > 0 ? "+" : ""}${(n * 100).toFixed(1)}%`)

export function Chip(props: { theme: Theme; label: string; on: boolean; onClick: () => void }) {
  return (
    <Clickable theme={props.theme} onClick={props.onClick}>
      <text fg={props.on ? props.theme.background.base : props.theme.text.muted} bg={props.on ? props.theme.text.base : undefined} wrapMode="none">
        {` ${props.label} `}
      </text>
    </Clickable>
  )
}

export function Link(props: { theme: Theme; label: string; onClick: () => void }) {
  return (
    <Clickable theme={props.theme} onClick={props.onClick}>
      <text fg={props.theme.text.link} wrapMode="none">
        {props.label}
      </text>
    </Clickable>
  )
}

/** A rule, then an optional title in muted capitals with its link on the right of the same line. */
export function Block(props: { theme: Theme; title?: string; link?: { label: string; onClick: () => void }; first?: boolean; children: JSX.Element }) {
  return (
    <box flexDirection="column" flexShrink={0} paddingBottom={1} {...(props.first ? {} : { border: ["top" as const], borderColor: props.theme.border.base })}>
      <Show when={props.title}>
        {(title) => (
          <box flexDirection="row" justifyContent="space-between" gap={2}>
            <text fg={props.theme.text.muted} wrapMode="none">
              {title()}
            </text>
            <Show when={props.link}>{(link) => <Link theme={props.theme} label={link().label} onClick={link().onClick} />}</Show>
          </box>
        )}
      </Show>
      {props.children}
    </box>
  )
}

/** A label in a fixed column with its text beside it, wrapping under the label's column. */
export function Pair(props: { theme: Theme; label: string; width?: number; maxHeight?: number; children: JSX.Element }) {
  return (
    <box flexDirection="row" gap={2}>
      <box width={props.width ?? 14} flexShrink={0}>
        <text fg={props.theme.text.faint} wrapMode="none">
          {props.label}
        </text>
      </box>
      <box flexGrow={1} flexShrink={1} minWidth={0}>
        <text wrapMode="word" maxHeight={props.maxHeight}>
          {props.children}
        </text>
      </box>
    </box>
  )
}

/** The width of a filing or a story's date column, so the columns line up down a list. */
export const DATE_WIDTH = 8
