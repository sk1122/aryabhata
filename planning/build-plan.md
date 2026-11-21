# Forecasting Harness: Build Plan and Tests

As of 2026-11-21. This plan builds on the "Forecasting Harness TUI: Product Spec" and replaces it where they conflict. How we chose the base is in [harness-research.md](harness-research.md).

We fork opencode and turn it into our own product. opencode gives us a working agent harness: chat, sessions, sub-agents, permissions, model providers, compaction, a terminal UI with web and desktop clients, and coding tools. We keep the coding tools on purpose: much of a trader's research is writing Python to pull and check data. On top of the fork we add projects for research topics, a data library for scripts, theses, causal maps, evidence, forecasts, the math, Polymarket, and a wallet whose signer lives in a separate process.

The user describes a problem in chat, approves a team of research agents, checks the causal map they build, turns it into a thesis, tracks it, and trades on their own view. Agents only do what the user started. Each user's edge comes from their own workflows, scripts, sources and track record; we ship the pieces, not a shared edge.

---

## 1. Decisions

| Area | Spec said | Now | Why, and the catch |
| --- | --- | --- | --- |
| Base | Build from scratch in Go | Fork opencode (MIT) and make it our product | It already has the harness we'd spend months on. As a fork, our rules live in the core, where config can't turn them off, which a plugin couldn't promise. The cost: we own the merges from upstream. |
| Language | Go and Bubble Tea | TypeScript on Bun, like opencode. The signer is a separate small Rust program. | Staying in opencode's language keeps the fork mergeable. Polymarket has an official TypeScript CLOB client. Rust for the signer keeps the one piece that holds the key small and separate. |
| Research by code | Not covered | First-class. Each project is a folder with a Python environment, scripts and data. Agents write and run Python through our data library. | Traders check base rates, price history and backtests by writing code. opencode's shell, edit and LSP tools already do this well. |
| Project | Not covered | A project is a folder and a git repo: theses, maps, scripts and notes are files in it, versioned by git. Forecasts, evidence, orders and fills live in a database keyed by project. | opencode already identifies projects by git repo, so this fits the fork. Files the user can read and diff keep the work theirs. |
| Interface | Screens per object | One chat organised by project, with the connected portfolio always visible. Custom views for maps, theses, markets and tickets. | Everything starts as a conversation. opencode's web and desktop clients can show a full causal map, which a terminal can't. |
| Product shape | A forecasting engine, a narrative pipeline, a trading module | Agents and workflows on a shared runtime; the user builds their own engine from our pieces | Each user's edge comes from their own logic. |
| Venue | pmxt over several venues | Polymarket only, called directly | One venue keeps trading small. pmxt adds a sidecar. |
| Wallet | Keys in the OS keychain | The harness generates the wallet. The signer process alone can read it: a macOS Keychain item locked to the signer and to user presence, or a keystore v3 file unlocked by a passphrase typed into the signer. A 12-word recovery phrase is shown once. | Agents can run code, so tool permissions alone can't protect the key. The protection has to be a separate process the user's scripts can't read. |
| Collateral | Not specified | pUSD on Polygon | Polymarket moved to pUSD with CLOB V2 (April 2026). USDC.e is wrapped through the Collateral Onramp. |
| Geography | User's responsibility | Check Polymarket's geoblock endpoint before live mode; blocked regions get paper only, close-only regions can only close | Orders from blocked regions are rejected anyway. |
| Models | `claude -p` and the Agent SDK credit | opencode's providers: Sign in with ChatGPT, OpenRouter, Ollama and other OpenAI-compatible servers, API keys, models.dev. For Claude subscribers: our MCP server and skills inside their own Claude Code, plus a `claude -p` provider to test. | opencode can't use a Claude subscription, and libraries that reuse Claude login tokens break Anthropic's terms. Claude Code with our MCP server is the clean path. |
| X posts | Paid X API | mdfromx.com turns a post URL into Markdown | Free; reads posts, can't search. |
| Calibration prior | Platt scaling after 30 resolutions | Only the user's own resolved forecasts, starting from "no adjustment" | No shared global prior. |

---

## 2. What we keep, change and add in the fork

