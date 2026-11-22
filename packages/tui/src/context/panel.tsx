import type { PanelPresentation } from "@opencode/plugin/tui/context"
import { batch, createContext, createMemo, createSignal, useContext, type ParentProps } from "solid-js"
import { SESSION_PANEL_SPLIT_MIN_WIDTH } from "../ui/layout"

export type PanelTarget = {
  readonly plugin: string
  readonly name: string
  readonly sessionID: string
}

export function createPanelState() {
  const [current, setCurrent] = createSignal<PanelTarget>()
  const [requested, setRequested] = createSignal<PanelPresentation>("panel")
  const [width, setWidth] = createSignal(0)
  // aryabhata: the width the open panel asked for, used until the trader drags its edge.
  const [preferred, setPreferred] = createSignal<number>()
  // aryabhata: a plugin panel that takes the place of the session sidebar, which then never shows.
  const [sidebarReplaced, setSidebarReplaced] = createSignal(false)
  const canSplit = () => width() >= SESSION_PANEL_SPLIT_MIN_WIDTH
  const presentation = createMemo(() => (canSplit() ? requested() : "fullscreen"))
  return {
    current,
    width,
    canSplit,
    presentation,
    setWidth,
    preferred,
    sidebarReplaced,
    replaceSidebar: () => setSidebarReplaced(true),
    open(target: PanelTarget, presentation: PanelPresentation = "panel", width?: number) {
      batch(() => {
        setRequested(presentation)
        setPreferred(width)
        setCurrent((current) =>
          current?.plugin === target.plugin && current.name === target.name && current.sessionID === target.sessionID
            ? current
            : target,
        )
      })
    },
    close: () => setCurrent(),
    release(plugin: string) {
      if (current()?.plugin !== plugin) return
      setCurrent()
    },
    toggleFullscreen() {
      if (!canSplit()) return
      setRequested((current) => (current === "panel" ? "fullscreen" : "panel"))
    },
  }
}

const Context = createContext<ReturnType<typeof createPanelState>>()

export function PanelProvider(props: ParentProps) {
  return <Context.Provider value={createPanelState()}>{props.children}</Context.Provider>
}

export function usePanel() {
  const value = useContext(Context)
  if (!value) throw new Error("usePanel must be used within a PanelProvider")
  return value
}

export function useOptionalPanel() {
  return useContext(Context)
}
