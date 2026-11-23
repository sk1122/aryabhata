# Research method sources

A cited brief on how professional forecasters, intelligence analysts, macro investors and LLM research systems work, written so the rules can go straight into the desk, researcher, analyst and skeptic prompts.

Verification key: **[read]** means the primary text was opened and the claim checked against it. **[abstract]** means only the abstract or landing page was read. **[secondary]** means it came through a credible summary, not the original. **[unverified]** means the work is cited from memory or a search snippet and was not opened. Quotes are under 15 words.

Failures this brief is built to prevent (from transcripts): F1, treating a single null search as strong evidence against; F2, stating facts inferred from market prices before research returned; F3, contradictory analyst conclusions left unreconciled; F4, "numbers agents" without causal reasoning or a thesis; F5, new drivers that never became hypotheses; F6, sign-inverted forecasts.

---

## 1. Forecasting practice (Good Judgment Project, superforecasting)

**Rules**

1. Start from the outside view. Name a reference class, state its base rate, then adjust for case specifics. Base rates come first because they anchor. In Chang et al.'s Year-4 data, "Comparison classes" was the only CHAMPS KNOW principle significantly associated with *better* scores (F = 12.28, p < .001). The post-mortem and other-perspectives tags went with *worse* scores. The data are correlational and self-reported, and the authors warn against crediting comparison classes alone. *(Tetlock & Gardner 2015, commandment 3 [secondary]; Chang et al. 2016 §3.2, Tables 5–7 [read])*
   - The outside view *reduces* inside-view optimism; it does not cure it, and it misses exceptional events. When the reference class is ambiguous, "try both" and compare. Use comparable units, such as the ratio of actual to planned. *(Kahneman & Lovallo 1993, pp. 24–30)* [read]
   - Consensus is not validity. A shared flaw in reasoning also produces agreement. *(ibid. p. 26)* [read]
2. Fermi-ize: break the question into sub-questions you can estimate separately, keep the knowable and unknowable parts apart, state each assumption, and recombine. *(Tetlock & Gardner 2015, commandment 2)* [secondary]
3. Update often and in small steps. In GJP data, smaller average update size was the strongest behavioural predictor of accuracy, and frequent updating was the best predictor of final-forecast accuracy. *(Atanasov et al. 2020)*
   - Numbers to calibrate against: the average forecaster updated 0.20 per revision (on a 0–1 scale) and made about 2 forecasts per question. Superforecasters averaged **0.11 per revision** across **5.1 forecasts per question**. Being one SD smaller (0.10 rather than 0.20) moved the predicted Brier score from 0.39 to 0.33. *(Atanasov et al. 2020, §4.1–4.2)* [read]
   - Small updaters got their edge from more accurate *initial* forecasts, so a well-built first estimate matters more than later revisions. *(ibid. §4.3)* [read]
   - Restating a forecast without changing it was associated with worse accuracy. When new information arrives, re-derive the number rather than rubber-stamping it. *(ibid.)* [read]
4. Small steps are not timidity. Superforecasters update incrementally, yet "know how to jump" when a signal is diagnostic. The commandment is to balance under- and over-reaction. *(Tetlock & Gardner 2015, commandment 4)* [secondary]
   - Never go to certainty early. In GJP data, 100% forecasts made in the first 20% of a question's life came true only about 70% of the time. *(Mellers et al. 2014, pp. 6–7)* [read]
5. Look for clashing causal forces. Before concluding, list what would push you toward the opposite view, then synthesise both sides into one judgement. *(Tetlock & Gardner 2015, commandment 5)* [secondary]
6. Use granular probabilities: distinguish as many degrees of doubt "as the problem permits but no more." *(Tetlock & Gardner 2015, commandment 6)* [secondary]
7. Run postmortems on hits as well as misses, and watch for hindsight bias. Don't over-learn from one outcome. *(Tetlock & Gardner 2015, commandment 8)* [secondary]
8. Aggregate views. Training, teaming and tracking each improved accuracy; the gains in resolution were large and the gains in calibration marginal. The training took about 45 minutes and covered reference classes, averaging across models, polls and experts, and known biases. Forecasters who saw the crowd's distribution beat fully independent ones (t = 5.92), and teams beat both. *(Mellers et al. 2014, pp. 2–6)* [read]
   - Training works through practice, not lectures. "Informing people of biases is simply not enough." *(Chang et al. 2016 §1.2, §3.5)* [read]
9. Extremize an average only when it combines forecasters who hold *different* information. Averaging pulls toward 0.5, and each individual hedges for the information they lack. Baron et al. used `t(p) = p^a / (p^a + (1−p)^a)` with a ≈ 2.5, but also found a < 1 in some datasets where individuals were already too extreme. *(Baron et al. 2014)* [read]
10. "Dragonfly eye": hold several perspectives and causal models and fuse them, rather than committing to one lens. *(Tetlock & Gardner 2015, probably ch. 3; AI Impacts links it to commandment 5)* [secondary; the chapter is unconfirmed because the book text was not accessible]

**Sources**
- Atanasov, Witkowski, Ungar, Mellers, Tetlock, "Small steps to accuracy: Incremental belief updaters are better forecasters," *OBHDP* 160 (2020). https://faculty.wharton.upenn.edu/wp-content/uploads/2022/03/1-s2.0-S0749597819300949-main.pdf [read]
- Tetlock & Gardner, *Superforecasting* (2015), Appendix "Ten Commandments for Aspiring Superforecasters." Read: the appendix reproductions at https://www.lesswrong.com/posts/dvYeSKDRd68GcrWoe/ten-commandments-for-aspiring-superforecasters and https://research.tedneward.com/thinking/superforecasters.html (their headings agree), and the publisher's sample (contents and ch. 1). The book is copyrighted and no full text was accessible. [secondary]
- Chang, Chen, Mellers, Tetlock, "Developing expert political judgment," *Judgment and Decision Making* 11(5) (2016). Under an hour of training improved Brier scores by 6–12% across years (Table 4: Y1 10–11%, Y2 12%, Y3 6%, Y4 7%); the abstract says 6–11%. The CHAMPS list changed between years, so cite the year. https://journal.sjdm.org/16/16511/jdm16511.pdf [read]
- Mellers et al., "Psychological strategies for winning a geopolitical forecasting tournament," *Psychological Science* 25(5) (2014). https://escholarship.org/content/qt4rg4n9vr/qt4rg4n9vr.pdf [read]. "CHAMPS" does not appear in this paper; it is from Chang 2016.
- Baron, Mellers, Tetlock, Stone, Ungar, "Two reasons to make aggregated probability forecasts more extreme," *Decision Analysis* 11(2) (2014). https://faculty.wharton.upenn.edu/wp-content/uploads/2015/07/2015---two-reasons-to-make-aggregated-probability-forecasts_1.pdf [read]
- Kahneman & Lovallo, "Timid choices and bold forecasts," *Management Science* 39(1) (1993), pp. 17–31. The inside view produces bold forecasts and the outside view partly corrects them. The paper never uses the term "planning fallacy." https://pdf.stafforini.com/kahneman-1993-timid-choices-bold.pdf [read]
- Kokotajlo, "Evidence on good forecasting practices from the Good Judgment Project," AI Impacts. https://aiimpacts.org/evidence-on-good-forecasting-practices-from-the-good-judgment-project/ [read; secondary]

**Disagreement:** AI Impacts calls the extremizing gains "still controversial," citing one unnamed expert in a footnote, and Baron et al. themselves found the right exponent is sometimes below 1. Halawi et al. (§5) found standard recalibration did not help their LLM system. Treat extremizing as a calibrated, data-fit step, never a default.

