"""Read-only data access for analysis scripts.

Scripts written by the analyst agent (or the trader) use this package instead of
calling venue APIs by hand:

    from aryabhata_data import resolve, history, positions, forecasts

    prices = history("NO-FED-RATE-DEC26", days=30)      # live from Polymarket
    print(prices["price"].describe())

Everything returns a pandas DataFrame. Local data comes from the harness's
world.db, opened read-only; set ARYABHATA_WORLD to point at another file.
There are no order or wallet functions, by design.
"""

from __future__ import annotations

import os
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx
import pandas as pd

CLOB = "https://clob.polymarket.com"
# The CLOB rejects explicit windows longer than this, so longer ranges use its whole-history mode.
_MAX_WINDOW = 14 * 86_400

__all__ = [
    "world_path",
    "resolve",
    "instruments",
    "quotes",
    "candles",
    "history",
    "positions",
    "fills",
    "forecasts",
    "evidence",
    "theses",
]


def world_path() -> Path:
    """Where the harness keeps world.db."""
    override = os.environ.get("ARYABHATA_WORLD")
    if override:
        return Path(override)
    data = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    return Path(data) / "aryabhata" / "world.db"


def _connect() -> sqlite3.Connection:
    path = world_path()
    if not path.exists():
        raise FileNotFoundError(f"no world.db at {path}; run the harness once, or set ARYABHATA_WORLD")
    return sqlite3.connect(f"file:{path}?mode=ro", uri=True)


def _frame(sql: str, params: tuple = ()) -> pd.DataFrame:
    with _connect() as db:
        return pd.read_sql_query(sql, db, params=params)


def _ms(column: pd.Series) -> pd.Series:
    return pd.to_datetime(column, unit="ms", utc=True)


def resolve(ticker: str) -> str:
    """A ticker (FED-CUT-MAR26.Y), bare base (= its YES outcome), alias or instrument id → instrument id."""
    key = ticker.strip().upper()
    with _connect() as db:
        alias = db.execute("select target from alias where alias = ?", (key,)).fetchone()
        if alias:
            return alias[0]
        if db.execute("select 1 from instrument where id = ?", (ticker.strip(),)).fetchone():
            return ticker.strip()
        base, _, code = key.partition(".")
        row = db.execute("select event_id from ticker where base = ?", (base,)).fetchone()
        if not row:
            raise KeyError(f"unknown ticker {ticker}; search for it in the harness first")
        outcomes = db.execute("select id, outcome from instrument where event_id = ? order by rowid", (row[0],)).fetchall()
    def code_of(outcome: str | None) -> str:
        if (outcome or "").lower() == "yes":
            return "Y"
        if (outcome or "").lower() == "no":
            return "N"
        return ((outcome or "O").upper().split() or ["O"])[0][:4]
    wanted = code or "Y"
    for instrument_id, outcome in outcomes:
        if code_of(outcome) == wanted:
            return instrument_id
    if not code and outcomes:
        return outcomes[0][0]
    raise KeyError(f"no outcome {code} for {base}")


def instruments() -> pd.DataFrame:
    """Every instrument the harness has seen, with its ticker base."""
    frame = _frame(
        """select i.id, i.venue, i.name, i.outcome, i.event_id, i.active, t.base as ticker
           from instrument i left join ticker t on t.event_id = i.event_id"""
    )
    frame["active"] = frame["active"].astype(bool)
    return frame


def quotes(ticker: str) -> pd.DataFrame:
    """Every stored quote for an instrument, oldest first (bid, ask, mid, as_of)."""
    frame = _frame("select as_of, bid, ask, mid, source from quote where instrument_id = ? order by as_of", (resolve(ticker),))
    frame["as_of"] = _ms(frame["as_of"])
    return frame


def candles(ticker: str, interval: str = "1h") -> pd.DataFrame:
    """Price history the harness has already stored (offline)."""
    frame = _frame(
        "select time, open, high, low, close, volume from candle where instrument_id = ? and interval = ? order by time",
        (resolve(ticker), interval),
    )
    frame["time"] = _ms(frame["time"])
    return frame


def history(ticker: str, days: float = 30, fidelity_minutes: int = 60, as_of: datetime | None = None) -> pd.DataFrame:
    """Live price history from Polymarket for the last `days` up to `as_of` (default now): columns time, price.

    For backtests pass `as_of` so nothing after that moment is returned.
    """
    instrument_id = resolve(ticker)
    if not instrument_id.startswith("polymarket:"):
        raise ValueError("live history is only available for Polymarket instruments")
    token = instrument_id.split(":", 1)[1]
    end = int((as_of or datetime.now(timezone.utc)).timestamp())
    start = int(end - days * 86_400)
    params: dict[str, str | int] = {"market": token, "fidelity": fidelity_minutes}
    if end - start > _MAX_WINDOW:
        params["interval"] = "max"
    else:
        params.update(startTs=start, endTs=end)
    points = _get(f"{CLOB}/prices-history", params)["history"]
    frame = pd.DataFrame(points, columns=["t", "p"]).rename(columns={"t": "time", "p": "price"})
    frame = frame[(frame["time"] >= start) & (frame["time"] <= end)]
    frame["time"] = pd.to_datetime(frame["time"], unit="s", utc=True)
    return frame.reset_index(drop=True)


def positions() -> pd.DataFrame:
    """The latest stored position snapshot for every account."""
    frame = _frame(
        """select p.venue, p.account_ref, p.instrument_id, p.size, p.avg_entry, p.mark, p.value_usd,
                  p.unrealized_pnl_usd, p.status, p.as_of
           from position p
           join sync s on s.venue = p.venue and s.account_ref = p.account_ref and s.kind = 'position'
           where p.fetched_at = s.fetched_at"""
    )
    frame["as_of"] = _ms(frame["as_of"])
    return frame


def fills() -> pd.DataFrame:
    frame = _frame("select venue, account_ref, instrument_id, side, size, price, fee_usd, time from fill order by time")
    frame["time"] = _ms(frame["time"])
    return frame


def forecasts() -> pd.DataFrame:
    """The trader's forecasts with the market price at each (append-only)."""
    frame = _frame(
        "select id, target, probability, market_price, market_as_of, thesis_id, note, created_at from forecast order by created_at"
    )
    frame["created_at"] = _ms(frame["created_at"])
    frame["market_as_of"] = pd.to_datetime(frame["market_as_of"], unit="ms", utc=True)
    return frame


def evidence() -> pd.DataFrame:
    frame = _frame(
        """select id, thesis_id, claim_id, target, direction, strength, summary, quote, source_url, source_kind, seen_at, added_by
           from evidence order by seen_at"""
    )
    frame["seen_at"] = _ms(frame["seen_at"])
    return frame


def theses() -> pd.DataFrame:
    return _frame("select id, title, statement, horizon, kill, status from thesis order by updated_at desc")


def _get(url: str, params: dict) -> dict:
    """GET with two retries on dropped connections, 429 and 5xx."""
    for wait in (0.3, 1.0, None):
        try:
            response = httpx.get(url, params=params, timeout=20, headers={"user-agent": "aryabhata-analysis"})
            if response.status_code != 429 and response.status_code < 500:
                response.raise_for_status()
                return response.json()
        except httpx.TransportError:
            if wait is None:
                raise
        if wait is None:
            response.raise_for_status()
        time.sleep(wait)
    raise RuntimeError("unreachable")
