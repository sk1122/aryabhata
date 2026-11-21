# How Existing Harnesses Work: Claude Code, opencode, Hermes

As of 2026-11-21. Studied from the versions installed on this machine: Claude Code 2.1.306, opencode 1.16.2 (and its newer V2 on GitHub), Hermes Agent 0.18.0. Only file layouts, database schemas, source code and public docs were read; no conversation content.

Decision since: fork opencode and make it our own product (see build-plan.md). The goal of this study: learn how each harness structures its runtime, organises work into projects and sessions, runs sub-agents, asks permission and manages context, then decide what our harness copies.

---

## 1. Side by side

| | Claude Code | opencode | Hermes Agent |
| --- | --- | --- | --- |
| Language, UI | Closed source; terminal UI | TypeScript on Bun; OpenTUI with SolidJS | Python core; two UIs: a Rich CLI and a newer Ink/React TUI over JSON-RPC |
| Process model | One process per session, plus a per-session socket so desktop, web and remote clients can attach. Background sessions with `--bg`. | A headless HTTP server with an OpenAPI spec; the TUI, web, desktop and IDE are all clients. In single-user mode the server runs in-process. | A gateway daemon hosts chat platforms, cron and the task board. CLI and TUI run their own agents and share SQLite with file locks. |
| Unit of work | Session: one JSONL file of records linked by `parentUuid` | Session row in SQLite; messages made of typed parts | Session row in SQLite; messages with FTS5 search |
| Project | Folder named after the working directory path | Row keyed by the git repo's first commit hash | Added later: a named set of folders, matched by path prefix |
| Branching | Record tree; fork copies to a new session; rewind via file checkpoints | `parent_id` on sessions; fork and revert; shadow git repo for file snapshots | `parent_session_id`; `/branch`, `/undo` |
| Sub-agents | Agent tool; own transcript per sub-agent; background by default; result arrives as a notification; resumable by id; depth and concurrency caps | Task tool creates a child session; progress renders live in the parent; child permission asks bubble up; resumable | `delegate_task`, max 3 parallel, depth 2; background results arrive as a new turn when idle, but are lost on restart. A durable task board (kanban) with leases, retries and dependencies. |
| Agent definitions | Markdown with frontmatter in `.claude/agents/` | Markdown with frontmatter in `.opencode/agents/` | Roles in code (`leaf`, `orchestrator`) |
| Skills | `SKILL.md`; description always loaded, body on use | Same format | Same format, grouped by category; skills double as slash commands |
| Permissions | Rules `Tool(pattern)`, checked deny, then ask, then allow, across layered settings files. Modes: manual, accept edits, plan, auto, bypass. "Don't ask again" writes a rule. | Ordered glob rules, last match wins, default ask. Replies: once, always, reject. Separate rules for unattended runs; policies can only deny. | Regex danger detection on shell commands, hard blocks no mode overrides, once/session/always/deny, a stricter policy for cron. Optional LLM auto-approve. |
| Scheduled work | A scheduled task is a prompt file | Unattended permission rules for scheduled runs | Cron in the gateway: script pre-pass, chaining, a `[SILENT]` reply to skip delivery, delivery errors tracked apart from agent errors |
| Memory | `CLAUDE.md` hierarchy; per-project memory index capped at 200 lines | Rules files and config | `MEMORY.md` and `USER.md` with small character caps, frozen once per session; a background review fork can edit memory and skills |
| Compaction | Writes a boundary record plus a summary; history kept | Prunes old tool output, then a hidden agent summarises; V2 summarises in the background and keeps a verbatim tail | Starts at 50% of the window; summary marked "reference only"; used to split sessions, moving back to in-place |
| Large tool output | Saved to disk; preview and path stay in context | Same | Same, plus a per-turn total budget |
| While the agent is busy | Messages queue | Steer (inject now) or queue (next turn) | `/steer` and `/queue` |

---

## 2. What all three agree on

These patterns showed up in every harness, so we treat them as settled:

1. **A session is a tree, not a list.** Each message points to its parent. Branching, rewinding and compaction all fall out of that.
2. **A sub-agent is a child session.** It has its own transcript, returns only a summary to the parent, can run in the background, and can be resumed by id.
3. **Agents and skills are Markdown files with frontmatter.** Only the short description is always in context; the body loads when used.
4. **Permission is rules plus a prompt.** Allow, ask or deny per tool and pattern; the prompt offers once, always or no; deny always wins.
5. **Big outputs go to disk.** The context gets a preview and a path.
6. **Compaction keeps history.** It adds a summary and marks a boundary; nothing is deleted.

---

## 3. Where they differ, and what we pick

| Question | Options seen | Our choice | Why |
| --- | --- | --- | --- |
| Who owns state? | Per-process sessions (Claude Code); one server (opencode); per-process with shared SQLite and locks (Hermes) | One daemon is the only writer; every UI is a client | Hermes shows the cost of several writers with file locks. opencode shows a clean client/server split works for a single user too. |
| Client protocol | Unix socket per session; OpenAPI over HTTP with SSE; JSON-RPC over stdio | JSON-RPC over a Unix socket, with a durable event log clients replay from a sequence number | opencode's live event stream drops events under load and needed a second, durable log. Build replay in from the start. |
| What is a project? | Working directory; git commit hash; folder set | A project folder and git repo per research topic, plus a project row; forecasts, evidence and orders link to it by id | Updated after choosing to fork opencode: scripts, theses and maps are files, so opencode's git-based project identity fits. |
| Durable sub-agents | Process-local (Hermes delegate); child sessions (opencode); separate transcripts (Claude Code) | Every sub-agent is a child session and a task row from the moment it starts | Research and tracking runs for hours or days; they must survive a restart. Hermes's task board has the right fields: lease, heartbeat, one row per attempt, failure count. |
| Message storage | JSONL with many record types; JSON blobs; columns | Typed parts with the fields we query promoted to columns (tool, status, market id, thesis id) | opencode's JSON blobs are hard to query; Claude Code's JSONL mixes telemetry into the conversation. |
| Approve shell or approve capabilities? | Regex on shell commands (Hermes); tool rules (others) | Keep shell and Python for analyst agents, inside a sandbox; readers that ingest web text get no shell | Traders research by writing code, so the shell stays. Safety comes from the sandbox, the reader/analyst split and a signer in its own process, not from parsing commands (Hermes needed about 2,900 lines for that). |
| "Always allow" for money | All three let a click save a permanent rule | Never for order placement. Each order is confirmed, or runs under a thesis's auto-mode caps the user set explicitly. | A saved rule is too easy to create by accident when it moves money. |
| LLM auto-approve | Claude Code auto mode; Hermes smart mode | Not for orders or wallet actions | A model judging whether to spend money is the failure we're guarding against. |

---

## 4. How this maps onto our product

### Organisation

- **Project.** A topic the user is working on, such as "Fed 2027". Holds chats, causal maps, theses, tracked narratives, tasks and positions.
- **Chat (session).** A tree of messages inside a project. Can branch ("what if the jobs report is weak?") and be forked into a new chat. Titles are generated by a small hidden agent from the first message, and the user can rename.
- **Research run.** The approved plan plus its 3–4 research agents. Each agent is a child session, so the user can open it and see what it read. The synthesis agent is another child; its output is the causal map.
- **Causal map, thesis, narrative.** First-class objects in the project, versioned, each linking back to the chat and evidence that produced it.
- **Task.** Anything that runs without the user watching: a thesis re-check, a narrative watch, a scheduled brief. A row with lease, heartbeat, attempts and a failure counter, as in Hermes's task board. Results come back as a new message in the chat that started it, delivered when no turn is running.
- **Search.** Full-text search over messages, evidence and theses across projects.

### Storage (one SQLite database plus a blob folder)