---

## 2. Bayesian updating discipline

**Rules**

1. Express every piece of evidence as a likelihood ratio: LR = P(E | H) / P(E | not H). Multiply the prior odds by LR. If you can't say how much more likely E is under H than under not-H, E is not evidence yet. *(standard Bayes; Heuer ch. 8 "diagnosticity")*
2. **A null finding is evidence only in proportion to how sensitive the search was.** For "searched and found nothing," LR = P(not found | H) / P(not found | not H) = (1 − s) / (1 − f).
   - s is the probability that the search would have found the evidence if H were true (its sensitivity). f is the probability that it would turn up apparent evidence if H were false (its false-positive rate).
   - LR ≈ 1 − s only when f ≈ 0.
   - Sources: Hahn & Oaksford 2007, p. 709, eqs. 2–3. Their notation is n = sensitivity and l = specificity, so LR = (1 − n)/l. Harris, Corner & Hahn 2009 call this "epistemic closure." [read]
   - Closure: a source that can affirm, deny or stay silent is strong evidence only to the extent that it would not stay silent if H were true. Under full closure, silence counts as much as a denial. *(Hahn & Oaksford 2007, p. 711)* [read]
   - Null searches add up only if they are conditionally independent. Three searches of the same index count as one search. *(ibid., Fig. 2)* [read]
   - A positive finding usually outweighs a null one, because most searches have higher specificity than sensitivity. *(ibid., p. 709)* [read]
   - Worked example (F1), assuming f ≈ 0: prior 65%. One web search on a niche fact might have s ≈ 0.3, which gives a posterior of **≈56%**. Cutting to 50% implicitly claims s ≈ 0.46. Getting down to ≈16% needs s ≈ 0.9, i.e. a closed source such as an official docket, a timetable, or a complete filings index.
   - Before using a non-finding, state which sources were searched, whether they are closed (would certainly list it) or open (might simply miss it), and why the evidence would be visible if H were true. *(Heuer, ch. 8 step 2)*
   - Heuer: "If you are not seeing this evidence, why not?" It may not have happened, may not be observable, may be concealed, or nobody looked. *(Heuer 1999, ch. 8)* [read]
3. Unproven is not disproven. *(Heuer 1999, ch. 8, on the 1998 Indian nuclear test)* [read]
4. Never count correlated reports twice. Many reports that trace back to one wire story, one official or one dataset are "no more informative than a single report." Cluster evidence by its origin before updating. *(Heuer 1999, ch. 10)* [read]
5. Single-source caution: check that critical reporting is corroborated, and re-examine evidence you dismissed earlier when new facts arrive. *(CIA Tradecraft Primer 2009, Quality of Information Check)* [read]
6. Weight statistical base rates over vivid anecdotes. *(Heuer 1999, ch. 10)* [read]
7. More information raises confidence faster than accuracy. In the handicapper study, accuracy stayed flat as the information available went from 5 to 40 items, while confidence climbed. Stop collecting once new items stop being diagnostic. *(Heuer 1999, ch. 5)* [read]
8. A discredited piece of evidence should be removed from the reasoning chain explicitly, because impressions persist after the evidence is gone. *(Heuer 1999, ch. 10)* [read]

**Sources**
- Heuer, *Psychology of Intelligence Analysis*, CIA CSI (1999). https://www.cia.gov/resources/csi/static/Pyschology-of-Intelligence-Analysis.pdf [read]
- Harris, Corner, Hahn, "'Damned by faint praise': A Bayesian account," *Proc. CogSci* 31 (2009). Read for its treatment of epistemic closure and P(e|h) as test sensitivity. https://escholarship.org/uc/item/5j3388v0 [read]
- Hahn & Oaksford, "The rationality of informal argumentation: A Bayesian approach to reasoning fallacies," *Psychological Review* 114(3) (2007), pp. 704–732. The argument from ignorance is on pp. 707–712. https://pdf.stafforini.com/hahn-2007-rationality-informal-argumentation.pdf [read]
- Oaksford & Hahn, "A Bayesian approach to the argument from ignorance," *Canadian J. Exp. Psych.* 58 (2004). [unverified; closed access with no author copy found. Hahn & Oaksford 2007, p. 708, restates it.]

---

## 3. Intelligence analysis (Heuer, CIA Tradecraft Primer, ICD 203)

**Rules**

1. **Analysis of Competing Hypotheses (ACH)** *(Heuer 1999, ch. 8)* [read]:
   1. Brainstorm all plausible hypotheses, drawing on different perspectives.
   2. List evidence and arguments for and against each.
   3. Build a matrix of hypotheses by evidence and judge diagnosticity. Evidence consistent with every hypothesis has no diagnostic value.
   4. Drop the non-diagnostic items.
   5. Try to disprove hypotheses rather than prove them. "The most probable hypothesis is usually the one with the least evidence against it."
   6. Test how sensitive the conclusion is to a few critical items, and ask what happens if one of them is wrong.
   7. Report the relative likelihood of *all* hypotheses, not just the leader.
   8. Name milestones that would show events taking a different course.
2. Separate hypothesis generation from evaluation. Each hypothesis implies different questions, so research it separately. *(Heuer ch. 8)* [read]
3. **Key Assumptions Check**: write down the current analytic line, list every stated and unstated premise, and ask of each: why must it be true, could it have been true before but not now, and if it is wrong, how does the conclusion change? Keep only the "must be true" ones and monitor them. *(Tradecraft Primer 2009)* [read]
4. **Indicators/signposts**: for each hypothesis or scenario, list observable events that would be expected, and keep two lists, one for "is emerging" and one for "is not emerging." Review them regularly. *(Tradecraft Primer 2009)* [read]
5. **Devil's advocacy**: take the mainline judgement and its assumptions, attack the most vulnerable assumption, look for deception and gaps, and set out the case for the alternative. Label the output clearly as contrarian so readers don't mistake it for the house view. *(Tradecraft Primer 2009)* [read]
6. **What-if analysis**: assume the unlikely event has happened, work out the trigger and the chain of steps backwards, and derive indicators for each pathway. *(Tradecraft Primer 2009)* [read]
7. **ICD 203 tradecraft standards** *(ODNI 2015, amended 2022)* [read]:
   - (1) Describe source quality and credibility: access, currency, possible bias or deception, and which sources carry the key judgements.
   - (2) Express uncertainty in two separate dimensions: *likelihood* of the event and *confidence* in the basis for that judgement. Don't put both in one sentence. Use one fixed scale:

     | Term | Range |
     | --- | --- |
     | almost no chance | 1–5% |
     | very unlikely | 5–20% |
     | unlikely | 20–45% |
     | roughly even chance | 45–55% |
     | likely | 55–80% |
     | very likely | 80–95% |
     | almost certain | 95–99% |

   - (3) Distinguish underlying information from assumptions and judgements. State linchpin assumptions explicitly and say what happens if they are wrong.
   - (4) Analyse alternatives, with indicators that would shift their likelihood.
   - (5) Address implications for the customer.
   - (6) Lead with the main message. Be internally consistent and acknowledge contrary information.
   - (7) Explain any change from, or consistency with, prior judgements. Significant differences between analytic elements "should be fully considered and brought to the attention of customers."
   - (8) Don't avoid hard judgements, and make sure "the analytic message a customer receives should be the one the analyst intended to send."

