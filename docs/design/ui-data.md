# Data behind the new screens

What each element of the approved and in-progress screens needs, where it comes from today, and what
has to be added to the store (`trading/world`) and the plugin before the screens can be built with
real numbers. Screens are on the "Aryabhata layouts" canvas, 1 to 7. The right panel's tabs are
Markets · Theses · Routes · Evidence · Map, without counts; each tab shows its counts on its own
filter toggles. Status: **have** (stored or fetched today), **compute** (derivable from what is
stored), **missing** (needs new data).

## Shared: tabs and counts (chat-scoped)

| Element | Source today | Status | To add |
| --- | --- | --- | --- |
| Markets N | `activity` (panel actions per chat) and `focus` | missing (partial) | `chat_market` table: session_id, event_id, first_seen, via (trader, desk). Written by `runCommand` whenever it runs with a session, which covers the trader's commands and the desk's tools. |
| Routes N | `branch` by session_id | have | |
| Evidence N | `evidence` has no chat | missing | `evidence.session_id` |

## 4 · Markets tab (the chat's list)

| Element | Source today | Status | To add |
| --- | --- | --- | --- |
| The chat's markets, last discussed first | | missing | `chat_market` (above), with `last_seen` |
| Short question per market | `instrument.terms.question` | have | |
| Yes price and weekly move | `quote`, price history | have | |
| You hold, order open | paper and real positions; resting orders | have / missing | resting orders, as below |
| Event tag ("in Fed decision") | `market_group` | have | |
| You hold N, Moved N | positions; price at first discussion | compute / missing | `chat_market.price_at` to measure "moved" |
| Search all markets, adds them to this chat | `/search` | have | write `chat_market` on pick |

## 5 · Map tab

| Element | Source today | Status | To add |
| --- | --- | --- | --- |
| Links touching this chat's markets | `map_link` and `map_node` | have (map) / missing (chat scope) | filter links by the chat's `chat_market` events |
| Cause, raises or lowers, effect; market or driver | `map_link.effect`, `map_node.kind` and title | have | |
| Strength, status (in your thesis, proposed) | `map_link.strength`, `map_link.status` | have | |
| Number of sources, opened evidence | `evidence.link_id` | have | |
| Why | `map_link.why` | have | |
| Filter, All / In your theses / Proposed | | compute | |
| Find links | desk with `map_link` tool | have | an explicit prompt for the desk when the button is pressed |

## 13 · First run, 14–16 · Narrow terminal

Studies get no screen: a study is the folder Aryabhata starts in, switched with opencode's existing picker.

| Element | Source today | Status | To add |
| --- | --- | --- | --- |
| Starter questions from what is moving | price history across the venue | compute | rank markets by move since yesterday; one cheap `generate.text` call turns the top three into questions |
| No model yet · /connect | opencode's provider sign-in | have | |
| Empty tab lines | | have | static text |
| Panel hides below ~140 columns, slides over the chat on ctrl+r or a market link, esc closes | terminal width | have | TUI layout rule |
| Cards at 80 columns: notes stack under values | | have | TUI layout rule |

## 12 · Portfolio, Record view

Portfolio has two views, Holdings and Record. Record covers paper and live together.

| Element | Source today | Status | To add |
| --- | --- | --- | --- |
| The forecast per market: the desk's, or the trader's where they replaced it | `forecast` (trader) | missing (desk) | `desk_forecast`, as in 1; the scored forecast is the trader's if one exists at that moment, else the desk's |
| Better than the market on N of M | `World.views.record()` scores forecasts | compute | the market's price at the moment of each forecast (price history) |
| Brier score, against the market's | `World.views.record()` | have / compute | |
| Too few to tell (under 20 resolved) | | compute | |
| Calibration rows by 10-point band | resolved forecasts | compute | forecasts under 50% fold to the other side |
| Your changes to the desk's number | `forecast` joined with the `desk_forecast` it replaced | compute | |
| Price moved your way after N of M entries | paper fills; price history a week after each fill | compute | for entries younger than a week, use the latest price and say so |
| Resolved theses: right or wrong, held or closed, wrong-if triggered, P&L | `thesis` status; market resolution; paper orders by `thesis_id` | compute / missing | `thesis.outcome` (right, wrong) and `thesis.kill_triggered_at`, set when the desk or the trader marks the kill condition met |

## 9 · Order card, 10 · Save-thesis card, 11 · Find markets

Both cards take the input's place at the bottom of the chat, through the existing permission prompt
(`ctx.permission.assert`, actions "order" and "thesis"). The safe choice (Cancel, Not now) is
selected first.

