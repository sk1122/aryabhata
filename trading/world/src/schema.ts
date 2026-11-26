/**
 * world.db schema. Venue data only for now; theses, claims, forecasts and
 * evidence arrive in step 4. Times are epoch milliseconds. `fetched_at` is when
 * the harness fetched a row (drives freshness); `as_of` is when the venue says
 * the value was true (shown to the user and the agent).
 *
 * Quotes, books and position snapshots are appended, never overwritten, so
 * "what was the price when I made this forecast?" always has an answer.
 */
export const SCHEMA_VERSION = 4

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

create table if not exists user_event (
  id text primary key,
  slug text not null unique,
  title text not null,
  rule text not null,
  resolve_by integer,
  outcome text,
  resolved_at integer,
  created_at integer not null
);

create table if not exists thesis (
  id text primary key,
  title text not null,
  statement text not null,
  horizon text,
  kill text,
  status text not null,
  notes text not null default '',
  created_at integer not null,
  updated_at integer not null,
  -- When the thesis file was last written by the harness, so an edit made elsewhere can be told apart.
  file_mtime integer
);

create table if not exists thesis_market (
  thesis_id text not null,
  target text not null,
  primary key (thesis_id, target)
);

create table if not exists claim (
  id text primary key,
  thesis_id text not null,
  parent_id text,
  text text not null,
  target text,
  position integer not null,
  created_at integer not null
);

-- A probability on an event at a moment, with the market's price at that same moment. Never edited.
create table if not exists forecast (
  id integer primary key autoincrement,
  target text not null,
  probability real not null,
  market_price real,
  market_as_of integer,
  market_source text,
  thesis_id text,
  note text,
  created_at integer not null
);
create index if not exists forecast_target on forecast (target, created_at);
create trigger if not exists forecast_no_update before update on forecast
  begin select raise(abort, 'forecasts are append-only'); end;
create trigger if not exists forecast_no_delete before delete on forecast
  begin select raise(abort, 'forecasts are append-only'); end;

-- A dated, sourced item for or against a claim. Never edited.
create table if not exists evidence (
  id integer primary key autoincrement,
  thesis_id text,
  claim_id text,
  target text,
  direction text not null,
  strength text not null,
  summary text not null,
  quote text,
  source_url text,
  source_kind text not null,
  seen_at integer not null,
  added_by text not null,
  created_at integer not null
);
create index if not exists evidence_claim on evidence (claim_id);
create index if not exists evidence_thesis on evidence (thesis_id);
create trigger if not exists evidence_no_update before update on evidence
  begin select raise(abort, 'evidence is append-only'); end;
create trigger if not exists evidence_no_delete before delete on evidence
  begin select raise(abort, 'evidence is append-only'); end;

create table if not exists focus (
  session_id text primary key,
  instrument_id text not null,
  updated_at integer not null
);

-- Related markets a venue lists together (a date ladder, a price ladder, the options of one decision).
create table if not exists market_group (
  id text primary key,
  venue text not null,
  title text not null,
  exclusive integer not null,
  volume real,
  volume_24h real,
  fetched_at integer not null
);

create table if not exists group_member (
  group_id text not null,
  event_id text not null,
  label text,
  primary key (group_id, event_id)
);
create index if not exists group_member_event on group_member (event_id);

-- What the agents have learned about a market, a group or a driver: dated lines, newest last.
create table if not exists note (
  target text primary key,
  body text not null,
  updated_at integer not null
);

-- The causal map: markets and real-world drivers, and how one moves another.
create table if not exists map_node (
  id text primary key,
  kind text not null,
  title text not null,
  created_at integer not null
);

create table if not exists map_link (
  id integer primary key autoincrement,
  from_node text not null,
  to_node text not null,
  effect text not null,
  strength text not null,
  why text not null,
  -- proposed by an agent; accepted when the trader saves a thesis that rests on it; retired when it stops holding.
  status text not null,
  reason text,
  created_by text not null,
  created_at integer not null,
  updated_at integer not null,
  unique (from_node, to_node)
);

-- One chat's exploration: the possibilities it opened, explored and ruled out.
create table if not exists branch (
  id integer primary key autoincrement,
  session_id text not null,
  parent_id integer,
  title text not null,
  target text,
  state text not null,
  reason text,
  price_at real,
  created_at integer not null,
  updated_at integer not null
);
create index if not exists branch_session on branch (session_id);

-- What the trader did in a chat (opened a market, recorded a forecast), told to the agent once.
create table if not exists activity (
  id integer primary key autoincrement,
  session_id text not null,
  fn text not null,
  input text,
  notice text not null,
  at integer not null
);
create index if not exists activity_session on activity (session_id, at);

-- Paper trading: fake money, real order books. One account; a reset starts a new epoch.
create table if not exists paper_account (
  id integer primary key check (id = 1),
  start_cash real not null,
  epoch integer not null,
  day text,
  day_start_equity real
);