**Sources**
- Heuer (1999), above. [read]
- CIA, *A Tradecraft Primer: Structured Analytic Techniques for Improving Intelligence Analysis* (March 2009). https://www.cia.gov/resources/csi/static/955180a45afe3f5013772c313b16face/Tradecraft-Primer-apr09.pdf [read]
- ODNI, *ICD 203: Analytic Standards* (signed 2 Jan 2015; technical amendment 21 Jan 2022). https://www.dni.gov/files/documents/ICD/ICD-203.pdf (now redirects to archive.dni.gov) [read]

---

## 4. Investment research process at macro funds

**Rules**

1. Reason in cause and effect. Describe the "machine": which actors transact, what drives them, and which mechanism moves the price. In Dalio's framing, outcomes come from cause-effect relationships that recur. *(Dalio, Principles 2011)* [read]
2. Trace the second- and third-order consequences. Dalio warns that first-order consequences often have the opposite desirability from second-order ones. *(Dalio 2011, Part 2)* [read]
3. Believability-weight disagreements. Believability means "the probability that a person's view will be right," judged by track record and the quality of reasoning. Ask "Why should I believe you?" and "Why should I believe myself?" Triangulate across believable views and "constantly worry about what you are missing." *(Dalio 2011, Part 3 principles 31, 195)* [read]
4. Make decisions as expected-value calculations over both probability and payoff, and make the probability of an unacceptable loss nil. *(Dalio 2011, principles 196–197)* [read]
5. Stress-test views by having sharp people try to break them. *(Dalio 2011, intro)* [read]
6. **Variant perception**: a trade thesis needs "a wellfounded view that was meaningfully different from market consensus." That requires knowing exactly what the market expects, and the profit comes when the variant view becomes consensus. *(Steinhardt, No Bull 2001, excerpt)* [secondary]
   - The four-part pitch (idea, consensus, variant view, catalyst) is a practitioner convention, not Steinhardt's. No traceable source attributes it to him, and the word "catalyst" does not appear in his excerpt.
7. **Premortem** ("prospective hindsight"). *(Klein, HBR 2007)* [read]
   - Announce that the forecast or trade has already failed.
   - Each participant writes down every plausible reason independently, before any discussion.
   - Then revise the plan.
   - Klein's "30%" gain in identifying reasons cites Mitchell, Russo & Pennington 1989. Their abstract reports something else: outcome *certainty* produced longer, more episodic explanations, while temporal perspective "showed little influence." Do not repeat the 30% figure. [abstract]
