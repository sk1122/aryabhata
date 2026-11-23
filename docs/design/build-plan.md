# Build plan for the new screens

This plan builds the 16 approved screens on the "Aryabhata layouts" canvas. The data that each
screen needs is in `docs/design/ui-data.md`.

**Language rules for this document.** The text uses ASD-STE100 Simplified Technical English, except
the **Success** paragraphs, which use plain English. Code, SQL and file paths are exact.

## General rules for all phases

1. Do one phase at a time. Make one commit at the end of each phase.
2. Use the commit format `type(scope): summary`. Do not add a co-author line.
3. Do not write new unit tests or stories for these phases. After each phase, do its end-to-end check
   yourself, in the real app, and make sure that every change in the phase works.
4. Run tests from the package directory, not from the repository root.
5. Run `bun typecheck` in each package that you change. Run `bun run check` from the root before each commit.
6. Keep the existing tests green. If a change breaks an existing test, update the test.
7. Write engine changes (`packages/*`) only when a phase says so. Record each engine change in `PATCHES.md`.

## Phase 0 · Store (`trading/world`)

### Goal

Add the tables, columns and methods that the screens need. Phase 0 changes no screen.

### Schema changes

In `trading/world/src/schema.ts`, set `SCHEMA_VERSION = 4`. Add this SQL to the end of `DDL`:

```sql
-- The markets that a chat touched. One row for each chat and market.
create table if not exists chat_market (
  session_id text not null,
  event_id text not null,
  via text not null,                 -- 'trader' | 'desk'
  price_at real,                     -- Yes price at the first touch
  first_seen integer not null,
  last_seen integer not null,
  primary key (session_id, event_id)
);
create index if not exists chat_market_event on chat_market (event_id);

-- The desk's forecast on a market. Never edited.
create table if not exists desk_forecast (
  id integer primary key autoincrement,
  target text not null,
  probability real not null,
  rationale text not null,
  market_price real,
  market_as_of integer,
  session_id text,
  created_at integer not null
);
create index if not exists desk_forecast_target on desk_forecast (target, created_at);
create trigger if not exists desk_forecast_no_update before update on desk_forecast
  begin select raise(abort, 'desk forecasts are append-only'); end;
create trigger if not exists desk_forecast_no_delete before delete on desk_forecast
  begin select raise(abort, 'desk forecasts are append-only'); end;

-- Resolving cases for a market, kept until the rules text changes.
create table if not exists resolving_case (
  event_id text primary key,
  fingerprint text not null,         -- sha256 of resolution_rule + terms.description
  cases text not null,               -- JSON: [{ "case": string, "resolves": "yes" | "no" }]
  clause text,                       -- a verbatim substring of the rules, or null
  created_at integer not null
);

-- What an agent did on a route: one line for each search, read or evidence item.
create table if not exists branch_step (
  id integer primary key autoincrement,
  branch_id integer not null,
  kind text not null,                -- 'search' | 'fetch' | 'evidence' | 'summary'
  text text not null,
  at integer not null
);
create index if not exists branch_step_branch on branch_step (branch_id, at);

-- A thesis that the desk sees in a chat, before the trader saves it.
create table if not exists thesis_draft (
  id text primary key,
  session_id text not null,
  title text not null,
  statement text not null,
  kill text,
  horizon text,
  markets text not null,             -- JSON array of event ids
  body text not null,                -- Markdown
  status text not null,              -- 'open' | 'saved' | 'dismissed'
  thesis_id text,                    -- set when saved
  created_at integer not null
);
create index if not exists thesis_draft_session on thesis_draft (session_id, status);

-- Paper limit orders that wait for the price. Filled rows point to their paper_order.
create table if not exists paper_limit (
  id integer primary key autoincrement,
  epoch integer not null,
  instrument_id text not null,
  side text not null,                -- 'buy' | 'sell'
  shares real not null,
  limit_price real not null,
  thesis_id text,
  status text not null,              -- 'open' | 'filled' | 'cancelled'
  order_id integer,
  placed_by text not null,
  created_at integer not null,
  updated_at integer not null
);
create index if not exists paper_limit_open on paper_limit (status, instrument_id);
```

### Column changes

In the `World` constructor (`trading/world/src/world.ts`), replace the two inline `alter table`
checks with one helper. Use the helper for the old columns and for the new columns:

```ts
const addColumn = (table: string, column: string, type: string) => {
  const columns = this.db.query<{ name: string }, []>(`pragma table_info(${table})`).all()
  if (!columns.some((c) => c.name === column)) this.db.exec(`alter table ${table} add column ${column} ${type}`)
}
addColumn("position", "status", "text")
addColumn("evidence", "link_id", "integer")
addColumn("evidence", "session_id", "text")
addColumn("evidence", "branch_id", "integer")
addColumn("branch", "agent", "text")
addColumn("branch", "stance", "text")                 // 'against' | 'for' | null
addColumn("branch", "subagent_session_id", "text")
addColumn("branch", "if_target", "text")
addColumn("branch", "if_probability", "real")
addColumn("thesis", "closed_reason", "text")
addColumn("thesis", "outcome", "text")                // 'right' | 'wrong' | null
addColumn("thesis", "kill_triggered_at", "integer")
```