-- Every paper order, filled against the live book at the moment it was placed. Never edited.
create table if not exists paper_order (
  id integer primary key autoincrement,
  epoch integer not null,
  instrument_id text not null,
  side text not null,
  shares real not null,
  avg_price real not null,
  fee real not null,
  mid real,
  book_as_of integer not null,
  thesis_id text,
  breaches text,
  placed_by text not null,
  created_at integer not null
);
create index if not exists paper_order_epoch on paper_order (epoch, instrument_id);
create trigger if not exists paper_order_no_update before update on paper_order
  begin select raise(abort, 'paper orders are append-only'); end;
create trigger if not exists paper_order_no_delete before delete on paper_order
  begin select raise(abort, 'paper orders are append-only'); end;

-- The trader's risk limits, by rule name.
create table if not exists risk_limit (
  rule text primary key,
  value real not null
);

-- The markets a chat touched: one row per chat and market, with the Yes price at the first touch.
create table if not exists chat_market (
  session_id text not null,
  event_id text not null,
  via text not null,
  price_at real,
  first_seen integer not null,
  last_seen integer not null,
  primary key (session_id, event_id)
);
create index if not exists chat_market_event on chat_market (event_id);

-- The desk's forecast on a market, with the market price at that moment. Never edited.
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

-- Resolving cases worked out from a market's rules, kept until the rules text changes (fingerprint).
create table if not exists resolving_case (
  event_id text primary key,
  fingerprint text not null,
  cases text not null,
  clause text,
  created_at integer not null
);

-- Which chat started each subagent chat, so what a subagent files belongs to the chat that asked.
create table if not exists chat_child (
  child_session_id text primary key,
  session_id text not null,
  created_at integer not null
);

-- What an agent did while exploring a route: one line per search, read or evidence item.
create table if not exists coverage (
  id integer primary key,
  session_id text not null,
  question_id integer not null,
  branch_id integer,
  angle text not null,
  outcome text not null,
  note text not null,
  agent text not null,
  at integer not null
);
create index if not exists coverage_question on coverage (question_id, at);

create table if not exists branch_step (
  id integer primary key autoincrement,
  branch_id integer not null,
  kind text not null,
  text text not null,
  at integer not null
);
create index if not exists branch_step_branch on branch_step (branch_id, at);

-- A thesis the desk sees taking shape in a chat, before the trader saves it.
create table if not exists thesis_draft (
  id text primary key,
  session_id text not null,
  title text not null,
  statement text not null,
  kill text,
  horizon text,
  markets text not null,
  body text not null,
  status text not null,
  thesis_id text,
  created_at integer not null
);
create index if not exists thesis_draft_session on thesis_draft (session_id, status);

-- Paper limit orders waiting for the price. A filled one points at the paper_order it became.
create table if not exists paper_limit (
  id integer primary key autoincrement,
  epoch integer not null,
  instrument_id text not null,
  side text not null,
  shares real not null,
  limit_price real not null,
  thesis_id text,
  status text not null,
  order_id integer,
  placed_by text not null,
  created_at integer not null,
  updated_at integer not null
);
create index if not exists paper_limit_open on paper_limit (status, instrument_id);

-- The map's computed beliefs (research.beliefs), rewritten after each change, for analysis scripts.
create table if not exists belief (
  node text primary key,
  kind text not null,
  title text not null,
  market real,
  prior real not null,
  q real not null,
  desk real,
  contributions text not null,
  computed_at integer not null
);

-- Evidence a forming thesis rests on. It becomes the thesis's when the draft is saved.
create table if not exists draft_evidence (
  draft_id text not null,
  evidence_id integer not null,
  primary key (draft_id, evidence_id)
);

-- What each agent reported to the desk, under the route it went down, for the planner and later agents to read.
create table if not exists branch_report (
  branch_id integer not null,
  message_id text not null,
  text text not null,
  at integer not null,
  primary key (branch_id, message_id)
);

-- The <context> block given with each message, so every later request repeats it word for word in the same place.
create table if not exists context_block (
  session_id text not null,
  message_id text not null,
  block text not null,
  created_at integer not null,
  primary key (session_id, message_id)
);

-- Priced-in checks: did a market move before a piece of news or after it (functions/pricedin.ts).
create table if not exists priced_in (
  id integer primary key autoincrement,
  instrument_id text not null,
  news_at integer not null,
  price_at_news real not null,
  share real,
  verdict text not null,
  checked_at integer not null
);
create index if not exists priced_in_instrument on priced_in (instrument_id, checked_at);

-- Company models (models.ts): every version of a model's assumptions, and what it forecast.
create table if not exists model_version (
  ticker text not null,
  version integer not null,
  at integer not null,
  author text not null,
  summary text not null,
  assumptions text not null,
  outputs text not null,
  restored integer,
  primary key (ticker, version)
);

create table if not exists company_chat (
  session_id text primary key,
  ticker text not null
);

-- The model pack a company is forecast with, when the trader or desk chose one (functions/model.ts).
create table if not exists company_pack (
  ticker text primary key,
  pack text not null
);

-- Reported segment revenue the SEC data service does not carry, in dollars (functions/company-model.ts).
create table if not exists company_fact (
  ticker text not null,
  segment text not null,
  quarter text not null,
  value real not null,
  source text not null,
  at integer not null,
  primary key (ticker, segment, quarter)
);
`
