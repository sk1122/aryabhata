# Trader behaviour, AI and how AI trading apps treat users

Research behind Aryabhata's interface (November 2026). Two parts: what the evidence says about
trader psychology and AI-assisted decisions, and how current AI trading and investing products treat
their users. Strength marks: **A** replicated, large-sample or causal; **B** one strong study or
consistent observational evidence; **C** thin, correlational, preprint or contested.

## What the evidence says

### Retail and prediction-market traders

| Finding | Source | Strength |
| --- | --- | --- |
| The most active traders earn least: top-turnover households 11.4% a year net vs 17.9% for the market; under 1% of day traders are reliably profitable | Barber & Odean 2000, *J. Finance*; Barber, Lee, Liu & Odean 2014 | A |
| Prediction markets repeat it: Kalshi takers lose about 32% on average, contracts under 10¢ lose over 60%; about 69% of Polymarket wallets lost money | Bürgi, Deng & Whelan 2025, CESifo WP; Akey et al., CEPR DP21615 | B |
| Longshots are overpriced because people misjudge small probabilities | Snowberg & Wolfers 2010, *JPE*; Kumar 2009, *J. Finance* | A |
| Winners are sold too early, losers held (disposition effect); pre-committed exits reduce it | Odean 1998; Fischbacher, Hoffmann & Schudy 2017, *RFS* | A |
| Attention drives herding into the day's most-bought names, which then underperform | Barber, Huang, Odean & Schwarz 2022, *J. Finance* (returns contested by Welch 2022) | A / contested |
| Points, leaderboards, push alerts and flashing prices raise trading and risk, most for young and low-literacy users | FCA 2024 experiment (N > 9,000); *Management Science* RCT; SEC 2021 request 34-92766 | A direction, B size |
| Forecasting improves with base-rate training, teaming and scored tracking | Mellers et al. 2014, *Psych. Science* | A |

### Debiasing that works

- **Consider the opposite** reduces biased assimilation and anchoring (Lord, Lepper & Preston 1984; Mussweiler et al. 2000). A.
- **Outside view first**: start from a reference class (Kahneman & Lovallo 1993). A.
- **Logged forecasts with outcome feedback** improve calibration (Lichtenstein & Fischhoff 1980). A in the lab, B in the field.
- **Pre-mortems** produce more reasons; their effect on decisions is unproven. C.
- **Cooling-off delays** for trading: little direct evidence. C. Friction tied to risk is better supported (cognitive forcing, below).

### AI in the loop

