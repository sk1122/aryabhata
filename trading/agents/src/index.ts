import os from "os"
import path from "path"
import analystTemplate from "./prompts/analyst.txt" with { type: "text" }
import desk from "./prompts/desk.txt" with { type: "text" }
import researcher from "./prompts/researcher.txt" with { type: "text" }
import skeptic from "./prompts/skeptic.txt" with { type: "text" }

export type Effect = "allow" | "ask" | "deny"
export interface Rule {
  action: string
  resource: string
  effect: Effect
}

export interface AgentDef {
  id: string
  name: string
  description: string
  mode: "primary" | "subagent"
  /** Hex colour for the agent's name and prompt bar, matching the aryabhata theme. */
  color: string
  system: string
  /** Applied in order after a leading deny-all, so anything not listed is unavailable. */
  allow: Rule[]
}

const allow = (action: string, resource = "*"): Rule => ({ action, resource, effect: "allow" })

/** The Python analysis environment the analyst works in (trading/analysis in this repo). */
export const ANALYSIS_DIR = path.resolve(import.meta.dir, "..", "..", "analysis")
/**
 * Where the analyst saves its scripts: the data folder, beside world.db, never the source tree.
 * Same rule as the Python package's world_path.
 */
export const SCRIPTS_DIR = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share"), "aryabhata", "scripts")
/** Where the analyst saves charts, beside the scripts that draw them. */
export const CHARTS_DIR = path.join(path.dirname(SCRIPTS_DIR), "charts")
const analyst = analystTemplate
  .replaceAll("{{ANALYSIS_DIR}}", ANALYSIS_DIR)
  .replaceAll("{{SCRIPTS_DIR}}", SCRIPTS_DIR)
  .replaceAll("{{CHARTS_DIR}}", CHARTS_DIR)

/** Large tool results are saved under the data folder; agents may read them back. */
export const TOOL_OUTPUT = "*/aryabhata/tool-output/*"
const toolOutput = [allow("external_directory", TOOL_OUTPUT), allow("read", TOOL_OUTPUT)]

/** Market tools registered by the trading plugin; read-only, served from the world store. */
export const MARKET_TOOLS = ["market_search", "market_details", "market_event", "market_chart", "market_book", "priced_in", "portfolio"] as const

/** Reading the trader's views, the causal map and this chat's exploration. Open to every agent. */
export const VIEW_READ_TOOLS = ["my_view", "thesis_get", "evidence_list", "track_record", "map_read", "explore_read"] as const

/** The desk's bookkeeping: notes, evidence, map links and explorations. Never the trader's forecasts. */
export const BOOKKEEPING_TOOLS = ["evidence_add", "not_found", "market_note", "map_link", "map_retire", "explore_open", "explore_settle", "explore_if"] as const

/**
 * What every sub-agent files as it works, so the map and the routes grow from what it finds:
 * evidence, searches that found nothing, new links and drivers, and new questions as routes.
 */
const GRAPH_TOOLS = ["evidence_add", "not_found", "market_note", "map_link", "explore_open", "explore_settle", "explore_if"] as const

/** The desk's own outputs, labelled as AI: its forecast, and theses it sees forming. Only the desk records them. */
export const DESK_TOOLS = ["desk_forecast", "thesis_draft"] as const

/** Kept from the engine defaults: reading secrets files always asks. */
const SECRETS: Rule[] = [
  { action: "read", resource: "*.env", effect: "ask" },
  { action: "read", resource: "*.env.*", effect: "ask" },
  { action: "read", resource: "*.env.example", effect: "allow" },
]

/**
 * Our agents replace the engine's coding agents (build, plan, explore, general).
 * Tool grants are the safety boundary, enforced by the engine's permission rules:
 * - desk: talks with the trader; can use the web and start the researcher or analyst; no shell, no file edits.
 * - researcher: reads the web; no shell, so a hostile page cannot make it run anything.
 * - analyst: writes and runs Python; no web access, so it never ingests untrusted pages.
 */
