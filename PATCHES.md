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

## Commands and widgets (step 3)

| File | Change | Why |
| --- | --- | --- |
| `packages/tui/package.json` | Depend on `@aryabhata/tui` | The TUI loads our plugin |
| `packages/tui/src/plugin/builtins.ts` | Register the trading TUI plugin | Slash commands (`/search`, `/market`, `/chart`, `/book`, `/portfolio`, `/account`, `/alias`) and the market side panel |

Everything else in step 3 uses opencode's plugin APIs from `trading/`: the server plugin registers an RPC
(`aryabhata.trading`) and agent tools; the TUI plugin registers slash commands, a `session.panel` widget, and
adds each result to the chat as a synthetic message.

## Look and branding

| File | Change | Why |
| --- | --- | --- |
| `packages/tui/src/theme/assets/v2/aryabhata.json`, `theme/index.ts`, `context/theme.tsx` | New warm-neutral theme, registered and used by default | Calm research-desk look |
| `packages/plugin/src/tui/context.ts`, `packages/tui/src/component/session-frame.tsx` | New `session.rail` slot on the left of the session, hidden below 130 columns | The trader's book beside the chat |
| `packages/tui/src/component/prompt/autocomplete.tsx` | Slash completion lists `suggested` commands first | Trading commands lead the list |
| `packages/tui/src/logo.ts`, `routes/home.tsx` | Aryabhata logo; trading example prompts | Branding |
| `packages/core/src/plugin/internal.ts` | `SkillPlugin` removed | Its skills are opencode's help and opencode issue reporter |
| User-facing strings in `packages/cli/src` and `packages/tui/src` | "OpenCode" → "Aryabhata" where it names the app (not opencode's Console/Zen/Go services) | Branding |

Planned: the TUI crash screen still offers to file an issue on upstream opencode's GitHub.

## Research desk (step 5)

| File | Change | Why |
| --- | --- | --- |
| `packages/tui/src/util/permission.ts`, `routes/session/permission.tsx` | A `thesis` permission renders as a thesis card with **Save thesis** / **Not now** | The desk asks before saving a view, with the same buttons as a file edit |
| `packages/tui/src/component/prompt/autocomplete.tsx` | A command typed out in full runs on the first Enter; `suggested` commands rank higher while filtering | No double Enter; `/s` finds `/search` first |
| `packages/core/src/tool/plugin/websearch.ts` | First web search uses the available providers without the consent form (form code removed) | The researcher must not stop on a setup question |
| `packages/core/src/plugin/websearch/tinyfish.ts` | Fails with the reason when keyless TinyFish's daily limit is used up (it arrives as a "result" linking to sign-up) or the reply can't be read, instead of returning it as results or as none | Agents read both as "searched and found nothing", which the research method treats as evidence |
| `packages/core/src/plugin/websearch/provider.ts`, `src/websearch.ts` | New `WebSearchProvider.Exhausted`: a used-up quota is rested and the query moves to another provider, like a 429 | A chat sticks to one keyless provider; when its quota ran out, every search in that chat failed while four others were free |
| `packages/core/test/plugin/websearch.test.ts`, `test/websearch.test.ts` | Tests for the daily-limit failure and the failover | Guards the above |

## Paper trading (step 6)

| File | Change | Why |
| --- | --- | --- |
| `packages/tui/src/util/permission.ts`, `routes/session/permission.tsx` | An `order` permission renders as an order card with **Place** / **Cancel**; thesis and order card text wraps | Every paper order the desk proposes asks the trader |
| `packages/tui/src/routes/session/index.tsx` | `thesis_save` and `paper_order` calls read as what they ask ("Save thesis …", "Paper buy $300 …"), not raw arguments | The chat shows intent, not JSON |
| `packages/tui/src/component/prompt/autocomplete.tsx` | The one-Enter rule compares the text typed before the token is removed | The step 5 version never fired |

## New screens, phase 1 (data flowing in)

| File | Change | Why |
| --- | --- | --- |
| `packages/schema/src/config/flag.ts` | New flag `trading_panel` | The new right panel lands over several phases; the old rail stays until it is done |
| `packages/core/src/plugin/internal.ts` | Registers `makeTradingPlugin({ panel: Flag … "trading_panel" })` instead of `TradingPlugin` | The trading plugin reads the flag without importing core (core imports the plugin) |
| `packages/core/test/aryabhata-agents.test.ts` | Fake host accepts `tool.hook`; expects the skeptic agent and the `desk_forecast`, `explore_if`, `thesis_draft` tools | The plugin now hooks tool calls to log route steps |

## New screens, phase 2 (the frame)

| File | Change | Why |
| --- | --- | --- |
| `packages/plugin/src/tui/context.ts` | New slots `home.panel` and `tabs.right`; `ui.panel.open` takes a preferred `width` | The right panel on home, the balance at the right of the tab bar, and a panel that opens at its designed width |
| `packages/tui/src/context/panel.tsx`, `plugin/api.tsx`, `component/session-frame.tsx` | The open panel's preferred width is the default pane width until the trader drags the edge; the rail column takes the width of what is drawn in it | The trading panel opens at 56 columns; with the new panel on, the empty rail takes no space |
| `packages/tui/src/context/panel.tsx`, `component/session-frame.tsx` | `ui.panel.open(..., { replacesSidebar: true })` hides the session sidebar from then on, even while the panel is closed | The trading panel takes the place of opencode's sidebar (title, context, cost) |
| `packages/tui/src/app.tsx` | The horizontal tab bar has a `tabs.right` slot after it | The account figure on every screen |
| `packages/tui/src/routes/home.tsx` | A `home.panel` column beside the prompt when the terminal is 140 columns or wider | The same five tabs on home, scoped to the study |
| `packages/tui/test/fixture/tui-client.ts` | Answers `aryabhata.trading/header` with the panel off | Engine tests start the trading TUI plugin; with the panel off they see the old layout |

## New screens, phase 3 (the tabs)

| File | Change | Why |
| --- | --- | --- |
| `packages/theme/src/tui/schema.ts`, `expand.ts`, `types.ts` | New optional theme role `text.link` (text that opens something when clicked); a theme without one uses its interactive accent (`text.formfield.$selected`) | Market names, sources and "open full transcript" are links; no existing role meant that. Checked: aryabhata dark and light, a v1 theme (Dracula) and a custom theme that sets it |

## New screens, phases 4 and 5 (pages and cards)

| File | Change | Why |
| --- | --- | --- |
| `packages/plugin/src/tui/context.ts`, `packages/tui/src/plugin/api.tsx` | `markdown.syntax()` gives plugins the theme's syntax styles; new slot `home.body` with `setActive` | The thesis page renders its Markdown document; home shows the desk's briefing and chats above the prompt |
| `packages/tui/src/routes/home.tsx` | While a plugin reports `home.body` active, home shows that slot and puts the prompt across the bottom, with the hint "starts a new chat in <folder>" | Screen 8 and first run (screen 13) |
| `packages/tui/src/component/prompt/index.tsx` | `placeholders.hint`: a plain hint after "Ask anything…" instead of a quoted example; with no model set yet it reads "No model yet · /connect" | Home's prompt says where a new chat goes |
| `packages/tui/src/routes/session/trade-card.tsx` (new), `permission.tsx` | An `order` or `thesis` permission whose metadata carries a `card` is drawn as that card: head, sections of rows, quoted rules, Markdown. Cancel / Not now come first and are selected; the thesis card adds Edit first, which opens `$VISUAL`/`$EDITOR` and replies with the edited file; tall cards grow to the screen and scroll with ↑↓; notes go under values below 80 columns; amber edge for orders, teal for theses | Screens 9, 10 and 16: a reflex Enter changes nothing, and the trader reads the full card before deciding |

## New screens, phase 6 (live trading)

| File | Change | Why |
| --- | --- | --- |
| `packages/tui/src/routes/session/index.tsx` | Permissions with action `order` always ask, even in auto-accept mode; the `order` tool reads as "Live buy $5 TICKER" or "Paper …" | Real money must never be placed without the trader choosing Place |
| `packages/tui/src/routes/session/permission.tsx`, `trade-card.tsx` | The card's `confirm` field names the Place button ("Place order" or "Place paper order") | Live and paper cards say which account they spend |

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
| `packages/tui/test/fixture/app.ts`, `packages/tui/test/session-wheel-focus.test.tsx` | Config disables `aryabhata.trading` | Engine UI tests run without the trading plugin's rail and RPC; `trading/tui` tests cover it |
| `packages/tui/test/{app-lifecycle,cli/tui/dialog-mcp,cli/tui/dialog-select,cli/tui/theme-mode,component/dialog-update,context/theme}.test.tsx` | Expect the Aryabhata name and default theme | Branding |
| `packages/cli/test/{updater-install,pair-remote-consent,mini,acp/session,acp/error}.test.ts` | Expect the Aryabhata name | Branding |
| `packages/tui/test/prompt-slash-enter.test.tsx` | New: `/cd` typed out runs on one Enter | Guards the one-Enter rule |
| `packages/core/test/tool-websearch.test.ts` | Consent-form tests replaced by "searches without asking"; the choose and disable form tests removed | The form is gone |

Our own tests: `packages/core/test/aryabhata-agents.test.ts`, `packages/core/test/aryabhata-fork.test.ts`,
`packages/cli/src/services/aryabhata-updater.test.ts`.

Known upstream failures on macOS: three shell-tool tests need bash 4+ (macOS ships 3.2).

## Planned

- Voice (`packages/core/src/voice.ts`) still calls opencode.ai inference when used; remove or repoint.
- TUI branding (logo, titles).
- TUI prompt submit: route `TICKER CODE` command lines to the function registry.
- Sandbox for shell commands run by the analyst agent.