| Element | Source today | Status | To add |
| --- | --- | --- | --- |
| Order: side, size, market, who asked | the `paper_order` tool input; the session | have | |
| At market / Limit | paper fills at market | missing | resting limit orders, as in 1 |
| Average fill and the levels it walks | the paper fill walks the book | have | return the levels from the fill preview, not only the average |
| Fee, You pay, If Yes, If No | fee formula; cost | compute | |
| Desk forecast against the price | | missing | `desk_forecast`, as in 1 |
| Decided by: the clause, word for word | `instrument.terms.description` | have / missing | the clause that decides this market, chosen by the same model call that writes the resolving cases and cached with them; it must be a verbatim substring of the rules, checked before showing, else the card shows the whole rules text |
| Limits after this order | the risk checks | compute | measured values before and after, as in 8 |
| Thesis the order belongs to, change | `paper_order.thesis_id` | have | |
| Save thesis: title, wrong if, horizon, markets with Yes price | the `thesis_save` tool input; `quote` | have | |
| Document preview and file path | the Markdown body the desk wrote | have | |
| Edit first | write the file, open it in the trader's editor, save when it closes | missing | small TUI flow |
| Find markets: results grouped by event | the event-first search (`/search`) | have | |
| Markets per event, end date, Yes price | `market_group`, `instrument.terms`, `quote` | have | |
| Filters: Open, Ending this month, In this study | `instrument` status and end date; `chat_market` | compute | |
| "N in this chat" | `chat_market` | missing | as in 4 |
| Enter adds to this chat, tab opens on the right | | missing | write `chat_market` on pick |

## 8 · Home (the study), Portfolio page, live setup

The right panel has the same five tabs on every screen. On home it is scoped to the study, in a
chat to the chat. Portfolio is a page, not a tab: every screen's top line ends with the account
figure ("paper $10,007.69 +$7.69", from `Paper.book()`), which opens it.

| Element | Source today | Status | To add |
| --- | --- | --- | --- |
| Briefing "since you were last here" | price history, evidence, the desk | missing | the TUI records `last_seen_at` per study; on open, one cheap `generate.text` call over what moved since then (quotes, new evidence) writes the paragraph, cached until something new arrives |
| Chats in the study, filterable, last line and time | engine sessions under the study's directory | have | |
| Right panel tabs scoped to the study | the same sources as 1–7, filtered by the study instead of the chat | compute | forming theses from `thesis_draft`, as in 7 |
| Portfolio, paper: value, cash, P&L today and since start | `Paper.book()` | have / compute | P&L today needs a start-of-day mark (snapshot of book value at the first read of the day) |
| Limits used: largest event, largest cluster, loss today | the risk checks in `trading/functions/src/paper.ts` | compute | expose the measured values, not only pass/fail |
| Positions and resting orders, with their thesis | paper positions, `paper_order.thesis_id` | have / missing | resting orders, as in 1 |
| Live, read only: balance and positions by public address | Polymarket Data API by address | missing | a `live_account` record (address, added_at); positions and cash fetched by address, no key involved |
| Live setup: address check | Data API | missing | |
| Live setup: signer status | | missing | the signer (step 7): a separate process, started by the trader, reachable on a local socket; the plugin only asks it to sign orders the trader approved and reports connected / waiting |
| Live limits, largest single order | paper limits | missing | the same limits applied to live orders, plus a per-order cap |

## 7 · Theses tab (the chat's theses)

| Element | Source today | Status | To add |
| --- | --- | --- | --- |
| Theses this chat touches | `thesis_market` joined to the chat's `chat_market` events | compute (once `chat_market` exists) | |
| Title, "wrong if" line | `thesis.title`, `thesis.kill` | have | |
| Status: active, closed | `thesis.status` | have | a closing note ("replaced by …") as `thesis.closed_reason` |
| Status: forming (the desk sees one taking shape, not yet saved) | | missing | a `thesis_draft` row (session_id, title, kill, markets, created_at) written by the desk; "save as thesis" turns it into a thesis through the existing Save / Not now card |
| Paper P&L per thesis | `paper_order.thesis_id` | compute | the same per-thesis P&L method as the thesis page |
| Number of markets | `thesis_market` | have | |
| Filter, All / Active / Forming / Closed with counts | | compute | |
| Draft a thesis | the desk's `thesis_save` behind `ctx.permission.assert` ("thesis" action) | have | an explicit prompt for the desk when the button is pressed |
| Opening a row | the thesis page (screen 6) | have | |

## 6 · Thesis page

