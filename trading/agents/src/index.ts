import analyst from "./prompts/analyst.txt" with { type: "text" }
import desk from "./prompts/desk.txt" with { type: "text" }
import researcher from "./prompts/researcher.txt" with { type: "text" }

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

/** Large tool results are saved under the data folder; agents may read them back. */
export const TOOL_OUTPUT = "*/aryabhata/tool-output/*"
const toolOutput = [allow("external_directory", TOOL_OUTPUT), allow("read", TOOL_OUTPUT)]

/** Market tools registered by the trading plugin; read-only, served from the world store. */
export const MARKET_TOOLS = ["market_search", "market_details", "market_chart", "market_book", "portfolio"] as const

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
      allow("skill"),
      allow("subagent", "researcher"),
      allow("subagent", "analyst"),
      ...MARKET_TOOLS.map((tool) => allow(tool)),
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
    allow: [allow("webfetch"), allow("websearch"), allow("read"), allow("market_search"), allow("market_details"), ...toolOutput],
  },
  {
    id: "analyst",
    name: "Analyst",
    description:
      "Answers quantitative questions by writing and running Python (pandas, numpy, scipy, statsmodels) in the analysis environment. Cannot browse the web.",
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
      ...toolOutput,
    ],
  },
]

/** Engine coding agents removed outright. Hidden helpers (title, summary, compaction) stay. */
export const REMOVED_AGENTS = ["plan", "explore", "general"] as const

/**
 * Engine agents kept but hidden: not in the picker and never the default. Our
 * agents' permissions never allow starting them (desk may only start researcher
 * and analyst). They stay registered only because the engine's own test suite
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
