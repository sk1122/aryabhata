# Research loop and the Bayesian map

Status: built 2026-11-23 (items 0-4). Method sources: `research-method-sources.md`.

## Why

From the 23 Nov research chats (AI maths, gold and macro):

- The desk changed a forecast from 65% to 50% because one researcher "could not find" a report.
  Nothing separates *not found* from *evidence against*.
- The desk answered with figures guessed from prediction-market prices before its research came back,
  then corrected itself afterwards.
- During a 10-agent sweep the map gained 0 links and 0 of 140 evidence items were attached to a link or
  a route. Sub-agents were tied to a route 0 times out of 26: binding relied on the desk writing
  `route #<id>:` in the description. Only the desk could add links or routes.
- "Bayesian causal map" turned into a price-consistency check, because the analyst cannot read the map.
- Evidence strength is inflated (154 of 361 items "strong") and 131 items are "context" with no
  direction, so they can't move a probability.
- A forecast was recorded as 97% Yes with the reasoning "resolves No".
- Answers were short tables of cents instead of an explanation of what is happening and why.

## 0. Only our instructions (done)

Trading agents no longer receive the engine's coding instructions (`AGENTS.md`), the skills list, code
references or the working directory; they keep the date. The desk loses the `skill` tool.

## 1. The map becomes a Bayesian network (ported from sozu `bayes-core`)

Same maths as `sozu-backend/packages/bayes-core`, in log-odds throughout:

```
q(node) = sigmoid( prior + Σ evidence + Σ propagated shocks )
prior          = logit(market mid)            for a market node
               = the desk's stated base rate  for a driver node (required when it is created)
evidence       = Σ (2·pTrue − 1) · logLR · ageDecay · ttrDecay      per evidence item on the node
propagated     = for each evidence item reaching the node by several paths, the strongest of
                 { direct softLogLR, shock · Π edge weights · depthDecay(hops) }   (max-pooled, no double count)
shock          = logit(q_new) − logit(q_old) at the node that moved
```

- **Edges** carry a signed weight in [−1, 1]: how much of the parent's log-odds move reaches the child.
  Agents set it with `map_link` (number, plus the old raises/lowers and strength as labels). Two
  negative edges compose to a positive path, as in sozu.
- **Evidence** carries `logLR` (how much more likely this report is if the market resolves Yes than if
  No) and `pTrue` (how sure we are the report is accurate). The tool takes a likelihood ratio
  band — "2×", "3×", "10×" — not "strong", so strength has a meaning. `ageDecay` (7-day half-life) and
  `ttrDecay` come straight from sozu.
- **Desk forecasts are shocks.** Recording 65% on a market moves that node; the move propagates to
  every market downstream, damped per hop. This is what "propagate the desk's probabilities to the
  downstream markets" means in code.
- **Routes are forward branches** (sozu layer 5, the mixture): a route's probability and its
  `explore_if` conditional give `q_final = P(status quo)·q_baseline + Σ P(route)·q(node | route)`.
  Fork-and-clamp runs in memory, never on the stored graph.
- The panel shows, per market: market price, the map's q, the desk's forecast, and the three biggest
  contributions (evidence or upstream nodes). When the desk's forecast and the map's q disagree by
  more than 5 points, the desk must say why.
- The analyst gets the same graph in Python: `aryabhata_data.graph()` returns nodes, edges, evidence
  and q, plus `search()` and `event()` so it stops reading SQLite by hand.

## 2. Agents grow the graph themselves

- Every sub-agent the desk starts gets a route automatically. If the desk names one (`route` field), it
  is used; otherwise one is opened under the chat's question with the sub-agent's description as
  title. No more convention in the description.
- Researcher, analyst and skeptic get `map_link`, `map_read`, `explore_open` (children of their own
  route by default), `explore_settle` and `explore_if`. Evidence they add is attached to their route
  and, when they name one, a link.
- Each sub-agent ends with a structured report the plugin records:
  - **Findings**: claims with source, date, likelihood ratio, the markets or links they bear on.
  - **New drivers and links**: written to the map as proposed.
  - **New questions**: opened as child routes, each with why it matters and what it would move.
  - **Searched, not found**: query, where, and whether finding it was *expected* if the claim were
    true. Recorded as `not_found`, never as evidence against unless marked diagnostic.
  - **What would change this view**.
- **The desk runs the loop**: after a wave returns, it reads the route tree, ranks open routes by how
  much resolving them would move a market the trader cares about (value of information), starts the
  next wave, and stops when the top open route would move nothing by more than a few points, or after
  the trader's budget (default 3 waves, 10 agents).

## 3. Forecast discipline, checked in code

- `desk_forecast` takes `lean: "yes" | "no"` and `because`: the evidence or route ids that moved it.
  The tool refuses a probability on the wrong side of 50% from `lean`, and a move of more than 10
  points without new evidence since the last forecast.
- A `not_found` item cannot move a forecast unless it is marked diagnostic with the reason.
- The desk may not state a figure that is not in a tool result. While research it started is running,
  it replies with what it launched and why, not with a provisional answer built from market prices.

