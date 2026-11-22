// aryabhata: upstream opencode releases must never replace this fork.
import { describe, expect, test } from "bun:test"
import { FORK_UPDATES_DISABLED } from "./updater"

describe("aryabhata updater", () => {
  test("update checks and upgrades are disabled in the fork", () => {
    expect(FORK_UPDATES_DISABLED).toBe(true)
  })
})
