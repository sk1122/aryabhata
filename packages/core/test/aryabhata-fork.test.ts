// aryabhata: fork-level guarantees that keep this build separate from upstream opencode.
import { describe, expect, test } from "bun:test"
import { Global } from "@opencode/util/global"
import { ProviderPlugins } from "@opencode/core/plugin/provider"
import { guarded } from "@opencode/core/plugin/internal"
import { SessionSystemPrompt } from "@opencode/core/session/system-prompt"

describe("aryabhata fork", () => {
  test("uses its own config, data, cache and state folders", () => {
    for (const dir of [Global.Path.data, Global.Path.config, Global.Path.cache, Global.Path.state]) {
      expect(dir).toContain("aryabhata")
      expect(dir.split(/[\\/]/)).not.toContain("opencode")
    }
  })

  test("does not register the OpenCode Console provider", () => {
    expect(ProviderPlugins.map((plugin) => plugin.id)).not.toContain("opencode.provider.opencode")
    expect([...guarded]).not.toContain("opencode.provider.opencode")
  })

  test("base system prompt is the trading identity, not the coding one", () => {
    const prompt = SessionSystemPrompt.make(["shell"])
    expect(prompt).toContain("trading harness")
    expect(prompt).not.toContain("coding agent harness")
    // Tool guidance is still rendered into the placeholder.
    expect(prompt).toContain("Prefer dedicated tools over shell commands")
  })
})