| Element | Source today | Status | To add |
| --- | --- | --- | --- |
| The document: title, "Wrong if" callout, then the body rendered as Markdown (sections, paragraphs, lists, quotes, market links) | the thesis Markdown file: front matter (title, kill, horizon, status) plus the body (`thesis.notes`) | have | the body is free Markdown and can be long; render it with the TUI's existing Markdown renderer, turning market tickers or names into links. The desk writes the body when it saves a thesis (Why, The case, What would change my mind). |
| Edit | opens the file in the trader's editor; changes sync back through `file_mtime` | have | |
| Saved, edited dates; file path | `thesis.created_at`, `updated_at`, file under `theses/` | have | |
| Markets it rests on | `thesis_market` | have | |
| Yes price per market | `quote` | have | |
| Forecast per market (AI) | | missing | `desk_forecast`, above |
| Your holdings per market | paper positions, `paper_order.thesis_id` | have | |
| Claims, with for/against counts | `claim`, `evidence.claim_id` | have / compute | |
| History: your number changing | `forecast` by target, with `created_at` | have | |
| History: the desk's forecast changing | | missing | `desk_forecast` keeps every value (append-only) |
| History: edits to the statement or claims | only the last `updated_at` | missing | a `thesis_revision` log (field, old, new, at), written when the store or the file sync changes a thesis |
| Score once resolved | `World.views.record()` scores forecasts per market | compute | per-thesis view over its markets' scored forecasts |
| Thesis P&L: open plus realised, positions, trade count | paper orders carry `thesis_id`; `Paper.book()` marks positions | compute | realised P&L per thesis (sum of closed trades) as a `Paper` method; live trades join it with the signer (step 7) |
| Trades on the thesis, newest first | `paper_order` where `thesis_id` matches | have | |
| Trade on this thesis | the order card, pre-linked to the thesis (`thesisId` already exists on orders) | have | |
| Right panel scoped to the thesis: Markets, Evidence, Map | `thesis_market`, `evidence.thesis_id`, links on its markets | have / compute | |
| Right panel scoped to the thesis: Routes | routes belong to chats | missing | `branch.thesis_id`, set when a route is opened in a chat about the thesis or tied to one of its markets |

## 1 · Markets tab (one market opened)