export const AGENTS: readonly AgentDef[] = [
  {
    id: "desk",
    name: "Desk",
    description: "The trader's desk assistant. Understands markets and the trader's book, helps form and test views.",
    mode: "primary",
    color: "#5fae9f",
    system: desk,
    allow: [
      allow("question"),
      allow("webfetch"),
      allow("websearch"),
      allow("todowrite"),
      allow("subagent", "researcher"),
      allow("subagent", "analyst"),
      allow("subagent", "skeptic"),
      ...MARKET_TOOLS.map((tool) => allow(tool)),
      ...VIEW_READ_TOOLS.map((tool) => allow(tool)),
      ...BOOKKEEPING_TOOLS.map((tool) => allow(tool)),
      ...DESK_TOOLS.map((tool) => allow(tool)),
      // Saving a thesis always asks the trader: Save or Not now.
      allow("thesis_save"),
      { action: "thesis", resource: "*", effect: "ask" },
      // Paper trading: reading the book is open; every order asks the trader: Place or Cancel.
      allow("paper_book"),
      allow("risk_read"),
      allow("order"),
      allow("paper_order"),
      // Every order asks, paper or live: the trader chooses Place or Cancel on the card.
      { action: "order", resource: "*", effect: "ask" },
      ...toolOutput,
    ],
  },
  {
    id: "researcher",
    name: "Researcher",
    description:
      "Researches one question by reading sources and extracting dated quotes as evidence. Use for news, filings, posts and anything on the web. Cannot run code.",
    mode: "subagent",
    color: "#c9955a",
    system: researcher,
    allow: [
      allow("webfetch"),
      allow("websearch"),
      allow("read"),
      allow("market_search"),
      allow("market_details"),
      allow("market_event"),
      allow("priced_in"),
      ...VIEW_READ_TOOLS.map((tool) => allow(tool)),
      ...GRAPH_TOOLS.map((tool) => allow(tool)),
      ...toolOutput,
    ],
  },
  {
    id: "skeptic",
    name: "Skeptic",
    description:
      "Works the other side of the view the chat leans to: opens and explores the routes that would make it wrong, with sourced evidence. Put 'route #<id>' and the view to argue against in the description. Cannot run code.",
    mode: "subagent",
    color: "#e26a75",
    system: skeptic,
    allow: [
      allow("webfetch"),
      allow("websearch"),
      allow("read"),
      allow("market_search"),
      allow("market_details"),
      allow("market_event"),
      ...VIEW_READ_TOOLS.map((tool) => allow(tool)),
      ...GRAPH_TOOLS.map((tool) => allow(tool)),
      ...toolOutput,
    ],
  },
  {
    id: "analyst",
    name: "Analyst",
    description:
      "Answers quantitative questions about markets by writing and running Python against live prices and the trader's data: base rates, price moves, backtests, position maths. Cannot browse the web.",
    mode: "subagent",
    color: "#9b87c9",
    system: analyst,
    allow: [
      allow("shell"),
      allow("read"),
      allow("write"),
      allow("edit"),
      allow("patch"),
      allow("glob"),
      allow("grep"),
      allow("market_search"),
      allow("market_details"),
      allow("market_event"),
      ...VIEW_READ_TOOLS.map((tool) => allow(tool)),
      ...GRAPH_TOOLS.map((tool) => allow(tool)),
      // The analysis environment and the scripts folder usually sit outside the chat's project folder.
      allow("external_directory", `${ANALYSIS_DIR}/*`),
      allow("external_directory", `${SCRIPTS_DIR}/*`),
      allow("external_directory", `${CHARTS_DIR}/*`),
      ...toolOutput,
    ],
  },
]

/** Engine coding agents removed outright. Hidden helpers (title, summary, compaction) stay. */
export const REMOVED_AGENTS = ["plan", "explore", "general"] as const

/**
 * Engine agents kept but hidden: not in the picker and never the default. Our
 * agents' permissions never allow starting them (desk may only start researcher
 * analyst and skeptic). They stay registered only because the engine's own test suite
 * creates sessions with it.
 */
export const HIDDEN_AGENTS = ["build"] as const

export const DEFAULT_AGENT = "desk"

/**
 * Full ruleset for an agent. The engine uses the last matching rule, so: deny
 * everything, then the agent's allow list, then the secrets rules on top.
 */
export function rules(agent: AgentDef): Rule[] {
  const readsFiles = agent.allow.some((rule) => rule.action === "read" && rule.resource === "*")
  return [{ action: "*", resource: "*", effect: "deny" }, ...agent.allow, ...(readsFiles ? SECRETS : [])]
}
