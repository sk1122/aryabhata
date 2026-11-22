# Aryabhata

A research desk for prediction markets, in your terminal.

Ask about any market or situation. The desk researches both sides, files its sources, gives its
forecast, and drafts a thesis you can keep. You trade on paper with $10,000 until you choose to go live.
Polymarket is the first venue.

## What it does

- **Chats with a desk agent** that reads live markets, order books and rules, and files evidence for and against.
- **Theses** are saved as Markdown documents with a "wrong if" condition, a horizon and the markets they rest on.
- **Paper trading** with risk limits per event, per cluster of linked markets and per day. Every order shows a card first: what you pay, what you get either way, the rule that decides the market, and how the order changes your limits. Cancel is the default.
- **Portfolio**: positions and resting orders in one table, P&L overall (open and realised) and per market, and a record of whether the desk's forecasts beat the market.
- **Right panel** with Markets, Theses, Routes, Evidence and Map for the current chat or the whole study.
- **Find markets** searches all of Polymarket by event and adds markets to the chat.

Live trading (a separate signer that holds your key) is in progress. The harness never reads, stores or sends a private key.

## Run it

Needs [Bun](https://bun.sh).

```bash
bun install
OPENCODE_FLAGS=trading_panel bun run dev /path/to/your/study
```

Connect a model with `/connect` on first run.

## Layout

| Path | What it is |
| --- | --- |
| `trading/world` | World model: SQLite store, markets, paper book, theses, forecasts |
| `trading/venue-polymarket` | Polymarket adapter (Gamma, CLOB, Data API) |
| `trading/venue-sdk` | Venue interface and contract tests |
| `trading/plugin` | Wires trading into the engine: tools, RPC, permission cards |
| `trading/functions` | Commands, widgets, page data and order cards from one definition |
| `trading/agents` | Desk, researcher and analyst agents |
| `trading/tui` | Pages, the right panel and Find markets |
| `trading/signer` | Separate signer process for live orders |
| `docs/design` | Build plan and data plan for the screens |
| `PATCHES.md` | Every change made to the engine |

## Credits

A fork of [opencode](https://github.com/anomalyco/opencode), MIT licensed. Engine changes are listed in `PATCHES.md`.