Add `create index if not exists evidence_session on evidence (session_id)` after the column changes.

### Method changes

`trading/world/src/research.ts`:

```ts
export type BranchState = "open" | "exploring" | "explored" | "ruled_out"
export type Stance = "against" | "for"

markChat(sessionID: string, eventId: string, via: "trader" | "desk", priceAt?: number): void
chatMarkets(sessionID: string): ChatMarket[]            // last_seen newest first
openBranch(sessionID: string, input: { title: string; parent?: number; ticker?: string; stance?: Stance }): Branch
linkSubagent(branchId: number, childSessionID: string, agent: string): Branch   // sets state 'exploring'
branchForSession(childSessionID: string): Branch | undefined
addStep(branchId: number, kind: "search" | "fetch" | "evidence" | "summary", text: string): void
steps(branchId: number): BranchStep[]
setIf(branchId: number, ticker: string, probability: number): Branch
cases(eventId: string): ResolvingCases | undefined
saveCases(eventId: string, input: { fingerprint: string; cases: Case[]; clause?: string }): void
```

`trading/world/src/views.ts`:

```ts
async addDeskForecast(input: { target: string; probability: number; rationale: string; sessionID?: string }): Promise<DeskForecast>
deskForecasts(target?: string): DeskForecast[]
/** The one forecast for a market: the trader's latest if it is newer than the desk's, else the desk's. */
forecastOf(target: string, at?: Date): { probability: number; by: "trader" | "desk"; at: Date; marketPrice?: number } | undefined
saveDraft(input: Omit<ThesisDraft, "id" | "status" | "createdAt">): ThesisDraft
drafts(filter: { sessionID?: string; status?: DraftStatus }): ThesisDraft[]
settleDraft(id: string, status: "saved" | "dismissed", thesisId?: string): void
closeThesis(id: string, reason: string): Thesis
setOutcome(id: string, outcome: "right" | "wrong"): Thesis
markKill(id: string, at: Date): Thesis
addEvidence(input: { ...; sessionID?: string; branchId?: number }): Evidence   // two new optional fields
Record.markets: MarketScore[]   // one score per resolved market, from the forecast that stood last
evidence(filter: { ...; sessionID?: string; branchId?: number }): Evidence[]  // two new optional filters
async record(): Promise<Record>   // see below
```

Change `record()`. Each scored row uses `forecastOf` at the time of the forecast. Add these fields to `Record`:

```ts
beatMarket: { better: number; of: number }                       // forecast Brier < market Brier at the same moment
bands: { from: number; to: number; count: number; happened: number }[]   // 0.5–0.6 … 0.9–1.0; p < 0.5 folds to 1 − p
overrides: { resolved: number; betterThanDesk: number }          // trader forecasts that replaced a desk forecast
enough: boolean                                                  // scored.length >= 20
```

`trading/world/src/paper.ts`:

```ts
export interface OrderPreview { ...; levels: { price: number; shares: number }[] }   // the book levels the fill takes
async rest(input: { instrumentId: string; side: Side; shares: number; limitPrice: number; thesisId?: string; by: string }): Promise<RestingOrder>
cancel(id: number): RestingOrder
resting(): RestingOrder[]                                  // status 'open', current epoch
async sweep(): Promise<number>                             // fills open limits that the book crosses; returns the count
async measure(book?: PaperBook): Promise<{ event: Measure; cluster: Measure; dayLoss: { used: number; limit: number } }>
async thesisPnl(thesisId: string): Promise<{ open: number; realised: number; positions: number; trades: number }>
entries(): { movedYourWay: number; of: number; young: number }   // price 7 days after each buy (now, if younger) against the fill price
```

`Measure` is `{ id: string; title: string; used: number; limit: number }`. `used` is a fraction of equity.
`measure()` and `check()` both use `exposure()`, so the card and the Portfolio page show the same numbers.
`place()` returns the preview plus `orderId`, the new `paper_order` row.

Change `forecastFor()` in `paper.ts` to use `world.views.forecastOf()`. The `above_forecast` rule
then compares the price with the one forecast, from the desk or from the trader.

`walk()` returns the levels that it takes: `{ shares, notional, levels }`.

`sweep()` calls `place()` with `override: true` and `by: "limit #<id>"`. A limit order fills only
when the full size is available at or better than `limit_price`. Partial fills are not supported.

### End-to-end check

Do this check after the phase is complete. Do not add unit tests for this phase.

1. Copy your `world.db` to the scratchpad. Do not use the original file.
2. Write a check script in the scratchpad. The script opens the copy with the new `World` and the
   live Polymarket venue.
