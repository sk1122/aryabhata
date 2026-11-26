import { expect, test } from "bun:test"
import { matchModel } from "../src/agent-model"

const models = [
  { providerID: "claude-agent", id: "haiku", name: "Haiku" },
  { providerID: "claude-agent", id: "sonnet", name: "Sonnet" },
  { providerID: "openrouter", id: "anthropic/claude-haiku-4.5", name: "Claude Haiku 4.5" },
  { providerID: "openrouter", id: "anthropic/claude-haiku-5.5", name: "Claude Haiku 5.5" },
  { providerID: "openrouter", id: "deepseek/deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash" },
]

test("a model named in words becomes the exact one, from the chat's provider first", () => {
  expect(matchModel("haiku", models, "claude-agent")).toEqual({ model: "claude-agent/haiku" })
  expect(matchModel("Haiku 5.5", models, "openrouter")).toEqual({ model: "openrouter/anthropic/claude-haiku-5.5" })
  expect(matchModel("openrouter deepseek flash", models, "claude-agent")).toEqual({ model: "openrouter/deepseek/deepseek-v4.1-flash" })
  expect(matchModel("claude-agent/sonnet#high", models, "openrouter")).toEqual({ model: "claude-agent/sonnet#high" })
})

test("words that fit several models, or none, give the choices", () => {
  expect(matchModel("haiku", models, "openrouter")).toEqual({
    choices: ["openrouter/anthropic/claude-haiku-4.5", "openrouter/anthropic/claude-haiku-5.5"],
  })
  expect(matchModel("gpt", models, "claude-agent")).toEqual({ choices: ["claude-agent/haiku", "claude-agent/sonnet"] })
})

test("a helper never moves to another provider unless the words name it", () => {
  expect(matchModel("deepseek flash", models, "claude-agent")).toEqual({
    choices: ["claude-agent/haiku", "claude-agent/sonnet", "openrouter/deepseek/deepseek-v4.1-flash"],
  })
  // A guessed reference to a provider that isn't connected must not turn into another provider's model.
  expect(matchModel("anthropic/claude-haiku-5-5", models, "claude-agent")).toEqual({
    choices: ["claude-agent/haiku", "claude-agent/sonnet", "openrouter/anthropic/claude-haiku-5.5"],
  })
})