8. Red team and alternative futures: build two to four scenarios from the key uncertainties, each with indicators. *(Tradecraft Primer 2009, Alternative Futures and Red Team)* [read, section headings and method]
9. Believability is domain-specific. It requires "at least three relevant successes" and "great explanations" of the approach when probed. *(Commoncog's summary of Dalio)* [read; secondary for Dalio]

**Bridgewater research process**

What was read for this subsection, and what was not:
- **Read in full:** the "Template for Understanding" (2008, updated March 2012, 21 pp., Wayback copy of the bwater.com PDF). The *Big Debt Crises* introduction and Part 1 through the deflationary template (pp. 7–38), plus the summary (pp. 64–65) and the Part 3 introduction. The *Productivity and Structural Reform* method pages (pp. 24–31). Two Principles pages on principles.com. The *Principles* 2011 PDF, decision sections. The *All Weather Story* (Bridgewater, 6 pp.). Bridgewater's "Our Founder" page. The 2021 Outlook by Prince and Jensen. The Talks at Google (2018) and Tim Ferriss (2018) Dalio transcripts. The AIA Forecaster technical report: §§1, 3.2, 5.3, 7 and 8.
- **Skimmed:** *Big Debt Crises* pp. 39–64 (the inflationary template and war economies), by keyword only. "An In-Depth Look at Deleveragings" (2012) pp. 22–28.
- **Not read:** *Principles: Life and Work* (2017) as a book, because no authorised full text is online. principles.com shows single principles only, and has no index to browse. Life Principle 5's numbering and wording are therefore unverified. Not read either: the 30-minute video transcript, because the PDF it summarises was read. Greg Jensen and Bob Prince podcasts: Odd Lots is behind the Bloomberg paywall, the NBIM *In Good Company* page has no transcript, and Capital Allocators is paywalled. Nothing from them is used here. Daily Observations are client-only; the one description used comes from Bridgewater's founder page.

**Rules**

1. **Build the causal model from the transaction up.** A price equals total spending divided by total quantity sold. Spending is money plus credit. So forecast who the important buyers and sellers are and why they act, then add them up. Changes in spending, especially credit, usually matter more than changes in quantity. *(Template pp. 1–2)* [read]
2. **Classify first: "another one of those."** Bridgewater builds archetypes by averaging many cases of one type: 21 deflationary and 27 inflationary debt crises, from five years before the bottom to seven years after. It then explains each case by how it differs from the archetype. Before analysing a new situation, name its type and find the prior cases. *(Big Debt Crises intro p. 7, pp. 13, 39; Ferriss transcript)* [read]
   - Archetype charts drop the roughly one-third of cases "least related to the average." That makes them central tendencies, not base rates. *(Big Debt Crises p. 16 n. 3)* [read]
3. **Watch the sequence, not the clock.** Cycle templates give typical lags, but the order of linked events is what to track: slack goes before inflation, and inflation before tightening. How fast the cycle moves depends on how strong the drivers are. *(Template p. 19)* [read]
4. **Write the logic before looking at the data, then test it. Don't fit.** Bridgewater's growth gauge set its weights by logic and applied the same weights in every country and period. Dalio says they "observed rather than fit the data" (p. 30). Letting the computer fit the weights barely changed the correlation. The reason given is that data-first work blinds you and stops you testing your understanding. *(Productivity and Structural Reform pp. 29–30 and n. 381)* [read]
   - Bridgewater also says not to follow the data blindly: All Weather's inflation-linked bonds were added on judgement against what the data indicated. *(All Weather Story p. 4)* [read]
5. **Rules must be timeless and universal.** Test each decision rule from about 1900 to now and in every country available, and check that the relationship has the same sign and drivers in each subperiod and market. Comfort comes most from understanding the intrinsic drivers, not from the statistics. The founder page asks for simulations of all major markets over at least 100 years. Its reason: you can only know whether the future will differ if you know why the past differed. *(Talks at Google 2018, ~1:19:00; Ferriss transcript; bridgewater.com/our-founder)* [read]
6. **Re-live history without hindsight.** Study cases chronologically, day by day. Place bets as if you knew only what was known at that date. *(Big Debt Crises intro p. 7)* [read]
7. **Turn the criteria into algorithms that decide alongside people.** While making a decision, write down the criteria, generalise them into a principle, and code it. Everyone can then see and critique the criteria. Bridgewater says all its investment decision making runs this way. Its "depression gauge" was built eight years before 2008, and it called the crisis because the logic had been written down in advance. "Systematic" need not mean computerised: checklists, and "double-do" (two people do the task independently and compare), also count. *(principles.com, "Create great decision-making machines…"; Talks at Google ~0:16–0:17; Big Debt Crises p. 7; Principles 2011 #184b–c)* [read]
8. **Use several measured indicators, never one metric.** The bubble gauge has seven measurable signs:
   - high prices against traditional measures;
   - prices discounting rapid further gains;
   - broad bullish sentiment;
   - high leverage;
   - extended forward purchases;
   - new buyers;
   - stimulative policy.

   Economy-wide debt ratios are inadequate; look at the debt-service capacity of the key entities. Part 3's case write-ups are computer-generated from these gauges. *(Big Debt Crises pp. 20–21, p. 267 of the PDF)* [read]
9. **State every view against what is priced in.** Markets move when conditions shift against what is priced in, and the size of the surprise sets the size of the move. *(All Weather Story p. 1)* [read]
   - Consensus gets priced in, and crowds overweight recent experience, so prices extrapolate. *(Big Debt Crises p. 18)* [read]
   - Prince and Jensen: the biggest opportunities come when unsustainable money and credit flows have set prices that discount an unlikely scenario. Ask what flows formed the price and whether they can last. *(Our 2021 Global Outlook, "Imbalances and Mispricings")* [read]
10. **Weight disagreement by believability, and show both tallies.** Believable means a repeated record of success *and* the ability to explain the cause and effect. Bridgewater shows the equal-weighted and the believability-weighted votes side by side.
    - If the two agree, the matter is settled.
    - If they differ, debate again; if that fails, the believability-weighted vote wins.
    - A responsible party may override it only "at their peril," and must try to resolve the dispute first.

    Seek out the most believable people who *disagree*, and learn their reasoning, not their conclusions. *(principles.com, "Believability Weight Your Decision Making" and "Use believability weighting as a tool…"; Principles 2011 #192a, #194)* [read]
11. **After being wrong, ask "How do I know I'm right?"** After his public 1982 depression call failed, Dalio turned from "I'm right" to triangulating with independent thinkers. Raising the probability of being right from 51% to 85% by checking is worth more than crossing 50%. Give every possibility a probability. *(Talks at Google ~0:44–0:46; Principles 2011 #197c, #203)* [read]
12. **Diversify across intrinsically different bets.** Fifteen good, uncorrelated bets cut risk by about 80%. Judge uncorrelation first by whether the drivers are intrinsically different, and second by past co-movement, allowing for sample size and environment. When you can't call the coin, don't make an inadvertent bet. *(Ferriss transcript; Principles 2011 #197d, p. 7 n. 7)* [read]
13. **Bridgewater's LLM forecaster (AIA Labs, 2025).** A Bridgewater-authored system; its claims are not independently evaluated. *(AIA Forecaster report §§3.2, 5.3, 7, 8)* [read]
    - Search is agentic and adaptive, and evidence quality drives accuracy.
    - A single run is unstable. Average five to ten independent runs.
    - A model asked to read and merge the forecasts did *worse* than the mean, because it overweighted outliers.
    - An agentic supervisor that lists the disagreements, searches to settle them (often a base rate or a disputed fact), and replaces the mean only on a high-confidence update did beat the mean.
    - Platt scaling with a fixed coefficient (√3) corrected the LLM's hedging toward 0.5. It only helps forecasts already on the right side of 0.5.
    - On liquid prediction markets the system trailed the market, but a blend of about two parts market to one part model beat the market alone.

**Bridgewater sources**
- Dalio, "A Template for Understanding: How the Economic Machine Works and How it is Reflected Now" (Oct 2008, updated Mar 2012). Wayback copy of http://www.bwater.com/Uploads/FileManager/research/how-the-economic-machine-works/a-template-for-understanding--ray-dalio-bridgewater.pdf (snapshot 20120515085402) [read, full]
- Dalio, "An In-Depth Look at Deleveragings" (Feb 2012), in *How the Economic Machine Works: Leveragings and Deleveragings* (2012 compilation). Wayback snapshot 20121021012953 of bwater.com [skimmed pp. 22–28]
- Dalio, "Productivity and Structural Reform" (© 2017), served at https://www.economicprinciples.org/downloads/ray_dalio__how_the_economic_machine_works__leveragings_and_deleveragings.pdf. The file name is misleading; the content is this paper. [read pp. 24–31, method only]
- Dalio, *Principles for Navigating Big Debt Crises* (2018). https://www.bridgewater.com/big-debt-crises/Principles-For-Navigating-Big-Debt-Crises-By-Ray-Dalio.pdf [read pp. 7–38, 64–65, Part 3 intro; pp. 39–64 skimmed]
- Bridgewater, "The All Weather Story" (c. 2012). Wayback snapshot 20130123224753 of bwater.com [read, full]
- Bridgewater, "Our Founder." https://www.bridgewater.com/our-founder [read]
- Prince & Jensen, "Our 2021 Global Outlook." https://www.bridgewater.com/research-and-insights/our-2021-global-outlook [read the "Imbalances and Mispricings" section]
- principles.com: "Believability Weight Your Decision Making" (https://www.principles.com/principles/633d5d13-8610-425f-ad62-cd62347d9165/), "Use believability weighting as a tool…" (…/88eaccff-925f-4571-aafe-b6668c007464), and "Create great decision-making machines…" (…/be876591-d132-4896-9c44-ea519bad9f1f). These are 2017 text. [read]
- Talks at Google, Ray Dalio (23 Oct 2018), transcript. https://services.google.com/fh/files/misc/talks_at_google_-_ep_11_-_2018_10_23_-_ray_dallo.pdf [read]
- The Tim Ferriss Show, Ray Dalio transcript (2018). https://tim.blog/2018/02/01/the-tim-ferriss-show-transcripts-ray-dalio/ [read the history, believability and uncorrelated-bets passages]
- Alur, Stadie, Kang et al., "AIA Forecaster: Technical Report," Bridgewater AIA Labs (2025). https://arxiv.org/abs/2511.07678 [read §§1, 3.2, 5.3, 7, 8]
- *Principles: Life and Work* (2017), the whole book; Jensen and Prince podcasts; Daily Observations. [not read; see above]

**Where Bridgewater pulls against the rest of this brief**
- *Merging forecasts with a model.* Desk rule 12 says never to merge by asking a model. AIA agrees that a model reading and merging is worse than the mean. But an agentic supervisor that settles named disagreements by search, and overrides the mean only on high confidence, beat the mean. The rule is refined, not reversed (Desk rule 17).
- *Extremizing.* Halawi found recalibration didn't help. AIA found fixed √3 Platt scaling helped an *ensemble* of its runs. Neither result licenses extremizing a single run.
- *Market blend weight.* Halawi used about 4:1 market:own; AIA's learned weight on liquid markets was about 2:1. Both are fitted to their own benchmarks, so any fixed weight we pick is a convention.
- *Fitting vs logic.* Bridgewater's "logic-weighted, not fitted" approach is a way to keep the number of trials small. It fits with the trial-counting rules in §6 and does not replace them.

**Sources**
- Dalio, *Principles* (2011 PDF edition). https://archive.org/download/BridgewaterRayDalioPrinciples/Bridgewater%20-%20Ray%20Dalio%20-%20Principles.pdf [read]
- Bridgewater and Dalio texts on research method: see "Bridgewater sources" above.
- Steinhardt, *No Bull: My Life In and Out of Markets* (2001). Excerpt: https://acquirersmultiple.com/2021/12/michael-steinhardt-develop-a-variant-perception [secondary; excerpt only, the book was not accessible]
- Klein, "Performing a Project Premortem," *HBR* (Sept 2007). https://hbr.org/2007/09/performing-a-project-premortem [read, via a full-page capture; hbr.org is paywalled]
- Mitchell, Russo, Pennington, "Back to the future: Temporal perspective in the explanation of events," *J. Behav. Decis. Making* 2(1) (1989). The commonly quoted "30%" figure is not supported by the abstract. [abstract; Wiley paywall, no author copy found]
- Commoncog, "Believability" (Dalio's ≥3 relevant successes heuristic). https://commoncog.com/believability/ [read; secondary for Dalio]

**Disagreement:** Dalio weights views by believability. Devil's advocacy and red teaming (Primer) deliberately give a voice to the less-believed view. The two fit together if the skeptic's job is to surface evidence and assumptions, while the desk weights the *arguments* by their evidence, not by the role of whoever made them.

---

## 5. LLM forecasting and research agents

**Rules**

1. Search before answering. In Halawi et al.'s ablation (Table 5), GPT-4 with the tuned scratchpad but without retrieval scored Brier 0.206. Adding retrieval brought it to 0.186, and adding fine-tuning to 0.179. The human crowd scored 0.149. Retrieval gave the larger step. That is an inference from the ablation, which has no fine-tuned-without-retrieval row; the paper does not say it outright. Prompt search gave "a minor improvement." *(Halawi et al. 2024 §6–7)* [read]
2. Generate queries two ways: directly from the question, and by decomposing it into sub-questions with one query each. Rate relevance on the title plus the first 250 words and drop low scorers. Summarise each article in about 100 words *with respect to the question*, and keep about the top 15. Use only dated sources inside the question window. *(Halawi et al. 2024 §4.1, App. D.1)* [read]
3. A scratchpad structure that worked:
   - Rephrase and expand the question.
   - Give reasons it may *not* happen, then reasons it may, rating the strength of each.
   - Weigh the reasons and give an initial forecast.
   - Check for over- or under-confidence and against the base rate, then adjust.

   *(Halawi et al. 2024, Fig. 15)* [read]. Out of sample, this scratchpad gave no significant gain (−0.004, n.s.). *(Schoenegger et al. 2025)* [read]
4. Aggregate several forecasts with a simple statistic, not with an LLM.
   - Halawi's trimmed mean beat the median, geometric mean and mean, but only in the fourth decimal (0.1649 against 0.1651–0.1656).
   - An LLM reading all the forecasts and merging them did *worse* than no ensembling. *(Halawi et al. 2024, App. E.1)* [read]
   - Across models, the median is a strong default. *(Schoenegger et al. 2024a)* [read]
5. LLMs hedge toward 50% and under-update on new information, treating it as "mere retrieval context." *(Halawi et al. 2024 §6.2; Yuan, Ding, Vlachos 2025)* [read]
   - Halawi only *hypothesises* that safety training causes the hedging.
   - Yuan et al. tested only small (1.5–8B) models. Even their direction of update was often wrong (about 0.22–0.35 accuracy across three classes), accumulated news made it worse, and adding the human forecast in context did not help.
   - Counter both failures by stating the LR of each new item and the update it implies. But see rule 9: a free-form "update your posterior per item" prompt made forecasts more extreme and worse.
6. LLMs show an acquiescence bias. The mean forecast was 57.35% although only 45% of questions resolved yes. *(Schoenegger et al. 2024a §3.1)* [read]
   - Pratt et al. found the opposite lean with a bare prompt: a mean of 0.25 against the humans' 0.33. Asking for a rationale first raised probabilities, and P(A) + P(not A) summed to well under 1. So the lean depends on how the question is put. *(Pratt et al. 2024, Table 3, Fig. 1)* [read]
   - Check base rates in *both* directions, and elicit both the event and its negation as a coherence check.
7. Form your own estimate blind to the market, then combine mechanically. *(Schoenegger et al. 2024a §3.2)* [read]
   - Showing models the human median improved them by 17–28%.
   - Simply averaging the human and model forecasts did better still: Brier 0.13 for GPT-4, against 0.14 after the model updated on the median. The authors write, "the updating itself is directionally correct but fails to improve." This analysis was exploratory.
   - In Halawi, a 4:1 crowd:model weighted average beat both (0.146 against the crowd's 0.149). *(§6.4)* [read]
   - Counterpoint: in ForecastBench, models given the market price beat models without it (0.122 against 0.136), but blind-then-blend was not tested. *(Karger et al. 2025)* [read]
   - Humans who saw the crowd distribution beat independent humans. *(Mellers 2014)* [read]
   - So keep the blind estimate as anchoring control, and make the blend a fixed formula rather than a model revision.
8. Where the model has edge. *(Halawi et al. 2024 §6.2–6.3, Table 3)* [read]
   - On validation, the system did relatively best when the crowd was uncertain (0.3–0.7), early in a question's life, and with at least 5 relevant articles.
   - On the test set, the system alone beat the crowd only when the crowd was uncertain (0.238 against 0.240), or when all three conditions held (22% of forecasts).
   - Only the system-crowd blend beat the crowd in every slice.
   - Defer to the crowd when it is within about 0.05 of 0 or 1.
9. Prompt wording alone is weak. Across 38 prompts and six models (including o1), no prompt beat the control in the preregistered mixed model. *(Schoenegger, Jones, Tetlock, Mellers 2025, Tables 3–5)* [read]
   - In secondary tests, three prompts helped slightly (about −0.015 to −0.019 Brier): a frequency framing ("Out of 100 similar cases…"), Base Rate First, and Step-Back.
   - "Bayesian reasoning" hurt (+0.030). It asked for a prior and then a posterior per item, and it produced the most extreme forecasts.
   - Propose-Evaluate-Select hurt (+0.033), and so did a superforecaster-written conditional odds-ratio prompt.
   - Put the method into structure (retrieval, fields, ensembles, mechanical checks) rather than exhortation. Of the artefacts tested, a reference-class frequency is the one with any support.
10. Get coverage from multiple perspectives: discover several perspectives, have each one question a source-grounded expert, then build an outline. Ask each new question only after reading the previous answer; generating all the questions at once was "much worse."
   - Results: the share of articles that editors rated ≥4 rose 25 points for organisation (p = .005) and 10 points for coverage (n.s.), against an outline-driven RAG baseline.
   - Known risks: source bias carries through, unrelated facts get over-associated, and about 15% of sentences were unsupported by their citations. *(Shao et al. 2024, STORM, Table 6, §6)* [read]
11. Known research-agent failure modes: satisficing (stopping at the first plausible answer), gullibility toward unreliable sources, weak search queries, and hallucinated assertions. On one find-a-number task, 70–80% of failures were wrong assertions rather than refusals (FutureSearch guide only; this figure is not in the Deep Research Bench paper). *(FutureSearch 2025)* [read; practitioner write-up]
   - Deep Research Bench confirms satisficing, gullibility and weak, over-literal queries. Forgetting earlier information was the strongest predictor of low scores.
   - Cross-checking and sanity checks "do not occur spontaneously"; only o3 tended to validate before finishing.
   - Require explicit verification passes and source grading. *(Bosse et al. 2025 §3.4, §3.6, Table 4)* [read]
12. LLM assistants improved human forecasters by 24–28% in accuracy against a control assistant that gave no forecasts. *(Schoenegger et al. 2024b §3–4)* [read]
   - The study had only six continuous questions.
   - The noisy assistant matched the good one only because of one outlier question. Without it, the good assistant was clearly better (41% against 29%).
   - The authors are unsure of the mechanism, and suggest that numerical back-and-forth induces deliberation.

**Sources**
- Halawi, Zhang, Chen, Steinhardt, "Approaching Human-Level Forecasting with Language Models" (2024). https://arxiv.org/pdf/2402.18563v1 [read]
- Schoenegger, Tuminauskaite, Park, Tetlock, "Wisdom of the Silicon Crowd" (2024a). https://arxiv.org/pdf/2402.19379v6 [read]
- Schoenegger, Park, Karger, Trott, Tetlock, "AI-Augmented Predictions" (2024b). https://arxiv.org/pdf/2402.07862v2 [read]
- Schoenegger, Jones, Tetlock, Mellers, "Prompt Engineering Large Language Models' Forecasting Capabilities" (2025). https://arxiv.org/pdf/2506.01578v1 [read]
- Karger et al., "ForecastBench" (2024/25). Superforecasters scored Brier 0.096 against 0.122 for the best LLM, Claude 3.5 Sonnet, which was given the market forecast (p < .001; 0.136 for the best model without it). Recent news "did not improve performance." Results are as of v5, Feb 2025; the live leaderboard was not checked. https://arxiv.org/pdf/2409.19839v5 [read]
- Yuan, Ding, Vlachos, "Do Language Models Update their Forecasts with New Information?" (2025). https://arxiv.org/pdf/2509.23936v3 [read; small models only]
- Pratt, Blumberg, Carolino, Morris, "Can Language Models Use Forecasting Strategies?" (2024). https://arxiv.org/pdf/2406.04446v1 [read; PaLM 2, 78 events. Every strategy prompt, including base rates, scored worse than the bare prompt.]
- Shao et al., "Assisting in Writing Wikipedia-like Articles From Scratch with LLMs" (STORM, NAACL 2024). https://arxiv.org/pdf/2402.14207v2 [read]
- Bosse et al. (FutureSearch), "Deep Research Bench" (2025). https://arxiv.org/pdf/2506.06287v1 [read]; and "A Guide for LLM-Assisted Web Research" (2025). https://www.lesswrong.com/posts/uAEhvX6scvcZANWwg/a-guide-for-llm-assisted-web-research [read]

**Disagreement:** Halawi's scratchpad includes a base-rate and calibration step. Schoenegger 2025 finds most prompt variants negligible (Halawi's scratchpad included), and the Bayesian-reasoning and odds-ratio prompts harmful. Pratt finds strategy prompts worse than a bare prompt.

The reconciliation:
- Retrieval, ensembling and mechanical aggregation carry the gain. Verbal instructions to "be Bayesian" do not.
- A free-form per-item posterior update is itself harmful, because it pushes forecasts to extremes.
- Ask for concrete artefacts (a reference class with a frequency, an LR per item), and have code, not the model, combine LRs and cap moves.

This last point is our inference. No paper tested LR-field structure with mechanical combination.

---

## 6. Quant practice for prediction-market and derivatives relative value

**Rules**

1. Strike ladders ("X above K by T"): the probability must be non-increasing in K. Bucket probabilities are differences of adjacent strikes, and buckets must be ≥ 0 and sum to 1. Monotonicity follows from no-arbitrage alone, since "above K2" implies "above K1." It is the digital-option analogue of Breeden–Litzenberger, where state prices are the second derivative of call prices with respect to strike. *(Breeden & Litzenberger 1978)* [unverified against the original; standard theory]
2. Date ladders ("X happens by T"): the cumulative probability F(T) must be non-decreasing in T. The implied average hazard between T1 and T2 is h = −ln[(1−F(T2)) / (1−F(T1))] / (T2−T1). Check whether the hazard implied by the curve is plausible given the known catalysts, such as a meeting date or a deadline. The formula follows from Hull's Q(t) = 1 − e^(−λ̄t); it is derived, not printed by Hull. Hazards implied by prices are risk-neutral, and Hull stresses that real-world hazard rates are far lower. *(Hull, OFOD, credit-risk chapter)* [secondary; checked through a Hull-based course note]
3. Mutually exclusive, exhaustive outcomes (Polymarket neg-risk events): one No equals one Yes in every other outcome, so Yes prices should sum to about 1 after spread and fees. The conversion holds only inside a neg-risk event. In augmented neg-risk events, the docs say to avoid trading "Other" directly, because its definition changes as placeholders are clarified. *(Polymarket docs)* [read; the "sum to 1" step is inference]
4. Logical combinations (Fréchet bounds): max(0, P(A)+P(B)−1) ≤ P(A∧B) ≤ min(P(A), P(B)) and max(P(A), P(B)) ≤ P(A∨B) ≤ min(1, P(A)+P(B)). If A implies B, then P(A) ≤ P(B). This is the tighter and more useful check whenever an implication exists. *(Fréchet 1935; Nelsen, An Introduction to Copulas, Thm 2.2.3)* [read; maths checked]
5. Call something an arbitrage only if the violation exceeds bid-ask, fees and resolution-wording risk. Use executable bid and ask, not mids. About $39.6M was extracted on Polymarket between Apr 2024 and Apr 2025. *(Saguillo et al. 2025 §7)* [read]
   - $29.0M came from neg-risk rebalancing inside one market, and $10.6M from single-condition YES+NO mispricing.
   - Cross-market combinatorial arbitrage was negligible: about $95K, all from 2024-election pairs.
   - The legs were non-atomic, fees were assumed to be zero, and the profits are inferred from fills.
   - Two contracts are linked only if their resolution source, wording, cutoff and oracle all match.
6. Prices approximate *mean* trader beliefs, "useful (albeit sometimes biased)." *(Wolfers & Zitzewitz 2006)* [read]
   - The deviation is small between $0.20 and $0.80. It grows near 0 or 1 and when beliefs are dispersed, and if wealth correlates with belief the price is wealth-weighted. *(pp. 4–8)*
   - Long-dated markets are biased toward 0.5 on *both* sides: favourites are underpriced and longshots overpriced. *(Page & Clemen 2013)* [read]
     - Intrade prices of 0.20 resolved 15.3% of the time, and prices of 0.80 resolved 87.4%. The bias is stronger in political markets and beyond 100 days. *(p. 504, §4.2.4)*
     - Near expiry, calibration is reasonable.
     - The mechanism is time-discounting of locked capital, and a 15–25% discount rate erases the edge. *(§5)*
7. Market prices are beliefs, not facts. Never back out a real-world fact (a price level, a weekly change, an event having happened) from prediction-market prices. *(follows from 6; also ICD 203 standard 3)*
8. Guard against overfitting. Report how many specifications or strategies were tried, and use combinatorially symmetric cross-validation, because plain hold-out "is unreliable" for backtests and ignores the number of trials. PBO grades the selection process. Never use it as the objective for choosing a strategy, and remember it cannot catch wrong costs or look-ahead bias. *(Bailey, Borwein, López de Prado, Zhu, 2015 preprint, §5.2)* [read]
   - When many signals were searched, require t > 3 rather than t > 2. The hurdle scales with the number of tests (about 3.9 under FWER), so it is not a universal 3. *(Harvey, Liu, Zhu 2016 §3.7, §4.2)* [read]
9. Always state the sample size n, the window, and an interval (e.g. a Wilson interval for a frequency) with every base rate or backtest. Small samples drawn from heterogeneous groups breed false confidence. *(Heuer 1999, ch. 10)* [read]

**Sources**
- Breeden & Litzenberger, "Prices of state-contingent claims implicit in option prices," *J. Business* 51(4) (1978). https://www.gsb.stanford.edu/faculty-research/working-papers/prices-state-contingent-claims-implicit-option-prices [unverified; paywalled, with no free full text found]
- Hull, *Options, Futures and Other Derivatives*, credit-risk chapter. [secondary; Hull's own text was not accessible]
- Fréchet, "Généralisations du théorème des probabilités totales," *Fundamenta Mathematicae* 25 (1935). [unverified original; the bounds were checked mathematically]
- Polymarket docs, "Negative risk." https://docs.polymarket.com/concepts/negative-risk [read]
- Saguillo, Ghafouri, Kiffer, Suarez-Tangil, "Unravelling the Probabilistic Forest: Arbitrage in Prediction Markets" (2025). https://arxiv.org/pdf/2508.03474v1 [read]
- Wolfers & Zitzewitz, "Interpreting Prediction Market Prices as Probabilities," NBER w12200 (2006). https://www.nber.org/system/files/working_papers/w12200/w12200.pdf [read]
- Page & Clemen, "Do prediction markets produce well-calibrated probability forecasts?" *Economic Journal* 123 (2013). https://people.duke.edu/~clemen/bio/Published%20Papers/45.PredictionMarkets-Page&Clemen-EJ-2013.pdf [read]
- Bailey, Borwein, López de Prado, Zhu, "The Probability of Backtest Overfitting," *J. Computational Finance* 20(4) (2017). Read as the Feb 2015 revised preprint: https://www.davidhbailey.com/dhbpapers/backtest-prob.pdf [read]
- Harvey, Liu, Zhu, "…and the Cross-Section of Expected Returns," *RFS* 29(1) (2016). https://people.duke.edu/~charvey/Research/Published_Papers/P118_and_the_cross.PDF [read]

---

## Where sources pull against each other

- **Small updates vs fast reaction.** The sources pull different ways:
  - Atanasov favours small, frequent updates.
  - Tetlock says to "jump" on diagnostic signals.
  - LLMs *under*-update on news (Yuan 2025), yet a free-form per-item Bayesian prompt over-extremised (Schoenegger 2025).
  - Resolution: let the size of the update follow a stated LR, combined by code, not habit. Any fixed cap is our convention, not a finding from the sources.
- **Extremizing.** It helps aggregates of independent judges (Baron), is contested (AI Impacts), and recalibration did not help an LLM system (Halawi). Several samples from one model on the same retrieval are not independent judges. *(our inference from Baron's mechanism)*
- **More information.** Heuer's handicappers gained confidence but no accuracy from more items, yet Halawi's system did better with ≥5 *relevant* articles. Relevance and diagnosticity matter, not volume.
- **Anchoring on the market.** Showing models the crowd helps, but blind estimation followed by a mechanical weighted average helps more (Schoenegger 2024a; Halawi). Humans who saw the crowd did better than independent humans (Mellers 2014). Blindness is a guard against anchoring, not a source of accuracy in itself; the comparison step is mandatory.
- **Correlated evidence.** No source gives a formal discount for correlated reports. Heuer treats them as one report, and Hahn & Oaksford show that repeated tests accumulate only under conditional independence. Kahneman & Lovallo note that shared flawed reasoning also yields consensus.
- **Believability vs contrarian roles.** Dalio weights by track record, while the Primer's devil's advocate argues the minority case by design. Weight the arguments, not the role.

---

## Rules for each agent

Each rule ends with its source tag. The F-codes mark the transcript failure it targets.

### Desk

1. **Facts are only what a researcher returned with a source.** Until then, say "pending" or give a clearly labelled market-implied probability, and never a market-derived fact (no "gold roughly unchanged"). Label every statement as *information*, *assumption* or *judgement*. (ICD 203 §3; §6 rule 7) **F2**
2. **Outside view first.** Every forecast opens with a reference class, its base rate and n, then the inside-view adjustments. (Tetlock commandment 3; Chang 2016; Kahneman & Lovallo 1993)
3. **Each update shows its LR.** Write "Evidence E: P(E|Yes) ≈ a, P(E|No) ≈ b, LR = a/b, so prior p → posterior q." Small LRs mean small moves. A move of more than 10 points needs one named diagnostic item. The 10-point threshold is our convention, not a source finding. A strongly diagnostic item should move the forecast further ("know how to jump"). Don't go to 0% or 100% early in a question's life. (Atanasov 2020; Tetlock commandment 4; Mellers 2014) **F1**
4. **Null findings are weighed by search sensitivity.** Ask the researcher for s, the chance the search would have found it if true, and f, the chance of a false hit if false. Use LR = (1−s)/(1−f), which is ≈ 1−s when false hits are rare. Repeated searches of the same index count once. One open-web search almost never justifies more than a few points. (Hahn & Oaksford 2007, pp. 709–711; Heuer ch. 8) **F1**
5. **Never leave contradictions open.** When two analysts or researchers disagree, put both to the trader, name the crux (the differing assumption, data or method), commission the test that settles it, and weight the conclusions by the evidence behind them. (ICD 203 §7; Dalio principles 31, 195) **F3**
6. **Lead with a thesis.** Open with one main message: what is happening, why (the causal mechanism), the second- and third-order effects, the variant view against consensus, the catalyst and date, and what to watch. Numbers support the thesis; they never replace it. (ICD 203 §6; Dalio 2011; Steinhardt; the catalyst field is practitioner convention) **F4**
7. **Keep the hypothesis set live.** Every new driver a researcher reports becomes a new route or hypothesis in the tree, with its own indicators, or is explicitly rejected with a reason. (Heuer ACH steps 1–2, 8; Primer Indicators) **F5**
8. **Show the resolution check before recording a forecast.** Restate the exact event the number refers to ("P(YES: …) = x%"), confirm that the reasoning's direction matches the number, and map the number to the ICD verbal term. If the words say "resolves No" and the number is above 50%, stop. (ICD 203 §2, §8; Halawi rephrase step) **F6**
9. **Explain changes.** Every revised forecast states what changed and why, against the prior judgement. Don't re-confirm a forecast without re-deriving it. (ICD 203 §7; Atanasov confirmation finding)
10. **Combine with the market only at the end, and mechanically.** Form your own estimate blind to the market price. Then report the gap and a fixed-weight blend, about 4:1 market:own as in Halawi. Don't revise your number after seeing the market. Defer to a market within about 5 points of 0 or 100. (Schoenegger 2024a §3.2; Halawi §6.3–6.4)
12. **Aggregate with statistics, not prose.** Combine several forecasts by median or trimmed mean, never by asking a model to merge them. (Halawi App. E.1; Schoenegger 2024a)
11. **Report all hypotheses.** Give the likelihood of each, not just the favourite, plus the linchpin assumptions and what happens if they fail. (Heuer ACH step 7; ICD 203 §3–4)
13. **Name the archetype.** Say "this is another one of those: <type>." List the prior cases across countries and decades, describe how the type usually unfolds as a *sequence*, and say where this case departs from it and why. (Bridgewater: Big Debt Crises p. 7; Template p. 19) **F4/F5**
14. **State the view against what is priced in.** Say which scenario the price discounts, which flows set that price, whether those flows can last, and what outcome would surprise the market and by how much. A view that doesn't say what the market expects is incomplete. (All Weather Story p. 1; Prince & Jensen 2021; Big Debt Crises p. 18) **F4**
15. **Count bets by driver.** Positions resting on the same causal driver are one bet, however many markets they span. Aim for many bets with intrinsically different drivers. No single resolution may produce an unacceptable loss. When you can't call it, pass rather than make an inadvertent bet. (Ferriss transcript; Principles 2011 #197, #197d, p. 7 n. 7)
16. **Show two tallies when roles disagree.** Report the plain average of the agents' estimates and the average weighted by each one's resolved track record on this question type. If the two differ, investigate before choosing. An override of the weighted view must be stated and justified. (principles.com, believability-weighting pages) **F3**
17. **Settle disagreements with targeted search (refines rule 12).** List each concrete disagreement between estimates (base rate, a disputed fact, a resolution reading). Commission the query that settles it. Move away from the statistical aggregate only when the result is decisive, and log the reason. (AIA Forecaster §7.2) **F3**

### Researcher

1. **Decompose before searching.** Split the question into sub-questions and write one query per sub-question as well as a direct query. (Halawi §4; Tetlock commandment 2)
2. **Return structured findings, not prose.** Each finding carries: the claim, source, date, source type (primary or secondary), the origin cluster it shares with other findings, how directly it bears on the question, and a suggested LR direction and strength. (ICD 203 §1; Heuer ch. 10) **F4/F5**
3. **Report what you didn't find honestly.** List the sources searched, say whether each is closed (would certainly list it) or open, and estimate s, the probability you would have found it if true. Never write "no reporting that X" without these. (Hahn & Oaksford; Heuer ch. 8) **F1**
4. **Ask what you should be seeing.** For each hypothesis, ask what you would expect to see if it were true, look for that specifically, and explain any absence: not happened, not observable, concealed, or not looked for. (Heuer ch. 8)
5. **Flag new drivers.** List new causal factors as proposed hypotheses or routes, each with a one-line mechanism and one or two indicators. (Heuer ACH step 1; STORM perspectives) **F5**
6. **Corroborate before you conclude.** Any key claim needs two independent origins, or a flag saying it is single-sourced. Don't stop at the first plausible answer. (Primer QoI; FutureSearch failure modes)
7. **Don't invent numbers.** If a figure can't be sourced, say so. A wrong assertion is worse than "not found." (FutureSearch: 70–80% of failures were wrong assertions)
8. **Use dated sources and follow up.** Use only sources with a publish date inside the question window. Write each follow-up query after reading the previous results, not all queries up front. (Halawi App. D.1; STORM §3)
9. **Use only point-in-time evidence.** Gather only what was knowable at the forecast date. Flag any source that may carry later information (updated pages, retrospective articles). When back-testing, reconstruct the information set as of each date. (Big Debt Crises p. 7; AIA Forecaster §5.2) **F2**
10. **Pull the case history.** For each new driver, find earlier instances of the same type in other countries and decades. Report the sequence of events in each and how it ended, not just the outcome. (bridgewater.com/our-founder; Ferriss transcript) **F5**
11. **Find the best-qualified dissent.** Search specifically for the most credible sources who disagree with the leading view. Report their mechanism and evidence, not just their conclusion. (principles.com; Principles 2011 #192a)

### Analyst

1. **Write the question as a formula first.** State the exact event, its YES side, the data and the window. End with a sign check: "result says P(YES)=x; direction consistent with the reasoning: yes or no." (ICD 203 §8) **F6**
2. **Base rates carry n, a window and an interval.** Always state the sample size, window, and a Wilson or bootstrap interval, and justify the reference-class choice. Offer one or two alternative classes and show how sensitive the result is. (Chang 2016; Kahneman & Lovallo 1993, "try both"; Heuer ch. 10)
3. **Check ladder consistency.** Strike monotonicity, date monotonicity, implied hazards, the neg-risk sum, and Fréchet bounds for AND and OR. Measure any violation against executable depth on every leg, current fees, leg risk and the cost of capital locked until resolution before calling it an edge. Confirm identical resolution source, wording and cutoff first. Expect edge mainly in neg-risk rebalancing; cross-market combinatorial edge has been negligible. Never trade "Other" in augmented neg-risk events. (Polymarket docs; Saguillo 2025 §7; Page & Clemen §5)
4. **Count your trials.** Report how many specifications were tried, use CSCV rather than a single hold-out, and raise the t hurdle with the number of tests (at least 3). Never choose a strategy by minimising PBO. (Bailey et al. 2015/2017 §5.2; Harvey et al. 2016)
8. **Price bias is two-sided and horizon-dependent.** Long-dated prices are pulled toward 50%: favourites cheap, longshots rich. Near expiry, prices are reasonably calibrated. (Page & Clemen 2013, p. 504; Wolfers & Zitzewitz 2006)
5. **Conclusions say what they depend on.** Every result lists its linchpin assumptions and the input that, if changed, would flip it. (ICD 203 §3; Heuer ACH step 6)
6. **Check for a conflicting analysis.** If an earlier analysis on the same question exists, state whether yours agrees, and if not, identify the crux (data, window, method). (ICD 203 §7) **F3**
7. **Interpret the numbers.** Say what the numbers mean causally and what would change them. A table is evidence; the takeaway sentence is the deliverable. (ICD 203 §5–6) **F4**
9. **Write the logic before you look at the data.** State the causal rule, its inputs and their weights first, then run it. Use the same specification across every period and market, and treat the fit as a check, not a search. Report any later change to the specification as a new trial. (Productivity and Structural Reform pp. 29–30 n. 381; ties to rule 4)
10. **Test timeless and universal.** Run each relationship over subperiods and across countries or comparable markets. Report whether its sign and size hold. A relationship that holds in one place or era only is labelled *local* and gets less weight. (Talks at Google ~1:19:00; Ferriss transcript)
11. **Build gauges, not single metrics.** Combine several measured indicators with logic-set weights. Where aggregates hide concentration, look at the distribution across entities. (Big Debt Crises pp. 20–21)
12. **Keep templates separate from base rates.** If you average cases into a template, list the cases included and excluded. Never use a trimmed template as the base rate; base rates come from all qualifying cases. (Big Debt Crises p. 16 n. 3)
13. **Repeat noisy model estimates.** When an estimate comes from a model run, do at least five independent runs and report the mean and the spread. (AIA Forecaster §7.1)

### Skeptic

1. **Attack the weakest assumption.** Restate the mainline judgement and its key assumptions, pick the most vulnerable one, and set out the case against it. Label the output as contrarian. (Primer, Devil's Advocacy and Key Assumptions Check)
2. **Run a premortem.** "It is resolution day and the desk was wrong. What are the most plausible reasons?" Write them before reading the desk's arguments for its view. List them ranked, each with an early indicator. (Klein 2007)
3. **Audit the evidence.** Look for double-counted correlated reports, single-source critical claims, null findings over-weighted beyond search sensitivity, and stale or possibly biased sources. (Heuer ch. 10; Primer QoI; Hahn & Oaksford) **F1**
4. **Check diagnosticity.** For each item cited, ask whether it is equally consistent with the other side. If so, it should not have moved the forecast. (Heuer ACH step 3)
5. **Check the sign and the resolution.** Re-read the resolution criteria and confirm that the recorded number is P(YES) of *that* event and agrees with the stated reasoning. (ICD 203 §8) **F6**
6. **Check the extremes and the lean.** Ask whether the forecast hugs 50% from hedging or goes to the extreme on thin evidence. Check whether it leans yes by default. Re-ask the negated question and confirm that the two answers sum to about 1. Compare with the base rate and the market, and name the side that looks miscalibrated. (Halawi §6.2; Schoenegger 2024a; Pratt 2024; Page & Clemen 2013)
8. **Agreement is not evidence.** Several analysts converging on one view may share one flawed assumption or one source. Trace the agreement to its origin. (Kahneman & Lovallo 1993, p. 26; Heuer ch. 10)
7. **Disagree on substance.** Argue with evidence and mechanisms, not tone. Concede explicitly when the counter-case is weak, so that disagreement keeps its value. (Dalio principles 31, 195; ICD 203 §1 objectivity)
9. **Ask the desk: "How do we know we're right?"** What is the resolved track record on this type of question, and can the mechanism be explained step by step? A view with neither gets the least weight. (Talks at Google ~0:45; principles.com believability pages)
10. **Find where this case departs from its archetype.** Name the archetype the desk is implicitly using. Show where the present case differs, and say whether the desk explained why. The only way to know it will be different is to know why past cases were. (bridgewater.com/our-founder; Big Debt Crises p. 7)
11. **Test the diversification.** Check whether the desk's separate positions or arguments share one driver. If they do, they are one bet and one argument. (Ferriss transcript)
12. **Reject unweighted possibilities.** Any "it's possible that…" must come with a probability, or it is dropped from the argument. (Principles 2011 #203)