3. Make the script do these steps one time each, and print the result of each step:
   - Read `meta.schema_version`, and count the rows in `thesis`, `evidence`, `branch` and `paper_order`.
   - `markChat` two times on one market. `openBranch`, `linkSubagent`, `addStep`, `settleBranch`.
   - `addDeskForecast`, then `forecastOf`. `saveDraft`, then `settleDraft`.
   - `preview` a buy of 100 Yes on a live market. `rest` a buy far below the price, `sweep`, then `cancel`.
   - `measure`, `thesisPnl` on one thesis, `record`, `entries`.
4. Compare the output with these results:
   - `schema_version` is 4. The row counts are the same as before the change.
   - Each new method returns data, and no method fails.
   - The preview `levels` add up to 100 shares.
   - The far limit does not fill. After `cancel`, its status is `cancelled`.
   - `measure` gives the same percentages as the breaches that `check` gives.
5. Open the copy a second time. Make sure that the open does not fail.

### Success

You can open your existing world.db and nothing is lost: old theses, evidence and paper orders are
all still there. Every new piece of data the screens need can be saved and read back, and the
numbers (fills, limits, the record) match what you would work out by hand. Nothing on screen looks
different yet.

## Phase 1 · Plugin and agents (`trading/plugin`, `trading/agents`, `trading/functions`)

### Goal

Fill the new tables while the trader and the agents work. Give the TUI one call for each tab and page.

### Behaviour changes

1. **Chat markets.** In `trading/functions/src/run.ts`, add `named: boolean` to the result. It is true
   when the input named an instrument, and false when the runner used the chat's focus.
   In the RPC `run` handler and in the tool wrapper `add(...)` (`trading/plugin/src/index.ts`),
   after `runCommand` returns, do this when `sessionID` is set and `result.named` is true:
   ```ts
   world.research.markChat(sessionID, eventOf(result.focus), via, mid)
   ```
   `via` is `"trader"` for the RPC `run` when `quiet` is not true. `via` is `"desk"` for tools.
   Do not write a row for a quiet RPC call.
2. **Evidence and subagent chats.** The route hook records every subagent chat's parent in a
   `chat_child` table (`linkChild`, `chatOf`). Anything a subagent files or touches belongs to the
   chat that started it: `evidence_add` sets `sessionID: world.research.chatOf(context.sessionID)` and
   `branchId: world.research.branchForSession(context.sessionID)?.id`; chat markets, drafts and desk
   forecasts use `chatOf` too.
3. **New tool `desk_forecast`.**
   ```ts
   input: Schema.Struct({ ticker: Ticker, probability: Schema.Number, rationale: Schema.String })
   ```
   It calls `world.views.addDeskForecast(...)`. Reject a probability that is not between 0.01 and 0.99.
4. **New tool `explore_if`.**
   ```ts
   input: Schema.Struct({ id: Schema.Number, ticker: Ticker, probability: Schema.Number })
   ```
   It calls `world.research.setIf(...)`.
5. **`explore_open`.** Add `stance: Schema.optional(Schema.Literals(["against", "for"]))` to the input.
6. **`thesis_save`.** Add `body: Schema.String` (Markdown) to the input. Write the body to the thesis file.
   Before the permission card, call `world.views.saveDraft(...)`. On Save, call
   `settleDraft(id, "saved", thesis.id)`. On Not now, call `settleDraft(id, "dismissed")`.
7. **New tool `thesis_draft`.** It records a forming thesis with `saveDraft(...)` and shows no card.
   The desk calls it when a view takes shape. The trader can save it later from the Theses tab.
8. **Route link hook.** Add `ctx.tool.hook("execute.after", ...)`:
   - When `tool === "subagent"` and `status === "completed"`, read the route id from
     `input.description` with `/route #(\d+)/`. Read the child session id from `result`
     (the subagent output has `sessionID`). Call `linkSubagent(id, child, agent)`.
   - When `branchForSession(event.sessionID)` returns a branch and `tool` is `market_search`,
     `webfetch`, `websearch` or `evidence_add`, call `addStep(...)` with one short line from the input.
9. **Route settle fallback.** Add `ctx.session.hook("experimental.idle", ...)`. When the idle session
   is a child of an `exploring` branch, call `settleBranch(..., "explored")`.
10. **Resolving cases.** Add `trading/plugin/src/cases.ts`:
    ```ts
    export const ensureCases: (eventId: string) => Effect.Effect<ResolvingCases | undefined>
    export function verbatim(rules: string, clause: string): boolean   // exact substring after whitespace normalisation
    ```
    `ensureCases` makes a fingerprint (sha256 of `resolution_rule + "\n" + terms.description`).
    If the stored fingerprint is the same, it returns the stored cases. If not, it calls
    `ctx.experimental.generate.text` one time. The prompt asks for JSON
    `{ cases: [{ case, resolves }], clause }`. Decode the text with `Schema.decodeUnknownOption`
    and `Schema.UnknownFromJsonString`. If `verbatim(rules, clause)` is false, store `clause: null`.
    The prompt names the market's question, because markets in a group share their rules.
    Cases are worked out when an agent or the trader first touches a market, and again when its rules
    fingerprint changes; one call per market at a time. Do not wait for this call in a read: the read
    returns without cases and the TUI shows them after the `changed` event.
