# Patches to upstream opencode

Base: opencode `v2.3.2` (commit c0ad18b40), remote `upstream` = github.com/anomalyco/opencode.

Everything of ours lives in `trading/`. This file lists every change to opencode's own
files, with the reason, so upstream merges stay manageable. Keep it current.

| # | File(s) | Change | Why |
| --- | --- | --- | --- |
| 1 | `package.json` | Add `trading/*` to workspaces | Our packages build in the same workspace |
| 2 | `.gitignore` | Ignore `trading/analysis/.venv/` | Python analysis environment |

## Planned

- `packages/core/src/session/runner/prompt/system.txt`, `packages/core/src/plugin/system-prompt/*.txt`: trading desk identity.
- `packages/core/src/agent.ts`: default agent `desk`; remove `build`, `plan`, `explore`.
- TUI prompt submit: route `TICKER CODE` command lines to the function registry.
- Remove accounts, console access and share features; branding.
- Sandbox for shell commands run by the analyst agent.
