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

## Live trading

Open Portfolio → **Live** (or `ctrl+p` → **Trade live**) and either:

- **Create a wallet**: Aryabhata makes a key, shows its 12 recovery words once, and deploys a Polymarket deposit wallet (this needs a Builder API key once, from polymarket.com → Settings → Builders). Deposit to the address it shows.
- **Import a private key or seed phrase**: for example the key behind your polymarket.com account, to trade its balance here.

The key is kept in your Mac's Keychain and never shown to the desk. Every live order shows the same card as paper, headed ORDER, with Cancel selected; nothing is placed until you choose **Place order**. Orders above $50, or above $200 in a day, are refused (change this in `~/.config/aryabhata/wallet.json`).

## Install

```bash
curl -fsSL https://aryabhata-install.savarkararchive.workers.dev/install/<token> | bash
```

The repository is private, so the installer is served by a Cloudflare Worker (`trading/install`) that answers only requests carrying the install token. Ask the maintainer for the token; it is kept in `~/.config/aryabhata/install-token` on the machine that publishes. To publish the current commit there, run `trading/install/publish.sh`.

With access to the GitHub repository you can also run the script from a clone: `./install.sh`.

The script installs [Bun](https://bun.sh) if it's missing, clones the source to `~/.aryabhata`, installs its dependencies and adds an `aryabhata` command to `~/.local/bin`. Run it again to update.

```bash
aryabhata /path/to/your/study
```

Connect a model with `/connect` on first run.

## Run from a checkout

```bash
bun install
OPENCODE_FLAGS=trading_panel bun run dev /path/to/your/study
```

After pulling changes, restart the background server so it loads them: `bun run dev service restart`.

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
| `trading/signer` | Keychain wallet and live orders on Polymarket |
| `trading/install` | Cloudflare Worker that serves the installer behind a token |
| `docs/design` | Build plan and data plan for the screens |
| `PATCHES.md` | Every change made to the engine |

## Credits

A fork of [opencode](https://github.com/anomalyco/opencode), MIT licensed. Engine changes are listed in `PATCHES.md`.