11. **Briefing and starters.** Add `briefing(study, since)` and `starters()` in `trading/plugin/src/home.ts`.
    `briefing` collects markets with a move of 2 points or more since `since`, and evidence filed
    since `since`. Then it calls `generate.text` one time for a 3-line paragraph. `starters` takes
    the 3 markets with the largest 24-hour move from the venue (`World.movers()`, which reads Polymarket's
    busiest events and their `oneDayPriceChange`) and calls `generate.text` one time for 3 questions.
    Keep each result in memory until a new quote or evidence row arrives.
12. **Limit sweep.** In the plugin scope, start one fiber:
    ```ts
    yield* Effect.forkScoped(Effect.repeat(Effect.promise(() => world.paper.sweep()), Schedule.spaced("30 seconds")))
    ```
    Also call `sweep()` at the start of each paper read. A fill can be up to 30 seconds late.
13. **Skeptic agent.** Add `skeptic` to `trading/agents/src/index.ts` with a prompt in
    `trading/agents/src/prompts/skeptic.md`. It has the researcher's permissions plus `explore_open`,
    `explore_settle`, `explore_if`. Its prompt tells it to open routes with `stance: "against"` the
    chat's current view, and to explore them with evidence.
14. **Desk prompt.** Tell the desk to: record its forecast with `desk_forecast` after research;
    put `route #<id>` in each subagent description; call `explore_if` when a route has a clear effect
    on a market; call `thesis_draft` when a view takes shape.

### RPC changes (`trading/plugin/src/rpc.ts`)

Add these methods. Each output is plain JSON.

```ts
/** One tab of the right panel. Scope is a chat, a thesis or the whole study. */
tab: {
  input: { scope: { sessionID: string } | { sessionIDs: string[] } | { thesisID: string };   // a study is its chats' ids, which the TUI knows
           tab: "markets" | "theses" | "routes" | "evidence" | "map";
           query?: string; filter?: string; open?: string }   // open = one market, route or item
  output: Unknown                                              // typed per tab in trading/functions/src/panel.ts
}
/** A page in the left column. */
page: {
  input: { page: "home" | "thesis" | "holdings" | "record"; id?: string; sessionIDs?: string[]; since?: number }   // "live" comes in Phase 6
  output: Unknown                                              // typed per page in trading/functions/src/pages.ts
}
/** The account figure in the top line, and whether the new panel is on. */
header: { input: {}; output: { account: "paper" | "live"; equity: number; pnl: number; panel: boolean } }
limit: { input: { id: number; action: "cancel" }; output: {} }
```

Add one RPC event: `changed: { sessionID?: string; kind: "markets" | "theses" | "routes" | "evidence" | "map" | "paper" | "cases" }`.
Publish it after each write that changes what a tab shows. The TUI refreshes the tab on the event and
stops polling.

`header.panel` is `Flag.enabled("trading_panel")`. Core registers the plugin as
`makeTradingPlugin({ panel: Flag.Service.use((flags) => flags.enabled("trading_panel")) })`, so the
trading plugin reads the flag without importing Core, and the TUI gets it from `header`. The flag key
is added in this phase.

### End-to-end check

Do this check after the phase is complete, with the flag off. Do not add unit tests for this phase.

1. Start `bun run dev:live` from the worktree.
2. In a new chat, ask: "How does the December Fed meeting look? Explore what could change it, and use a subagent for one route."
3. Ask the desk to save the view as a thesis. Choose Not now.
4. Ask the desk for a paper buy of 10 Yes with a limit 1 cent below the price. Choose Place.
5. Read `world.db` with `sqlite3` and make sure of these results:
   - `chat_market` has the Fed market for this chat, with `via = 'desk'`.
   - `desk_forecast` has at least one row for the market.
   - One `branch` row has `subagent_session_id`, an `agent`, and steps in `branch_step`. Its state is `explored`.
   - `evidence` rows from the chat have `session_id`. Rows from the subagent have `branch_id`.
   - `resolving_case` has a row for the market. Its `clause` is a verbatim part of the rules, or null.
   - `thesis_draft` has one row with status `dismissed`.
   - `paper_limit` has one row with status `open`. If the price moves to the limit, the row becomes `filled` in 30 seconds or less.
6. Call the RPC methods `tab`, `page` and `header` one time each. Make sure that each one returns data.

### Success

When you chat, the desk now keeps track of which markets the chat touched, writes down its own
forecast, links each explored route to the agent that explored it with a log of what that agent
searched and read, and works out the resolving cases for a market once. A skeptic agent can argue
the other side. If a resting paper limit order's price is reached, it fills within half a minute.
The TUI can ask for any tab or page in one call. The screens themselves still look as they did.

## Phase 2 · TUI frame (`trading/tui`, small engine changes)

### Goal

Show the new right panel with five tabs, the top line with the account figure, and the narrow
behaviour. Keep the old rail when the flag is off.

