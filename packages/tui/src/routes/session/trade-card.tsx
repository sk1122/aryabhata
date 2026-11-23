// aryabhata: the order and save-thesis cards. The trading plugin sends their content as plain data
// (a head and sections of rows); this draws it, wide or narrow, inside the permission prompt.
import { For, Show } from "solid-js"
import { useTerminalDimensions } from "@opentui/solid"
import { useTheme, useThemes } from "../../context/theme"

export interface TradeCardRow {
  label: string
  value: string
  note?: string
  tone?: "strong" | "success" | "error" | "link"
  /** A row the trader can change from the card, such as the thesis an order counts toward. */
  action?: "thesis"
}

export interface TradeCardData {
  accent: "order" | "thesis"
  /** The Place button's label. */
  confirm?: string
  head: { label: string; note?: string; title: string; tag?: string; chips?: { options: string[]; selected: number } }
  sections: { title?: string; rows?: TradeCardRow[]; quote?: string; text?: string; markdown?: string; note?: string }[]
  /** The theses an order may count toward, for the thesis row's "change". */
  theses?: { id: string; title: string }[]
}

/** The card from a permission's metadata, when it carries one. */
export function tradeCardOf(metadata: unknown): TradeCardData | undefined {
  const card = (metadata as { card?: TradeCardData } | undefined)?.card
  return card && typeof card === "object" && card.head && Array.isArray(card.sections) ? card : undefined
}

export function TradeCard(props: { card: TradeCardData; onAction?: (action: "thesis") => void }) {
  const theme = useTheme()
  const syntax = useThemes().currentSyntax
  const dimensions = useTerminalDimensions()
  // Below 80 columns a row's note goes under its value instead of beside it.
  const narrow = () => dimensions().width < 80
  const labelWidth = () => (narrow() ? 14 : 18)
  const tone = (value?: TradeCardRow["tone"]) =>
    value === "success"
      ? theme.text.feedback.success.base
      : value === "error"
        ? theme.text.feedback.error.base
        : value === "link"
          ? theme.text.link
          : theme.text.base
  return (
    <box flexDirection="column" paddingLeft={1}>
      <text wrapMode="word">
        <span style={{ fg: theme.text.muted }}>{props.card.head.label}</span>
        <Show when={props.card.head.note}>
          <span style={{ fg: theme.text.faint }}>{`  ·  ${props.card.head.note}`}</span>
        </Show>
      </text>
      <text wrapMode="word">
        <span style={{ fg: theme.text.base }}>
          <b>{props.card.head.title}</b>
        </span>
        <Show when={props.card.head.tag}>
          <span style={{ fg: theme.text.link }}>{`  ${props.card.head.tag}`}</span>
        </Show>
      </text>
      <Show when={props.card.head.chips}>
        {(chips) => (
          <box flexDirection="row" gap={1} paddingTop={1}>
            <For each={chips().options}>
              {(option, index) => (
                <text
                  fg={index() === chips().selected ? theme.text.base : theme.text.muted}
                  bg={index() === chips().selected ? theme.background.raised.high : undefined}
                  wrapMode="none"
                >
                  {` ${option} `}
                </text>
              )}
            </For>
          </box>
        )}
      </Show>
      <For each={props.card.sections}>
        {(section) => (
          <box flexDirection="column" border={["top"]} borderColor={theme.border.base} marginTop={1}>
            <Show when={section.title}>
              <text fg={theme.text.muted} wrapMode="none">
                {section.title}
              </text>
            </Show>
            <For each={section.rows ?? []}>
              {(row) => (
                <box flexDirection="row" gap={1}>
                  <text fg={theme.text.faint} wrapMode="none" width={labelWidth()} flexShrink={0}>
                    {row.label}
                  </text>
                  <box flexDirection={narrow() ? "column" : "row"} gap={narrow() ? 0 : 2} flexGrow={1} minWidth={0}>
                    <text fg={tone(row.tone)} wrapMode="word" flexShrink={narrow() ? 1 : 0}>
                      {row.tone === "strong" ? <b>{row.value}</b> : row.value}
                    </text>
                    <Show when={row.note}>
                      <text fg={theme.text.faint} wrapMode="word" flexShrink={1} minWidth={0}>
                        {row.note}
                      </text>
                    </Show>
                    <Show when={row.action && props.onAction}>
                      <text fg={theme.text.link} wrapMode="none" onMouseUp={() => props.onAction!(row.action!)}>
                        change
                      </text>
                    </Show>
                  </box>
                </box>
              )}
            </For>
            <Show when={section.quote}>
              <text fg={theme.text.base} wrapMode="word">{`“${section.quote}”`}</text>
            </Show>
            <Show when={section.text}>
              <text fg={theme.text.muted} wrapMode="word">
                {section.text}
              </text>
            </Show>
            <Show when={section.markdown}>
              <markdown content={section.markdown!} syntaxStyle={syntax()} conceal internalBlockMode="top-level" fg={theme.text.base} />
            </Show>
            <Show when={section.note}>
              <text fg={theme.text.faint} wrapMode="word">
                {section.note}
              </text>
            </Show>
          </box>
        )}
      </For>
    </box>
  )
}

/** The thesis as a file to edit before saving: front matter, then the document. */
export function thesisFileText(metadata: Record<string, unknown>) {
  const line = (key: string) => (typeof metadata[key] === "string" && metadata[key] ? `${key}: ${JSON.stringify(metadata[key])}\n` : "")
  return `---\n${line("title")}${line("statement")}${line("kill")}${line("horizon")}---\n\n${typeof metadata.body === "string" ? metadata.body : ""}\n`
}
