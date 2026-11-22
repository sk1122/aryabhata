# Patches to upstream opencode

Base: opencode `v2.3.2` (commit c0ad18b40), remote `upstream` = github.com/anomalyco/opencode.

Everything of ours lives in `trading/`. This file lists every change to opencode's own
files, with the reason, so upstream merges stay manageable. Keep it current. Inline
changes are marked with an `aryabhata:` comment where the file format allows.

## Workspace

| File | Change | Why |
| --- | --- | --- |
| `package.json` | Add `trading/*` to workspaces; add `aryabhata` run script | Our packages build in the same workspace |
| `.gitignore` | Ignore `trading/analysis/.venv/` | Python analysis environment |

## Identity and agents (step 1)

| File | Change | Why |
| --- | --- | --- |
| `packages/core/package.json` | Depend on `@aryabhata/plugin` | Core loads our built-in plugin |
| `packages/core/src/plugin/internal.ts` | Register `TradingPlugin` right after `AgentPlugin`; remove `PlanPlugin` and `OptimizePlugin.Plugins` from the built-in list; drop the Console provider from `guarded` | Our agents replace the coding agents; plan mode and the model-specific coding prompts are not part of a trading harness |
| `packages/core/src/session/runner/prompt/system.txt` | Trading identity instead of the coding one | Base prompt for any agent without its own (our agents carry their own) |

The trading plugin (`trading/plugin`) removes `plan`, `explore` and `general`, hides
`build` (kept only because the engine's own tests create sessions with it), and installs
`desk` (default), `researcher` and `analyst` with deny-by-default permissions.

## Separation from upstream opencode (step 1)

| File | Change | Why |
| --- | --- | --- |
| `packages/util/src/global.ts` | App folder `aryabhata` instead of `opencode` | Never share config, database or sessions with an installed opencode |
| `packages/core/src/plugin/provider.ts` | Remove `OpencodePlugin` (OpenCode Console / Zen provider) | No opencode account or console connection |
| `packages/cli/src/services/updater.ts` | `FORK_UPDATES_DISABLED`: update checks skipped | Upstream releases must never replace this fork |
| `packages/cli/src/commands/handlers/upgrade.ts` | `upgrade` refuses with an explanation | Same |
| `packages/cli/package.json` | Binary `aryabhata` (was `opencode`, `opencode2`) | Our command name |
| `packages/cli/src/commands/commands.ts` | Root command name and description | Branding |

## Upstream tests adjusted

| File | Change | Why |
| --- | --- | --- |
| `packages/core/script/test.ts` | Test config dir uses `aryabhata` | Matches the app folder |
| `packages/core/test/preload.test.ts` | Expect `aryabhata` folders | Same |
| `packages/core/test/plugin/supervisor.test.ts` | Expect the Console provider absent | It is removed |
| `packages/server/test/fetch.test.ts`, `packages/cli/test/{auth,debug-config,debug-heap-dump,debug-paths,mcp-auth-choices,server-connection,service,service-lifecycle}.test.ts` | Expect the `aryabhata` command name and app folder | Renamed |
| `packages/server/test/fetch-option.test.ts` | Console-through-fetch test skipped | Console provider removed |
| `packages/server/test/automation.test.ts` | Automation targets use `researcher`; the code-mode test runs under `build` | `general` removed; desk cannot execute code |
| `packages/cli/test/acp/subprocess.ts` | ACP subprocess tests re-enable `build` and `general` through config | These engine tests drive the coding agents |
| `packages/cli/test/upgrade.test.ts` | Skipped | Upgrades disabled |
| `packages/cli/src/server-process.ts` | Port-conflict hint says `aryabhata service set port` | Command name |

Our own tests: `packages/core/test/aryabhata-agents.test.ts`, `packages/core/test/aryabhata-fork.test.ts`,
`packages/cli/src/services/aryabhata-updater.test.ts`.

Known upstream failures on macOS: three shell-tool tests need bash 4+ (macOS ships 3.2).

## Planned

- Voice (`packages/core/src/voice.ts`) still calls opencode.ai inference when used; remove or repoint.
- TUI branding (logo, titles).
- TUI prompt submit: route `TICKER CODE` command lines to the function registry.
- Sandbox for shell commands run by the analyst agent.