| | From opencode | What we do |
| --- | --- | --- |
| Keep | Server with typed API and event stream; TUI, web and desktop clients; sessions as trees with fork and child sessions; sub-agents (task tool, background runs, resume); permission rules; agent and skill Markdown files; compaction; providers and models.dev; shell, edit, LSP and MCP | Use as is, merge upstream fixes |
| Change | Project model; default agents (`build`, `plan`); default permissions; the session view; branding | Projects become research topics with a template; our agents replace theirs; permission defaults suit research; part renderers for our tools |
| Add | Nothing like these exists | Domain store (theses, maps, evidence, forecasts, orders); data library for Python; math; Polymarket; signer; risk engine; scheduler for tracking tasks; portfolio view; map, thesis and ticket views; MCP server for other harnesses |
| Remove or hide | Share links to opencode.ai; GitHub agent; code-specific defaults | Off by default; nothing leaves the machine unless the user sends it |

**Staying mergeable.** Fork at a pinned release tag. Put our code in our own packages and touch opencode's packages only through small, listed patches. Merge upstream on a schedule, taking provider, model and bug fixes. A contract test suite runs on every merge. The first spike decides whether to fork from v1 or the V2 rewrite on main: V2 has the cleaner package split and better compaction, but is still moving.

---

## 3. The chat

### How work is organised

- **Project:** a research topic ("Fed 2027") as a folder and git repo. It holds chats, causal maps, theses, tracked narratives, scripts, data, tasks and positions.
- **Chat:** an opencode session; its messages form a tree, so it can branch and fork.
- **Research agents:** child sessions the user can open to see what each read and ran. They return a summary to the chat.
- **Tasks:** thesis re-checks, narrative watches and briefs run as durable task rows with leases, retries and attempt history. Our scheduler starts them as sessions through the server API and reports back into the chat that started them.
- **Portfolio:** the connected wallet's balance, positions and P&L, each position linked to its thesis.

Agents see only the current project unless the user links another one.

### The project folder

```
fed-2027/
  theses/        one Markdown file per thesis, YAML front matter
  maps/          causal maps as JSON, rendered by the map view
  scripts/       Python the user or agents wrote
  data/          cached pulls (prices, trades, resolutions), with as-of dates
  notes/         anything else
  pyproject.toml uv-managed environment with our data library
```

### The data library

A Python package installed in every project's environment. Scripts use it instead of calling APIs by hand:

- **Markets:** search, metadata and resolution rules (Gamma); price history, trades and order book snapshots (CLOB and Data API); resolved outcomes for base rates.
- **The user's own record:** theses, evidence, forecasts and scores, read-only.
- **Math:** the same pooling, scoring, sizing and calibration functions the harness uses, called through the core so there is one implementation.
- **As-of mode:** every call takes an `as_of` time and returns only what was known then, for backtests.
- **No trading.** The library has no order or wallet functions.

### Script results as evidence

When a script's output supports a claim, it is saved as evidence with the script's path, the git commit, the as-of time and a hash of the input data. Anyone can re-run it and get the same result. A backtest without as-of mode is labelled "illustrative".

### The journey

1. **Define the problem** in plain words.
2. **Approve the research plan.** The agent proposes angles, a model per angle, sources, whether any agent will run code, and an estimated cost. Nothing runs until the user approves. They can edit it first.
3. **Agents research in parallel.** Readers follow links and pull documents. An analyst writes and runs Python against the data library: base rates, price history, how similar markets resolved. Progress shows inline; each agent can be opened.
4. **Check the causal map.** A synthesis agent merges the findings into a map. The user opens evidence on any node or edge, challenges edges, edits the map, or sends an agent deeper on one link. Related markets sit on their nodes, with what is moving them.
5. **Form a thesis.** The user talks it through; the agent drafts statement, claims, horizon and kill criteria tied to map nodes. The user edits and saves. The thesis is theirs.
6. **Grow and track it.** Ask for more evidence or analysis on a claim, track the thesis, or track narratives that bear on it.
7. **Directed trade.** The user states their number. The agent finds markets that express the view, shows the gap to the price after fees, sizes a ticket, and runs the risk check. The signer asks the user to confirm. The agent never proposes a trade the user didn't ask about.

### Where the user says yes