### Engine changes (record each in `PATCHES.md`)

1. (Done in Phase 1.) The flag `trading_panel` in `packages/schema/src/config/flag.ts`.
2. Add a slot `home.panel` to the home route, with the same input as `session.panel` but no `sessionID`.
   Put it in the home layout at the same width rules as the session panel.
3. Add a slot `tabs.right` at the right end of the tab bar, which is the top line on home and in
   sessions.
4. Narrow terminals use the engine's existing behaviour: below 140 columns the plugin does not open
   the panel; `ctrl+]` opens it with presentation `"fullscreen"` (it covers the chat) and `esc` closes it.
   `ctrl+r` is the engine's "Rename session", so the panel toggle is `ctrl+]`. No overlay presentation
   is added. Also: `ui.panel.open` takes a preferred `width` (56), and the rail column takes the width
   of what is drawn in it.
   The trading panel opens with `replacesSidebar: true`: opencode's session sidebar never shows while the
   flag is on, and closing the panel leaves the chat full width.

Do not make other engine changes in this phase.

### TUI changes (`trading/tui/src/`)

1. Add `panel.tsx`. It fills `session.panel` and `home.panel` when `header.panel` is true.
   It shows the tab row `Markets · Theses · Routes · Evidence · Map`, without counts.
   The selected tab uses `text.formfield.selected` and bold: a tab row is a selection control, and the
   secondary action's selected state has no colour in the built-in themes. All slots register at
   start-up and draw by the flag, so nothing registers after the app closes.
2. Add one file for each tab: `panel/markets.tsx`, `panel/theses.tsx`, `panel/routes.tsx`,
   `panel/evidence.tsx`, `panel/map.tsx`. In Phase 2, each file shows only the empty line of its tab
   (screen 13). Phase 3 fills them.
3. Scope rule: in a chat, scope is `{ sessionID }`. On a thesis page, scope is `{ thesisID }`. On home,
   scope is `{ sessionIDs }`, the ids of the study's chats.
4. Fill `tabs.right` with `paper $10,007.69 +$7.69` from RPC `header`. A click opens Portfolio. Add the
   command `Portfolio` to the `ctrl+p` list. Until Phase 4, Portfolio opens the paper book (`/paper`);
   `/portfolio` already names the live-account command, so the slash name is settled in Phase 4.
5. Remove the lone `paper` label from the home key row.
6. Refresh on the RPC event `changed`. Remove the focus polling.
7. When `header.panel` is false, keep the current rail (`rail.tsx`) and do not show the new panel.
8. If the theme has no token for a role in these screens, add the role to the theme schema, defaults,
   resolution and types first. Do not use raw hues.

### End-to-end check

Do this check after the phase is complete.

1. Start `OPENCODE_FLAGS=trading_panel bun run dev:live` at a width of 150 columns.
2. Open home, then a chat. Make sure that the five tabs show on the right, and that the top line shows the paper balance.
3. Click the balance. Make sure that the Portfolio command runs. Type `/portfolio` and `ctrl+p` → Portfolio. Make sure that both work.
4. Make the terminal 115 columns wide. Make sure that the panel is hidden. Push `ctrl+r`: the panel shows over the chat. Push `esc`: the panel closes.
5. Make the terminal 80 columns wide. Make sure that no line is cut.
6. Start `bun run dev:live` with the flag off. Make sure that the old rail shows and the new panel does not.

### Success

With the flag on, every chat and home shows the same five tabs on the right and your paper balance
at the top right. Making the terminal narrow hides the panel, and ctrl+r slides it over the chat.
With the flag off, everything looks exactly as before.

## Phase 3 · The five tabs (`trading/tui/src/panel/`)

### Goal

Fill each tab with real data from RPC `tab`, as on screens 1–5 and 7.

### Changes, in this order

1. **Markets** (screens 4 and 1). List: filter box, toggles `All N · You hold N · Moved N`, one row per
   market (short question, Yes price, weekly move, "you hold" or "order open", event tag), last
   discussed first, and the bottom button `Search all markets`. Detail, when `open` is set: sections
   PRICE (Yes, No, weekly move), FORECAST (one line: `86%  AI, from the desk's research`, or `yours`),
   POSITION, ORDERS (with `cancel`, which calls RPC `limit`), RESOLVING CASES, OTHER MARKETS IN <event>,
   RULES (text as written, scrolls). Buttons `Buy Yes · Buy No · Watch`. Back line `‹ N markets in this chat`.
2. **Theses** (screen 7). Filter box, toggles `All · Active · Forming · Closed` with counts, rows with
   title, status word, P&L and market count, and the `wrong if` line. A forming row shows `save as thesis`,
   which opens the save card with the draft. Bottom button `Draft a thesis`, which sends the desk the
   prompt "Draft a thesis from this chat." A row click opens the thesis page.
3. **Evidence** (screen 2). One list, newest first. Filter box, toggles `All · For · Against` with counts.
   Each item: FOR or AGAINST, summary, market tag, source and date. An open item shows the excerpt,
   the link, who filed it and when. `context` items show only under All.