| Table | Holds |
| --- | --- |
| `project` | id, name, created, archived |
| `session` | id, project_id, parent_id (child or fork), kind (chat, research agent, synthesis, task run), title, agent, model, token and cost totals |
| `event` | id, session_id, parent_id, seq, type, version, payload. Append-only; every UI renders from this. |
| `part` | Typed message parts with queried fields as columns: tool, status, thesis_id, market_id |
| `task`, `task_run` | Scheduled and background work, one run row per attempt |
| `map`, `thesis`, `narrative`, `evidence`, `forecast` | The domain objects, each versioned or append-only |
| `permission_rule` | Saved allow and deny rules, scoped to user, project or workflow |

Large pages, order book snapshots and tool outputs go in the blob folder with a hash; the event keeps a preview and the hash.

### Agents and skills

- Workflows (research, draft thesis, track thesis, track narrative, directed trade, brief) are Markdown files with frontmatter, as all three harnesses do it: description, allowed tools, model per role, step and spend caps, schedule.
- Agent roles are files too: the research angles, synthesis, title, compaction.
- A sub-agent can't start further sub-agents by default (opencode's `general` and Hermes's `leaf` both do this). Depth cap 2, concurrency cap set by the user.

### Permissions

- Rules are allow, ask or deny per tool and resource; deny always wins (Claude Code's order). Scoped to user, project and workflow.
- Prompt replies: once, for this run, always (saved, shown, revocable), or no with a reason sent back to the agent.
- Unattended tasks get their own stricter rules (opencode and Hermes both have this): read and alert only unless the user granted more for that task.
- Hard blocks that no rule or mode overrides: signing outside the signer, orders without a confirm or auto-mode cap, changes to the risk limits by an agent.
- Prompts raised inside a research agent bubble up to the chat (opencode).

### In the chat

- Each tool call shows as one line; output collapsed; a detail view opens the full call (Claude Code and opencode).
- Each research agent shows live: current step, tool count, time, cost (opencode's Task block).
- A pinned list of running agents and tasks with their cost, so nothing runs out of sight (the thing Claude Code's background agents lack).
- Typing while agents work: Enter queues for the next turn; a steer key injects it now.
- Each domain tool gets its own renderer: map, thesis, market, ticket.

### Context

- Old tool output is pruned first, then a summary is written in the background while the cache is warm, keeping a recent tail verbatim (opencode V2). The summary is marked "reference only; the latest user message wins" (Hermes).
- Compaction is in place, keeping one session id (Hermes is moving away from splitting).
- Per-project memory file with a hard size cap, loaded once per session.

---

## 5. Things to avoid, from what went wrong for them

- **God files and parallel UIs.** Hermes has 11–12k-line files and two separate UIs. One client protocol; split rendering per part type.
- **Schema churn.** opencode renamed tools and tables between versions and kept both. Version event types (`thesis.created.1`) and config keys from day one.
- **Telemetry in the transcript.** Claude Code's session files mix API request digests in with messages. Keep logs separate.
- **State spread over many folders.** One database plus one blob folder.
- **Background work out of sight.** Always show what is running and what it costs.
- **Projects keyed to paths or git.** Ours are explicit.
- **Reverting with a shadow git repo.** Fine for files, wrong for money. Orders and fills are an append-only ledger; nothing reverts them.

---

## Sources

- Claude Code docs: [interactive mode](https://code.claude.com/docs/en/interactive-mode), [sub-agents](https://code.claude.com/docs/en/sub-agents), [permissions](https://code.claude.com/docs/en/permissions), [memory](https://code.claude.com/docs/en/memory); local `~/.claude` layout and transcript record types.
- opencode: [github.com/anomalyco/opencode](https://github.com/anomalyco/opencode) (tag v1.16.2 and main), [opencode.ai/docs](https://opencode.ai/docs/) ([server](https://opencode.ai/docs/server/), [TUI](https://opencode.ai/docs/tui/), [permissions](https://opencode.ai/docs/permissions/)); local `opencode.db` schema.
- Hermes Agent: local source at `~/.hermes/hermes-agent` (`AGENTS.md`, `tools/delegate_tool.py`, `hermes_cli/kanban_db.py`, `tools/approval.py`, `agent/context_compressor.py`, `cron/scheduler.py`); local `state.db` and `kanban.db` schemas.
