/**
 * world.db schema. Venue data only for now; theses, claims, forecasts and
 * evidence arrive in step 4. Times are epoch milliseconds. `fetched_at` is when
 * the harness fetched a row (drives freshness); `as_of` is when the venue says
 * the value was true (shown to the user and the agent).
 *
 * Quotes, books and position snapshots are appended, never overwritten, so
 * "what was the price when I made this forecast?" always has an answer.
 */
export const SCHEMA_VERSION = 1

export const DDL = `
create table if not exists meta (key text primary key, value text not null);

create table if not exists instrument (
  id text primary key,
  venue text not null,
  type text not null,
  symbol text not null,
  name text not null,
  quote_currency text not null,
  event_id text,
  outcome text,
  terms text not null,
  active integer not null,
  fetched_at integer not null
);
create index if not exists instrument_event on instrument (event_id);

create table if not exists event (
  id text primary key,
  venue text not null,
  title text not null,
  resolution_rule text not null,
  resolve_by integer,
  category text,
  instrument_ids text not null,
  fetched_at integer not null
);

create table if not exists quote (
  instrument_id text not null,
  as_of integer not null,
  bid real,
  ask real,
  last real,
  mid real,
  source text not null,
  fetched_at integer not null
);
create index if not exists quote_latest on quote (instrument_id, fetched_at);

create table if not exists book (
  instrument_id text not null,
  as_of integer not null,
  bids text not null,
  asks text not null,
  source text not null,
  fetched_at integer not null
);
create index if not exists book_latest on book (instrument_id, fetched_at);

create table if not exists candle (
  instrument_id text not null,
  interval text not null,
  time integer not null,
  open real not null,
  high real not null,
  low real not null,
  close real not null,
  volume real,
  primary key (instrument_id, interval, time)
);

create table if not exists account (
  venue text not null,
  ref text not null,
  label text,
  primary key (venue, ref)
);

create table if not exists position (
  venue text not null,
  account_ref text not null,
  instrument_id text not null,
  size real not null,
  avg_entry real,
  mark real,
  value_usd real,
  unrealized_pnl_usd real,
  status text,
  as_of integer not null,
  source text not null,
  fetched_at integer not null
);
create index if not exists position_snapshot on position (venue, account_ref, fetched_at);

create table if not exists sync (
  venue text not null,
  account_ref text not null,
  kind text not null,
  fetched_at integer not null,
  primary key (venue, account_ref, kind)
);

create table if not exists fill (
  venue text not null,
  account_ref text not null,
  venue_fill_id text not null,
  instrument_id text not null,
  side text not null,
  size real not null,
  price real not null,
  fee_usd real,
  time integer not null,
  source text not null,
  primary key (venue, venue_fill_id)
);
create index if not exists fill_account on fill (venue, account_ref, time);

create table if not exists resolution (
  instrument_id text primary key,
  outcome text not null,
  payout real not null,
  resolved_at integer not null,
  source text not null
);

create table if not exists ticker (
  base text primary key,
  event_id text not null unique,
  created_at integer not null
);

create table if not exists alias (
  alias text primary key,
  target text not null
);

create table if not exists focus (
  session_id text primary key,
  instrument_id text not null,
  updated_at integer not null
);
`