4. **Routes** (screen 3). Tree with nesting, state word (`open`, `exploring`, `explored`, `ruled out`
   with reason, `moved 4.5 pts`), agent name, `against your view` mark, toggle `Against you N`.
   An open route shows its steps, `so far` summary, the conditional forecast with its market tag, its
   sources, and `open full transcript`, which routes to the child session.
5. **Map** (screen 5). Links that touch the scope's markets: cause, `raises` or `lowers`, effect,
   strength, status, source count, why. Toggles `All · In your theses · Proposed`. Button `Find links`,
   which sends the desk the prompt "Find causal links for the markets in this chat."

Every list uses one scroll box and a filter. Do not make one section for each market.

As built: the panel lives in `trading/tui/src/panel.tsx`. Market names, sources and links use a new
theme role, `text.link`. With the panel focused (leader, then →): `tab` / `shift+tab` switch tabs,
`↑` / `↓` select a row, `enter` opens it, `←` goes back, `ctrl+f` goes to the filter. A tab draws only
the data the server marked as its own, so switching tabs never shows another tab's rows.

### End-to-end check

Do this check after the phase is complete.

1. Start `OPENCODE_FLAGS=trading_panel bun run dev:live`. Use the chat from the Phase 1 check.
2. Open each tab. Compare each tab with its screen on the canvas (screens 1, 2, 3, 4, 5 and 7).
3. Markets: open one market. Make sure that all sections show, and that the rules text scrolls. Go back to the list.
4. Evidence: open one item. Make sure that the excerpt and the link show.
5. Routes: open the explored route. Make sure that the steps show. Click `open full transcript`. Make sure that the subagent's chat opens.
6. Theses and Map: make sure that the rows and the toggle counts agree with `world.db`.
7. Type in each filter box. Make sure that the list changes.
8. Ask the desk to search for 50 or more markets. Make sure that the Markets list stays quick and the filter still works.

### Success

Each of the five tabs shows what this chat has actually done: its markets with prices and your
positions, its theses, the routes the agents explored with their steps, the evidence with sources,
and the causal links. Lists stay quick and readable with hundreds of items, and clicking an item
opens its detail.

## Phase 4 · Pages (`trading/tui/src/pages/`)

### Goal

Show the pages that use the left column: thesis, Portfolio (Holdings and Record), home and first run.

### Changes

1. **Thesis page** (screen 6), `pages/thesis.tsx`. Back line, one metadata line (status, saved, edited,
   file path, `edit`), title, `Wrong if` callout, then the body rendered with the TUI's existing Markdown
   renderer. Market names in the body become links that open the market in the panel. The panel scope is
   `{ thesisID }` and opens on Markets with P&L and TRADES newest first. Bottom button `Trade on this thesis`.
   `edit` opens the file in `$EDITOR`. The existing `file_mtime` sync reads the changes back.
2. **Portfolio, Holdings** (screen 8b), `pages/portfolio.tsx`. Title with `Holdings · Record` toggle and
   `Paper · Live` toggle. Four values (Value, Cash, P&L today, P&L since start). LIMITS from `measure()`
   with the event or cluster name. One table with filter: Market, Holding, Now, P&L, Thesis. Resting
   orders are rows in the same table with `resting order` and `cancel`. Bottom button `Trade live`.
   "P&L today" is `equity − dayStartEquity`, which `book()` already keeps.
3. **Portfolio, Record** (screen 12), same file. THE FORECAST: headline from `beatMarket`, Brier line,
   the "too few to tell" note while `enough` is false, the bands table, and the overrides line only when
   `overrides.resolved > 0`. YOUR DECISIONS: headline from `entries()`. RESOLVED THESES: title, P&L, and
   one line with `right` or `wrong`, held or closed, and the kill state.
4. **Home** (screen 8), `pages/home.tsx` in the `home` route. Greeting, the briefing from Phase 1 with
   market tags, `N sources · written by the desk at HH:MM`, CHATS list with filter (title, last line,
   time). Input placeholder `Ask anything… starts a new chat in <study>`. Record `last_seen_at` for the
   study in TUI client storage (the `dev` storage channel in development).
5. **First run** (screen 13), same file. Show it when the study has no chats and no theses. One bold line,
   two lines of text, START WITH WHAT IS MOVING with the 3 starters, and, when no model is set,
   `No model yet · /connect` in the input box.

As built: pages are plugin routes (`thesis`, `portfolio`) that draw their own left column and the panel;
home's content goes into the engine's new `home.body` slot. Home's briefing and first run's starters
never hold up the read: the read answers with the last result and the desk writes a newer one in the
background, then says `home` changed. Movers leave out markets that end within two days (games swing on
the score). With no model yet, the input reads `No model yet · /connect` and each starter is "Why did this market move today?" over its real market. Keys: `esc` goes back; on Portfolio `tab` switches Holdings and Record; on a thesis
`ctrl+e` edits. Market names in the thesis document (question or ticker) are Markdown links; a click on one is
caught by the page and opens that market in the panel, with "‹ back to this thesis". "Trade on this thesis"
asks how much and starts a chat named after the thesis with that order, so it reaches the desk's order card.