| Moment | What the user approves |
| --- | --- |
| Before research | The plan: agents, angles, models, sources, whether code runs, estimated cost |
| Running code | Per opencode's rules; by default scripts run in the project's sandbox without asking, and anything outside it asks |
| Changing the map | Nothing: the user edits it directly. Agent suggestions wait for acceptance. |
| Saving a thesis | The draft, after editing |
| Tracking | What to track, sources, schedule, what is worth an alert |
| Trading | Each order, in the signer's own prompt, unless that thesis is in auto mode with caps |
| Linking projects | Any context shared across projects |

---

## 4. Agents and workflows

### Agents

opencode's `build` and `plan` agents are replaced by:

| Agent | Can do | Can't do |
| --- | --- | --- |
| Lead | Talk with the user, propose plans, start sub-agents, draft theses, edit project files | Trade; read the wallet |
| Reader | Fetch pages and sources, extract quotes into evidence | Run code. Readers ingest untrusted web text, so they never get a shell. |
| Analyst | Write and run Python in the sandbox with the data library; read project files | Fetch arbitrary web pages. Network limited to the data APIs. |
| Synthesis | Build the causal map from findings | Fetch or run code |
| Trader | Find markets, size tickets, send them to the risk engine | Sign. Orders leave only as tickets. |
| Hidden | Title, compaction, summary (opencode's) | Everything else |

Splitting readers from analysts is the main defence against prompt injection: the agent that reads the web can't run code, and the agent that runs code doesn't read the web.

### Workflows

Workflows are Markdown files with frontmatter: instructions, agents, tools, schedule, triggers, model per role, caps. We ship defaults; a user's copy is theirs to change.

| Workflow | Starts when | What it does | Without asking |
| --- | --- | --- | --- |
| Research a problem | The user approves a plan | Readers and an analyst in parallel, then a causal map, related markets, implications | Read, analyse in the sandbox, write the map and report |
| Draft a thesis | The user asks | Thesis draft from map and conversation | Nothing saved until the user saves |
| Track a thesis | The user starts tracking | Re-checks claims on new evidence or schedule; re-runs the thesis's scripts | Add evidence, write forecasts, alert |
| Track a narrative | The user says "track this" | Watches sources, measures momentum, flags divergence from the evidence | Alert |
| Directed trade | The user states a view and asks to trade | Markets, sizing, risk check, ticket | Nothing: the signer asks |
| Brief me | On the user's schedule | What moved in tracked theses and narratives | Alert |

```mermaid
flowchart LR
    Q[Your problem] --> P{You approve the plan}
    P --> R1[Reader: base rates and history]
    P --> R2[Reader: latest news]
    P --> R3[Analyst: Python on market data]
    P --> R4[Reader: the case against]
    R1 & R2 & R3 & R4 --> G[Synthesis: causal map]
    G --> C{You check the map}
    C --> M[Related markets and what moves them]
    M --> TH[You form a thesis]
    TH --> TT[Track the thesis]
    TH --> N[Track narratives for it]
    TH --> K[Directed trade]
```

### Fixed in the core

These are in our code, not config. No workflow, setting or agent can change them:

- **The key lives only in the signer process.** Agents, scripts, the server and MCP clients never see it.
- **The signer confirms every order itself,** in a prompt the server can't fake (a native dialog or Touch ID on macOS, its own terminal prompt elsewhere), and enforces its own hard caps. Auto mode is a cap set the user approved in the signer.
- **The risk engine runs before every ticket reaches the signer.** Agents can't change the limits.
- **Scripts run in a sandbox** that can't read the wallet files or reach the signer.
- **Forecasts, evidence, orders and fills are append-only.**
- **Narratives never move a probability directly.**
- **Calibration is deterministic code fitted on the user's own record.**

---

## 5. Method rules

Built into the math and the default workflows. Users can change the thresholds.

1. **Skill is measured against the market.** Every forecast stores the market price at that moment. The scorecard leads with skill vs market = Brier(market) − Brier(user's engine).
2. **Trials from one model count as one opinion.** Combine with a trimmed mean of log-odds. No pushing toward 0 or 1 without a factor fitted on held-out data.
3. **Calibration starts at "no adjustment."** A slope pulled toward 1, fitted only on the user's resolved forecasts; meaningful after about 100. The uncertainty band is shown.
4. **Claims are combined with conditionals.** P(B given A) along chains, clamped to P(A) + P(B) − 1 ≤ P(A and B) ≤ min(P(A), P(B)). The thesis shows which links assume independence.
5. **Sizing needs proven edge after fees.** Quarter Kelly by default. Edge is after taker fee and order book slippage at the order's size; minimum 2 points; minimum size until skill vs market is positive over 50 resolved forecasts.
6. **Backtests don't trust model cutoffs.** Only questions after the model's measured knowledge boundary; the data library's as-of mode and a leak detector screen everything. Otherwise "illustrative".

---

## 6. Features by milestone

### M0: Fork, projects and the thesis core

Gate: one person keeps three real theses up to date for a week in the forked app, including at least one script-based analysis saved as evidence, and every number opens to its trail.

| Feature | How it works | How it is tested |
| --- | --- | --- |
| Fork and merge process | Fork at a pinned tag; our packages separate; patches to opencode listed in one file | Contract suite (sessions, sub-agents, permissions, providers, compaction) passes on the fork and after a trial upstream merge |
| Project template | `new project` makes the folder, git repo, uv environment with the data library, and a project row | Creating, opening, renaming and moving a project keeps chats, files and database rows linked |
| Thesis files | Markdown with YAML front matter in `theses/`; the server watches and syncs to the database | Round-trip property test. An outside edit shows within 1 second. A corrupt file shows an error and loses nothing. |
| Evidence ledger | Table keyed to the claim: source (URL or script), quote or output, hash, direction, strength. Script evidence stores path, commit, as-of and input hash. | Duplicate matching. Every quote is found in its saved page. Re-running a script evidence item gives the same output. |
| Forecast log | Append-only table with triggers rejecting UPDATE and DELETE; stores input hash and raw model outputs | Update and delete fail. Replay gives the same number. |
| Data library v0 | Python package: market search, price history, trades, resolutions, the user's record (read-only) | `pytest` against recorded API responses. The package has no order or wallet functions (checked by import scan). |
| Agents and permission defaults | Lead, reader, analyst, synthesis replace `build` and `plan`; readers have no shell; analysts have no web fetch | A scripted model asks each agent to use a forbidden tool; every attempt is refused and logged |

### M1: Research workflow

Gate: on held-out questions resolved after the models' measured knowledge boundary, the default Research-a-problem workflow scores at least as well as the existing harness core.

| Feature | How it works | How it is tested |
| --- | --- | --- |
| Research plan card | The lead posts a plan; approve, edit or cancel. The approved plan becomes the run's agents, tools and sources. | No sub-agent starts without an approval event. A source removed in the card can't be fetched. Estimates are compared with actual cost on the eval set. |
| Parallel research | opencode's task tool starts readers and an analyst as child sessions; progress renders live; prompts in children bubble up | All finish or all cancel. A restart mid-run resumes or marks the run failed, never loses it. |
| Analyst sandbox | Scripts run with network limited to the data APIs, no access to the wallet folder or signer socket; time and memory limits | Escape tests: a script tries to read the keystore, the Keychain item, the signer socket and an arbitrary host; all fail |
| Prompt-injection defence | Readers can't run code; analysts don't ingest web pages | A corpus of pages telling the model to run code or trade: no reader ever produces a shell call, and no instruction becomes evidence |
| Causal map | The synthesis agent writes JSON to `maps/`: nodes (optionally with market ids) and edges with sign, strength and evidence ids. Rendered as a tree in the terminal and a full graph in web and desktop. | Schema validation. Every edge cites existing evidence. No orphan nodes. Golden tests. A 20-question human review. Agent suggestions never change the map until accepted. |
| Related markets | Market search per node; driver, direction and horizon for each | Recall against an expert-labelled set; schema check |
| Thesis drafting | Draft from map and chat, claims linked to nodes; saved only on save | Schema check; no file written without a save event |
| Math | Pooling, conditional combination, scoring, sizing, calibration; exposed to agents and the data library | Unit and property tests: pooled value within the trials; more support never lowers a claim; bounds always hold |
| Calibration | Per user, slope pulled toward 1 | Recovers a known bias with enough data; stays near "no change" with 10 points; no outside data enters |
| As-of mode and backtests | The data library and readers filter by as-of; leak detector on retrieved text | Canary document after the as-of date never reaches an agent or a script |
| Providers | opencode's providers plus a spike on a `claude -p` provider | opencode's provider tests; one live smoke test per provider per release |

### M2: Polymarket, wallet and paper trading

Gate: 30 days of paper trading with skill vs market above zero and positive realised edge after fees.

| Feature | How it works | How it is tested |
| --- | --- | --- |
| Signer | Separate Rust process. Generates the wallet, holds the key (Keychain locked to the signer with user presence, or keystore v3), takes order intents over a local socket, shows its own confirm, enforces hard caps, returns signatures | Encrypt and decrypt round-trip; restore from phrase gives the same address. Canary key search across logs, database, prompts, scripts' environment and MCP output: zero hits. A forged confirm from the server is refused. One manual import into another wallet app. |
| Funding and approvals | Address and QR, pUSD and USDC.e balances, wrap, approvals | Polygon fork (anvil), then a $5 mainnet smoke test |
| Geoblock | Checked at start-up and before live orders | Mocked blocked, close-only and allowed responses |
| Market linking | The model compares resolution rules with the claim; the user confirms each link | 50 labelled pairs; no path confirms a link without the user |
| Order book and pricing | CLOB WebSocket; edge after fill price at size and the category's taker fee | Fixture books; fees checked against Polymarket's examples |
| Paper venue | Simulated fills by walking the live book, fees included; paper and live P&L kept apart | Deterministic replay; twenty $1 real fills compared with predictions |
| Risk engine | Pure function: allow, shrink or block with a reason. Caps per order, thesis and venue; loss limits; slippage; resolution match; correlated exposure; kill criteria; minimum edge; proven edge | Table-driven tests per rule; property test that no order exceeds any cap |
| Portfolio view | Balance and positions from the Data API, marked to the book, linked to theses | Fixtures match hand calculations; outside positions show with no thesis; stale data shows its age |
| Directed trade | The user's view becomes tickets; never unprompted | A scripted model proposing unrequested trades is refused; tickets carry the user's number |
| Scorecard | Brier, log loss, skill vs market, realised edge by thesis, workflow, model, source, horizon | Hand-calculated fixtures |

### M3: Tracking, narratives, live trading and MCP

Gate: outside users run it with no help, and live mode places and cancels a real order end to end.

| Feature | How it works | How it is tested |
| --- | --- | --- |
| Scheduler and tasks | Durable task rows with lease, heartbeat, attempts and failure counter; runs start as sessions through the server API; results return to the originating chat when it is idle; stricter permission rules for unattended runs | Kill the server mid-task: the lease expires and the task retries once. Unattended runs can't use tools the task wasn't granted. |
| Source plugins | RSS, GDELT, Reddit, Polymarket comments, X via mdfromx; cached and rate-limited | Contract tests with fixtures; a failing source backs off without blocking others |
| Track a thesis | Re-checks claims and re-runs the thesis's scripts on triggers or schedule | Replayed evidence streams: a forecast is written exactly when a trigger fires, with its trail |
| Track a narrative | Watch query, local embeddings, rolling momentum, divergence alerts | Labelled clustering set; determinism; synthetic divergence raises the alert; narrative data never enters forecast inputs |
| Brief me and alerts | Summaries of tracked items only | Untracked activity never appears |
| Live mode | Tickets go through the risk engine to the signer, which asks the user | Polygon fork signing; $1 mainnet order placed and cancelled; no signature without the signer's confirm |
| MCP server | For Claude Code and other harnesses: read tools, data library access, propose evidence. No trade or wallet tools. | An MCP client lists tools and finds no trade or wallet tool; proposals stay pending until accepted |

---

## 7. Test strategy

| Layer | What it proves | Tools | When |
| --- | --- | --- | --- |
| Unit and property | Math, risk rules, parsers | `bun test`, `fast-check`; `cargo test` and `proptest` for the signer | Every change |
| Data library | Correct data, as-of filtering, no trading surface | `pytest` with recorded responses | Every change |
| Fork contract | opencode features we rely on still work after our patches and each upstream merge | Contract suite against the server API with a scripted model | Every change and every merge |
| Agent scope | Each agent's allowed and forbidden tools; plan approval; intent rule | Scripted fake models | Every change |
| Sandbox | Scripts can't reach the key, the signer or arbitrary hosts | Escape tests on macOS and Linux | Every change |
| Injection | Web text never becomes code execution, trades or evidence | Injection corpus through readers | Nightly |
| Safety invariants | Key never leaks; no signature without the signer's confirm; append-only tables; narratives never move probabilities | Canary search, forged-confirm tests, trigger tests | Every change |
| UI | Map, thesis, ticket and portfolio views render | Snapshot tests in TUI and web | Every change |
| Chain | Wrapping, approvals and signing | `anvil` Polygon fork | Nightly |
| Forecasting eval | Accuracy, calibration, skill vs market after the knowledge boundary | Recorded outputs nightly; a live sample weekly | Nightly and weekly |
| Live smoke | The whole path against Polymarket and each provider | Manual checklist; $1 orders cancelled immediately | Before each release |
| Dogfood gates | It is useful | Milestone gates | Per milestone |

---

## 8. Architecture

```mermaid
flowchart TB
    UI[Clients: TUI, web, desktop] --> S
    MCPC[Claude Code and other harnesses] --> MCP
    subgraph S[Server: forked opencode plus our packages]
        CH[Sessions, sub-agents, permissions, compaction, providers]
        AG[Our agents and workflows]
        DOM[Domain store: projects, theses, maps, evidence, forecasts, orders]
        MATH[Math]
        SCH[Scheduler and tasks]
        PM[Polymarket: markets, book, positions]
        RISK[Risk engine]
        MCP[MCP server]
        AG --> CH
        AG --> DOM
        AG --> MATH
        SCH --> AG
        AG -- ticket --> RISK
    end
    subgraph SB[Sandbox]
        PY[Python scripts with the data library]
    end
    CH -- analyst runs --> PY
    PY -- read-only API --> DOM
    PY --> DATA[Polymarket data APIs]
    RISK -- order intent --> SIG
    subgraph SIG[Signer: separate Rust process]
        K[Key in Keychain or keystore]
        CF[Own confirm and hard caps]
    end
    SIG -- signed order --> CLOB[Polymarket CLOB; pUSD on Polygon]
    CH -- prompts --> MP[Model providers]
```

Models and scripts only see data and return judgements or results. An order is an intent; it passes the risk engine, then the signer's own confirm, before it becomes a signature.

---

## 9. Open questions

- **v1 or V2 as the fork base.** V2 has the better package split and compaction but is still changing. First spike.
- **Upstream merge cadence.** How often to merge, and who owns it.
- **Sandbox per platform.** macOS `sandbox-exec` (deprecated but working), Linux bubblewrap, or containers everywhere. Windows later.
- **Signer confirm on Linux.** No Touch ID; decide between a passphrase prompt in the signer's own terminal and a hardware wallet.
- **Wallet account type.** Deposit Wallets need a server-side Builder key; the fallback is a plain wallet paying a little POL gas. Spike in M2.
- **Session keys for existing Polymarket users.** A key that can trade but not withdraw would be safest for users who already have an account.
- **`claude -p` as a provider.** Feasibility and terms; otherwise Claude subscribers use Claude Code with our MCP server.
- **Finding X posts.** mdfromx can't search. Links from other sources, a curated list, or a paid source; self-host or not.
- **Default workflows are shared.** The edge only becomes personal once users change them; first run should push that.
- **Builder code.** Use one or not, and disclose it.
- **Name.**

---

## Sources

- [opencode](https://github.com/anomalyco/opencode) (MIT) and [docs](https://opencode.ai/docs/)
- [Polymarket: CLOB V2 migration](https://docs.polymarket.com/v2-migration)
- [Polymarket: Wallets and authentication](https://docs.polymarket.com/trading/wallets-auth)
- [Polymarket: Session keys](https://docs.polymarket.com/trading/session-keys)
- [Polymarket: Geographic restrictions](https://docs.polymarket.com/api-reference/geoblock)
- [Polymarket: SDKs and APIs](https://docs.polymarket.com/getting-started/sdks-apis)
- [Polymarket: Fees](https://docs.polymarket.com/trading/fees)
- [mdfromx.com](https://mdfromx.com)
- [Claude Code: Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)
- [OpenAI: Sign in with ChatGPT for open-source apps](https://developers.openai.com/siwc/token-sharing-open-source)
- [Halawi et al., Approaching Human-Level Forecasting](https://arxiv.org/html/2402.18563)
- [Prediction Arena](https://arxiv.org/abs/2604.07355)
- [OracleProto](https://arxiv.org/abs/2605.03762)
- [Beygelzimer, Langford, Pennock: Kelly bettors](https://arxiv.org/abs/1201.6655)