| Element | Source today | Status | To add |
| --- | --- | --- | --- |
| Question, end date | `instrument.terms` (question, endDate) | have | |
| Yes and No prices | `quote` mid for both outcomes | have | |
| Weekly move | price history (`World.history`, 1w) | have | |
| Forecast · AI, from the desk's research | none: by design only the trader records forecasts | missing | `desk_forecast` table (append-only): target, probability, rationale, session_id, created_at; a desk tool to record one. Scored at resolution beside the trader's forecasts. |
| Position | paper `held()` and real `positions()` | have | |
| Order (resting limit order) | paper trading fills at market only | missing | resting paper orders (limit price, status, cancel); real ones come with the signer (step 7) |
| Resolving cases | none | missing | `resolving_case` table: event_id, rules fingerprint (hash of the venue's text), cases JSON [{case, resolves}], created_at. Generated once per market by the desk; regenerated when the fingerprint changes. |
| Other markets in the event | `market_group` and `group_member` | have | |
| Rules, as written | `event.resolution_rule` and `instrument.terms.description` | have | |
| Back to all markets in this chat | | missing | `chat_market`, above |

## 2 · Evidence tab

| Element | Source today | Status | To add |
| --- | --- | --- | --- |
| Item: summary, for/against, source, date | `evidence` (summary, direction, source_url, seen_at) | have | |
| Market tag | `evidence.target` resolved to its ticker | have | |
| Opened: excerpt, link, who filed it and when | `evidence.quote`, `source_url`, `added_by`, `created_at` | have | |
| Filed in this chat, Evidence N | | missing | `evidence.session_id` |
| All / For / Against counts and filter | `evidence.direction` | compute | decide how "context" items show: a third toggle, or folded into All |
| Which route an item came from | | missing | `evidence.branch_id` |

## 3 · Routes tab

| Element | Source today | Status | To add |
| --- | --- | --- | --- |
| Route title, nesting, market tag | `branch` (title, parent_id, target) | have | |
| State: open, explored, ruled out (with reason) | `branch.state`, `branch.reason` | have | |
| State: exploring (an agent is working on it) | | missing | state `exploring`, set when a subagent starts on the route, settled when it finishes |
| State: moved, "moved 4.5 pts" | `branch.price_at` against the latest quote | compute | |
| Who explored it (desk, researcher, skeptic) | | missing | `branch.agent` |
| Against your view, Against you N | | missing | `branch.stance` (against, for, null) relative to the trader's thesis or forecast on the route's market |
| Agent steps (searched, read, compared, so far) | the subagent's session exists in the engine database but is not linked | missing | `branch.subagent_session_id`, and a `branch_step` log (branch_id, kind, text, at) written by a tool hook (`execute.after`) for search, fetch and evidence calls made in that session; "so far" is the agent's latest summary |
| Open full transcript | engine session of the subagent | missing | the same `branch.subagent_session_id` |
| If it happens: forecast 52% to about 35% | | missing | `branch.if_probability` and `branch.if_target`: the desk's conditional forecast for the route's market if the route comes true |
| Sources per route | | missing | `evidence.branch_id` |
| The skeptic agent | | missing | a new subagent that opens and explores routes against the view the chat is leaning to; permissions like the researcher's plus `explore_open` and `explore_settle` |

## Changes, in one place

Store (`trading/world/src/schema.ts`, with migrations for existing world.db files):
- `evidence`: add `session_id`, `branch_id`.
- `branch`: add `agent`, `stance`, `subagent_session_id`, `if_target`, `if_probability`; allow state `exploring`.
- `thesis`: add `closed_reason`, `outcome`, `kill_triggered_at`.
- New tables: `chat_market`, `desk_forecast`, `resolving_case`, `branch_step`, `thesis_draft`.
- Paper trading: resting limit orders.

Plugin and agents:
- Record `chat_market` in `runCommand` when a session is known.
- Pass the chat's session to `evidence_add` and to the explore tools. Mark routes `exploring` when a subagent starts and record its session id.
- A desk tool to record its forecast, and one to record a route's conditional forecast.
- Resolving cases generated by the desk (cheap model call), cached by the rules fingerprint.
- The skeptic agent, plus a hook that writes `branch_step` from the subagent's tool calls.

## Can it be built?

Yes, all of it, inside our own packages (`trading/world`, `trading/plugin`, `trading/agents`,
`trading/tui`). No engine changes are needed: the plugin API already has what each piece depends on.

| Piece | How | Engine hook it relies on | Effort | Risk |
| --- | --- | --- | --- | --- |
| New columns and tables, with migrations | the same pattern as `position.status` and `evidence.link_id` | none | small | none |
| `chat_market`, `evidence.session_id` | `runCommand` and the tools already receive the chat's session id | tool `context.sessionID` | small | none |
| Desk forecast | a `desk_forecast` tool and table, scored next to the trader's in `/record` | tools | small | none |
| Linking a route to its agent | the desk starts subagents with the engine's `subagent` tool, putting the route id in the description ("route #12: …"); an `execute.after` hook on that tool reads the route id and the child's session id (returned by the tool) and stores `subagent_session_id`, sets the route to `exploring` and records the agent | `ctx.tool.hook("execute.after")`, subagent output `sessionID` | medium | the desk has to follow the "route #id" convention; a route without it simply shows no steps |
| Agent steps | the same hook, on search, fetch and `evidence_add` calls made in a child session that is mapped to a route, writes a `branch_step` row | `execute.after` with the child's `sessionID` | medium | none |
| Settling the route | the agent calls `explore_settle`; as a fallback, the `experimental.idle` hook marks an `exploring` route explored when its child session goes idle | `ctx.session.hook("experimental.idle")` | small | the idle hook is marked experimental upstream |
| Open full transcript | the TUI opens the child session by id, as it already does for subagents | routing to a session id | small | none |
| Evidence tied to a route | `evidence_add` fills `branch_id` itself when it runs in a child session mapped to a route | tool `context.sessionID` | small | none |
| Resolving cases | one cheap model call per market through `experimental.generate.text`, cached by the rules fingerprint | `ctx.experimental.generate.text` | medium | the cases are model-written; they are labelled "worked out from the rules", the rules text stays below them, and the order card quotes the deciding clause word for word |
| Conditional forecast ("if it happens") | the desk records it with a tool when it opens or explores a route | tools | small | quality depends on the model; shown only when the desk gave one |
| Stance (against your view) | set when the route is opened (`explore_open` gains a stance); the skeptic always opens routes as "against" | tools | small | none |
| The skeptic agent | a subagent definition like the researcher, plus the explore tools, with a prompt to work the other side of the chat's current leaning | agent definitions | small | how useful it is depends on the prompt and model; needs testing in real chats |
| Resting paper limit orders | stored with a limit price; filled when a later quote or book crosses the limit (checked on every book read and on a timer the plugin runs while the server is up) | plugin scope (`Effect` fiber) | medium | a paper fill may lag the real cross by up to the timer interval |

Unchanged by design: the trader's own forecasts stay theirs (`/forecast` and the "Change my number" button); the desk's forecast is stored separately and labelled as AI.