## 4. Prompts rewritten from sourced method

Desk, researcher, analyst and skeptic prompts rewritten from `research-method-sources.md`:
superforecasting (base rate first, small frequent updates), Heuer's competing hypotheses and
diagnosticity, ICD 203 sourcing and uncertainty standards, macro-fund practice (cause and effect,
second- and third-order effects, catalysts, variant perception, pre-mortem). Answers explain what is
happening, why, what is priced, what to watch and what would change the view; numbers support the
story instead of replacing it.

## Decisions (trader, 2026-11-23)

1. Agents set edge weights directly; weak/medium/strong (0.15 / 0.35 / 0.6) are only defaults.
2. The panel shows the map's q next to the market price and the desk's forecast, with the top contributions.
3. Research budget: 3 waves and up to 10 agents per question by default, changeable in the chat.
4. Existing evidence is converted: strong 3×, medium 2×, weak 1.3×, context no effect.

## As built

- Maths: `trading/world/src/bayes.ts`, a port of sozu's layers 0, 2 and 4 (log-odds, soft likelihood
  ratios, age and time-to-resolution decay, damped propagation with max-pooling per item). Layer 3, which
  sozu left unbuilt, is stood in for by diminishing returns: within a direction the k-th strongest item
  counts 1/k, because reports from one research sweep are rarely independent. Layer 5 (route mixture)
  is not computed into q yet; routes carry their chance and if-forecast, which rank them by value of
  information in `explore_read`.
- The desk's forecast is information at its node: its difference from what the evidence there already
  says flows downstream, so evidence is not counted twice.
- `research.beliefs()` computes q for every map node and every market with evidence or a desk forecast;
  `saveBeliefs()` writes them to the `belief` table after every write so Python reads the same numbers.
- Tools: `evidence_add` takes a likelihood (1.2x-10x), how sure, driver targets and `resolutive`;
  `not_found` records searches that found nothing (moves nothing unless diagnostic); `map_link` takes a
  signed weight and a driver's base rate; `explore_open`/`explore_if` take a route's chance;
  `desk_forecast` takes lean and because and refuses a wrong-way number or a 10-point move with no new
  evidence; `map_read` shows q and its top contributions; numbers accept "12" but never Infinity or NaN.
- Every sub-agent gets a route (the one it names, or a new one under its parent's route). Researcher,
  skeptic and analyst can add evidence, links, notes and routes.
- Agents' lookups no longer set or fall back to the trader's focus, so "Looking at" means the trader.
- The analyst's Python gains `find`, `event`, `graph`, `routes` and `beliefs`.
- The panel shows "map X% · desk Y%" on market rows and the map with its top reasons in the detail.

## Forecast blend (trader's decision, 2026-11-23)

The desk forms its own view before looking at the market and records it; what is stored, shown and scored is
that view blended with the market price. The trader sees two parts market to one part own (Bridgewater's
AIA Forecaster, 2025); four to one (Halawi et al. 2024 §6.3–6.4; Schoenegger et al. 2024a) is stored beside it
in `desk_forecast.blend_alt`, to compare once markets resolve. When the market is within 5 points of 0 or 100 the desk defers to it entirely.
The own view is kept in `desk_forecast.own`, so both can be scored when markets resolve. The 10-point rule
compares the desk's own views. Because the blend is what reaches the map, a desk forecast moves the network
by a third of its gap from the market.

## News the market has not priced (trader's decision, 2026-11-23)

The blend gives way when the desk holds near-decisive news the market has not reacted to. `desk_forecast`
takes `unpriced: <evidence id>` and records the desk's own view unblended, even against a market near 0 or
100, only when every check passes:
- the evidence is near-decisive (likelihood 5x or more, or the resolving event itself) and bears on this
  market or a driver linked into it;
- a `priced_in` check on the market ran in the last 6 hours;
- the desk's view is at least 5 points from the price at the news, and the market has moved less than 30%
  of the way to it since.
The override lapses, back to the blend, once the market moves 30% of the way or after 24 hours
(`views.current`). Scoring uses what was recorded.

`priced_in` (`functions/src/pricedin.ts`, also `/pricedin`) ports the maths of the priced-in skill
(code/skills/plugins/priced-in): prices at −7d, −24h, −6h, −1h, −10m, the news and +1h; the share of the
move before the news (70%+ priced in, 30–70% partly, under 30% a surprise; no share under a 3-point move);
jumps of 5 points within an hour; and the move since. Pinning the news moment and finding leaks stays with
the researcher, following the skill's method, including X post times from their ids. Trades and unusual
wallets from the skill are not pulled yet.

## Only blend against a real price (2026-11-24)

The blend's evidence comes from liquid markets. When the book is wider than 10 points or one side is empty,
its mid is the midpoint of two quotes, not a belief, and blending with it contaminated a forecast (own view
20%, recorded 41% against a 26/75 book). On such books the desk's own view is recorded as it is, with no
4:1 value beside it, and the tool says why (`views.BLENDABLE_SPREAD`).