- **Let people adjust the AI's number** rather than accept or reject it; this keeps them using it after its mistakes (Dietvorst et al. 2015, 2018). A.
- **People overestimate LLM accuracy**; explanations that reflect the model's real confidence close the gap (Steyvers et al. 2025, *Nature Machine Intelligence*). B.
- **First-person hedges** ("I'm not sure, but…") reduce over-reliance; longer explanations raise acceptance whether or not the AI is right (Kim et al. 2024, FAccT; Bansal et al. 2021). B.
- **Ask for the user's answer first**: cognitive forcing beats explanations at reducing over-reliance, though users like it less (Buçinca, Malaya & Gajos 2021). B.
- **LLM assistants improved human forecasts by 24–28%**, even a deliberately biased one, when used as a reasoning partner (Schoenegger et al. 2025, *ACM TiiS*). B.
- **Outside its competence, AI makes people worse**: 19 points less accurate on a task beyond the model (Dell'Acqua et al. 2023, HBS). B.
- **LLM investment advice raised portfolio risk** on every dimension tested; debiasing prompts helped only partly (Winder et al. 2025, *PLOS ONE*). B.
- **Sycophancy**: models affirm users about 50% more than people do, and users trust and return to the flattering model more (Cheng et al. 2025; Sharma et al. 2024, ICLR). A/B. The largest product risk.
- **Deskilling**: unrestricted GPT-4 raised practice scores but cut later unaided scores by 17%; a guarded tutor avoided the harm (Bastani et al. 2025, *PNAS*). A/B. Self-reported and EEG studies point the same way but are weak (C).
- **Robo-advice** helped under-diversified investors and reduced disposition effects; others traded more with no gain (D'Acunto, Prabhala & Rossi 2019, *RFS*). B.

## How AI trading apps treat users (late 2026)

Four approaches dominate:

1. **Signal oracles** (Trade Ideas "Holly", Danelfin, Kavout, Autopilot, whale trackers): a score or a buy. The user's reasoning is bypassed.
2. **Intent-to-execution agents**: Catalyst (catalyst.app, $30M Sequoia seed, Oct 2026), Robinhood Agentic Trading, Public.com Agents, Bitget GetAgent, Polymarket bots. Plain English becomes an automated strategy. Consent is mostly given once, at setup. Per-trade confirmation is optional (Robinhood since Sept 2026) or undocumented (Catalyst).
3. **Cited research copilots** (Bloomberg ASKB, Fiscal.ai, Perplexity Finance, Robinhood Cortex): grounded answers with sources, but nothing tracks the user's thesis or holds them to it.
4. **No-code strategy builders** (Composer, TrendSpider Strategy Lab): the user owns the logic, but the goal is still automation.

Where they fail traders:
- Approval is a rubber stamp.
- No product found tracks whether the user's or the AI's probabilities come true.
- Citations attach to answers, never to an evolving thesis.
- Responsibility is pushed onto the user while the agent acts for them.
- Prediction markets get whale-following and bots, almost nothing for reasoning about rules, base rates and one's own number against the market's.

Patterns worth copying:
- separate sandboxed accounts (Robinhood);
- an activity feed showing what is being evaluated, not just fills (Public);
- "drafts, never submits" (Cortex), with confirmation mandatory per order;
- the logic shown before anything executes (Composer, Public's Kalshi plans);
- click-through citations to primary sources (Fiscal.ai, ASKB);
- the drivers behind a score, including those cutting the other way (Danelfin).

Patterns to avoid:
- bare verdicts;
- copying people instead of thinking;
- a single confirm checkbox;
- alerts that push a trade rather than a review.

Sources: Catalyst (catalyst.app; sequoiacap.com/article/partnering-with-catalyst-turning-ideas-into-trades;
cryptobriefing.com), Robinhood (robinhood.com support and newsroom; Fortune 2026-09-29), Public.com
(public.com; FX News Group), Bloomberg ASKB (professional.bloomberg.com/explore/askb-ai). Catalyst's
per-trade approval, some vendor prices and Perplexity Finance details could not be verified first-hand.

## What this means for Aryabhata

Ranked:

Decided after review (the trader's product decisions override the literature where they differ):

1. **The desk gives its own forecast; the trader's number is optional.** We do not force the trader
   to answer first (the cognitive-forcing evidence is real, but it is friction the trader rejected).
   The desk states its forecast from its research, marked in one small line as an AI forecast, and
   keeps it separate from the trader's own number when they give one. Both are scored at resolution.
2. **Dissent lives in the chat's routes.** The case against the trader's view is a branch of the
   per-chat exploration graph, opened and explored by a skeptic agent, not a fixed box in every answer.
   The desk is still evaluated for agreeing too readily with the trader.
3. **Start from a base rate**, especially for longshots (prices under about 15¢).
4. **Track records for both**: the trader's and the desk's, shown where they decide.
5. **Limits live in code, outside the model.** The desk can never loosen them (already true in step 6).
6. **No gamification.** No streaks, confetti, leaderboards, trending feeds or nudges to trade. Alerts are about evidence, never price.
7. **Exits and "wrong if" are set when the thesis is made**, and checked.
8. **Calibrated, first-person uncertainty** in the desk's voice.
9. **Friction only where risk is high**: larger size, longshots, a trade soon after a loss or a news spike.
10. **Costs beside P&L**: fees and spread crossed. Platform-wide loss statistics are not shown.