### End-to-end check

Do this check after the phase is complete.

1. Start `OPENCODE_FLAGS=trading_panel bun run dev:live`.
2. Click the balance. Make sure that Holdings agrees with `paper` in the chat: value, cash, positions and the open limit order. Click `cancel` on the limit order. Make sure that it goes.
3. Switch to Record. Make sure that the numbers agree with `/record`.
4. Open a saved thesis. Make sure that the Markdown renders and that market names open in the panel. Click `edit`, change one line, and close the editor. Make sure that the page shows the change.
5. Go to home. Make sure that the briefing, the chat list and the Theses tab for the whole study show.
6. Start `bun run dev:live` in a new empty folder. Make sure that the first-run screen shows, with three questions about live markets.

### Success

Clicking your balance opens Portfolio, where you can see every position and order in one table,
how close you are to each limit, and on the Record view whether the forecasts beat the market and
whether your entries were good. A saved thesis opens as a readable document you can edit. Home tells
you what moved since you were last here and lists your chats. A brand-new study shows three live
questions to start from.

## Phase 5 · Cards and search

### Goal

Show the order card, the save-thesis card and the Find markets dialog, as on screens 9, 10, 11 and 16.

### Changes

1. **Order card**, `packages/tui/src/routes/session/permission.tsx` (engine, already changed in step 6)
   draws cards from `metadata`. Change the `order` metadata in `trading/functions` (`orderLines`,
   `orderOutput`) to give these sections, in order:
   - Head: `PAPER ORDER` or `ORDER`, who asked, `Buy 100 Yes`, market tag, `At market · Limit`.
   - COST: Fills at (average and the levels), Fee, You pay, If Yes, If No, Desk forecast (only when the
     price is above the forecast for a buy, or below it for a sell).
   - DECIDED BY: `clause` from `resolving_case`, in quotes, and `from the market's rules, word for word`.
     If `clause` is null, show the full rules text and the line `rules as written`.
   - LIMITS AFTER THIS ORDER: event and cluster, before and after, and the thesis with `change`.
   - Buttons: `Cancel` (selected first) and `Place paper order`.
   Add `limitPrice?: number` to the `paper_order` tool. With `limitPrice`, Place calls `paper.rest()`
   instead of `paper.place()`.
2. **At 80 columns** (screen 16), notes go under their values. The card scrolls with ↑↓ when it is
   taller than the screen. All values stay visible. Nothing is cut.
3. **Save-thesis card.** Change the `thesis` metadata: head `SAVE A THESIS`, title; rows Wrong if,
   Horizon, Rests on (each market with Yes price); DOCUMENT with the Markdown body in a scroll box and the
   file path. Buttons: `Not now` (selected first), `Save thesis`, `Edit first`. `Edit first` writes the
   file, opens `$EDITOR`, and saves the thesis when the editor closes with a changed file.
4. **Find markets dialog**, `trading/tui/src/search.tsx`, a dialog like the engine's pickers. Input,
   toggles `Open · Ending this month · In this study`, the count `N events · N markets`, results grouped
   by event (event title, market count, end date, `N in this chat`), an open event shows its markets with
   Yes price. Keys: ↑↓ move, → show markets, enter adds to this chat (`markChat(..., "trader")`), tab
   opens on the right. It uses the existing event-first search (`/search`).

As built: the cards are data from `trading/functions/src/cards.ts` (`orderCard`, `thesisCard`) drawn by
the engine's `trade-card.tsx`. `Paper.impact()` gives each limit before and after. "Edit first" replies
with the edited file as the rejection's message (`EDITED THESIS` then the file); the plugin saves that
version. The thesis row's `change` (or `t`) opens a picker of active theses; the choice returns as
`CHANGE THESIS <id>` and the plugin prices and asks again. The panel's Buy Yes / Buy No ask how much and
put the order to the desk, so every trade uses the same card. Find
markets is `trading/tui/src/search.tsx`, opened by "Search all markets" and `ctrl+p` → Find markets;
enter runs the `market` command in the chat, which records the market; tab also opens it in the panel.

### End-to-end check

Do this check after the phase is complete.

1. Start `OPENCODE_FLAGS=trading_panel bun run dev:live`.
2. Ask the desk to buy 100 Yes on a live market. Read the card. Compare it with screen 9. Push Enter. Make sure that no order is placed.
3. Ask again with a limit 1 cent below the price. Choose Place. Make sure that the order shows in ORDERS and in Holdings, not as a fill.
4. Ask the desk to save a thesis. Choose `Edit first`, change the title, and close the editor. Make sure that the saved thesis has the new title.
5. Open Find markets. Search `fed december`. Open an event. Push Enter on a market. Make sure that it shows in the Markets tab of the chat.
6. Make the terminal 80 columns wide. Ask for an order again. Make sure that all values show and that the card scrolls.

