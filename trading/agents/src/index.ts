import analyst from "./prompts/analyst.txt" with { type: "text" }
import desk from "./prompts/desk.txt" with { type: "text" }
import researcher from "./prompts/researcher.txt" with { type: "text" }

/**
 * Our agents replace the engine's coding agents (build, plan, explore).
 * Tool grants are the safety boundary: the researcher reads the web but has no
 * shell; the analyst runs code but has no web access; the desk has neither.
 */
export const AGENTS = {
  desk: { mode: "primary", prompt: desk, tools: { shell: false, edit: false, web: true } },
  researcher: { mode: "subagent", prompt: researcher, tools: { shell: false, edit: false, web: true } },
  analyst: { mode: "subagent", prompt: analyst, tools: { shell: true, edit: true, web: false } },
} as const

export type AgentID = keyof typeof AGENTS