### Success

Before any trade you see one card with exactly what you pay, what you get either way, the sentence
in the rules that decides the market, and how the trade changes your limits; pressing Enter by
reflex cancels. Limit orders wait until the price is reached. Saving a thesis shows you the full
document first and lets you edit it. You can find any market and add it to the chat from one dialog.
All of this still works in an 80-column terminal.

## Phase 6 · Live trading (step 7)

### Goal

Show a real Polymarket account read-only, and place live orders through a separate signer that the
trader runs. The harness never reads, stores or sends a private key.

### Read-only account

1. Use the existing `account` table and `World.addAccount`, `positions(account)` and `fills(account)`.
   Add `live_setup` in `trading/functions`: input is a public address (`0x` and 40 hex characters).
   It calls `addAccount({ venue: "polymarket", ref: address })` and one `positions()` read.
2. The `page` RPC with `account: "live"` returns the account's value, cash (USDC), open P&L and positions.
3. Live setup page (screen 8c), `pages/live.tsx`: steps ACCOUNT, SIGNER, LIMITS, EVERY ORDER ASKS FIRST.
   `Finish setup` is disabled until the signer reports `ready`.

### Signer (`trading/signer`)

1. `trading/signer/src/main.ts` is a separate Bun process. The trader starts it with `aryabhata signer`.
   It reads the key from its own terminal prompt with no echo. It keeps the key in memory only.
2. It listens on the Unix socket `$XDG_RUNTIME_DIR/aryabhata-signer.sock` (or the data directory when
   that variable is not set), with file mode `0600`.
3. Messages (JSON lines):
   ```ts
   type Request =
     | { type: "status" }
     | { type: "sign"; order: { instrumentId: string; side: "buy" | "sell"; shares: number; limitPrice: number; approvedAt: number } }
   type Reply =
     | { type: "status"; ready: boolean; address: string }
     | { type: "signed"; signedOrder: unknown }
     | { type: "refused"; reason: string }
   ```
4. The signer has its own hard caps in its own config file: maximum USD for one order (default 50) and
   for one day. It refuses an order above a cap, even when the harness asks.
5. The harness never sends a key and never receives a key. It only sends approved orders.

### Harness changes

1. `paper_order` becomes `order`, with `account: "paper" | "live"` (paper by default). Keep `paper_order`
   as a deprecated alias until the next minor version.
2. For live: preview from the live book, show the same card with `ORDER` and `Place order`, then send
   `sign` to the signer, then post the signed order to the Polymarket CLOB with the venue adapter.
3. The same limits apply to live orders, plus the signer's caps.

As built, changed at the trader's request: there is no separate signer process. Portfolio → Live
offers Create a wallet or Import a private key or seed phrase. The TUI writes the key straight to the OS
keychain (`Bun.secrets`, `@aryabhata/signer/keychain`); the server reads it from there to sign with the
unified SDK `@polymarket/client`, and the key never reaches the agent, a file or a log. Create shows the
12 recovery words once; a new wallet is a Polymarket Deposit Wallet and needs a Builder API key once to
deploy, which is kept in the keychain too. The caps ($50 an order, $200 a day, `~/.config/aryabhata/wallet.json`)
and the two-minute approval window stay, and what was spent today survives a restart. Polymarket now
settles in pUSD (Protocol V2), so cash is the wallet's pUSD on Polygon, read from a public RPC. Polymarket
takes limit orders only, so "at market" is a limit at the last book level the preview walks. Orders always
ask, even in auto-accept mode.

### End-to-end check

Do this check after the phase is complete.

1. Start the signer with a new test key that the signer makes for this check. Use no real funds.
2. Send `status`. Send a `sign` above the cap. Make sure that the reply is `ready`, then `refused`.
3. Record every message on the socket during one test order. Make sure that no message contains key material.
4. **The trader does these steps, not the agent:** give your public Polymarket address on the live setup page. Start the signer and type your key into it. Place a $1 limit order far from the price, then cancel it.
5. Make sure that the positions and the cash agree with polymarket.com, and that the order shows there.

### Success

You can see your real Polymarket balance and positions inside Aryabhata just by giving your public
address. Live trading works only after you start the signer yourself and type your key into it;
Aryabhata never sees the key. Every live order shows the same card as paper and needs your
confirmation, and the signer refuses anything above its own caps.

## Order and size

| Phase | Depends on | Size |
| --- | --- | --- |
| 0 · Store | | medium |
| 1 · Plugin and agents | 0 | large |
| 2 · TUI frame | 1 | medium (engine slots) |
| 3 · Tabs | 2 | large |
| 4 · Pages | 2, parts of 3 | large |
| 5 · Cards and search | 1, 2 | medium |
| 6 · Live | 5 | large |

Phase 5 can start after Phase 2, in parallel with Phases 3 and 4, because it changes different files.

When all phases are done and you approve the result, delete the flag `trading_panel`, the old rail
(`rail.tsx`) and the checks that read the flag.
