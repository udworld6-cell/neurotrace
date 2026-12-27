# NeuroTrace — Devpost submission write-up

**NeuroAI Hackathon · Solo entry · Udipta Patgiri, 14, Kolkata, India**

**One line:** A free, offline web app that measures three classic cognitive effects in four minutes and uses a small on-device ML model to build a 7-day spaced revision plan.

**Try it:** run `python3 -m http.server 8080` in the repo root and open `http://localhost:8080` (or the deployed GitHub Pages link). It installs as a PWA and works offline. Code: MIT licence.

---

## Inspiration

Every student gets told "revise regularly" and "do revision after one day, three days, a week". I wanted to know: regular for *whom*? Some of my friends seem to remember everything after one reading. I forget a list of words by the next period. The classic psychology papers say people differ in working-memory span (Miller, 1956; Cowan, 2001), in how much a distracting word slows them down (Stroop, 1935), and in how fast their memory fades (Ebbinghaus, 1885). The spacing effect says spreading revision over days beats cramming (Cepeda et al., 2006).

So I asked a simple question: can a student measure their own memory in a few minutes on a phone, and can a small model turn that into a personal revision schedule — offline, free, and honest about what it cannot know?

## Problem

1. **Study advice is one-size-fits-all.** "Revise after 1, 3, 7 days" is a general rule. A student who forgets fast and a student who forgets slowly get the same timetable.
2. **Cognitive tests usually live in labs or paid apps.** They need a supervisor, a laptop, internet and sometimes money.
3. **Students in low-connectivity areas cannot rely on cloud tools.** A revision planner has to work with no internet, and it should not send a teenager's data to a server.
4. **"AI for learning" often hides what the model really knows.** Many apps give a label with no explanation and no limits.

## Solution

NeuroTrace is one page, plain HTML/CSS/JavaScript, no framework and no server. It runs three short tests (about 4 minutes in total):

1. **Sequence recall** — digits flash one at a time and the user types them back. Length grows until two misses at the same length. Output: working-memory **span**.
2. **Stroop task** — 24 trials: 8 where the colour word matches the ink, 16 where it does not. The user taps the ink colour. Output: average reaction time on each trial type, **interference** (disagreeing minus agreeing), error rate and speed.
3. **Word recall** — study 10 words for 15 seconds, recall them, count backwards by 7 for 30 seconds, recall them again. Output: **immediate recall**, **delayed recall** and the short-delay drop. The result page plots the two measured points against the Ebbinghaus reference curve.

Seven numbers go into a model: span, Stroop interference (ms), Stroop error rate, mean Stroop speed (ms), immediate recall, delayed recall and short-delay drop.

The model gives:

- a **learner profile** — `strong_short_term`, `steady_mixed` or `needs_repetition` — with probabilities and a confidence score;
- a predicted **daily decay rate k** for the curve R(t) = e^(−k·t).

The app turns this into a **7-day spaced revision plan**. Each profile has its own review gaps (for example 1, 3 and 6 days for a steady learner; 2 and 5 days when memory holds well; 1, 2 and 4 days when memory fades fast). The plan lists what to learn and what to review each day, with a short study-time estimate. The user ticks tasks; progress is stored in the browser and shown in a bar chart. A second chart compares predicted retention of an item with and without the spaced reviews.

Extra features that make it usable in a real classroom or home:

- **Works offline** (service worker caches the whole app, including the model) and installs to the home screen.
- **No account, no server, no tracking.** Everything is kept in this browser's `localStorage`.
- **Hinglish hints toggle** for short explanations in Hindi-English mixed language.
- **A "Why this works" page** with the original references, and **a "The model" page** showing features, weights, metrics and limits.
- **A built-in self-test** that checks model parity, scoring and plan logic in the browser.

## Neuroscience and AI connection

Each test is a small, faithful version of a classic paradigm:

- **Working memory (Miller, 1956; Cowan, 2001).** Span tests measure how many chunks a person can hold without rehearsal. Cowan's review puts the limit near four chunks; we start at three digits and stop after two misses at a length.
- **Stroop interference (Stroop, 1935; MacLeod, 1991).** Reading is automatic, so a colour word that disagrees with its ink slows the ink-naming response. Subtracting agreeing-trial RT from disagreeing-trial RT cancels out general speed and leaves the interference cost. Attention and inhibition are relevant to study habits, so the Stroop result is one input to the model.
- **Forgetting curve (Ebbinghaus, 1885; Murre & Dros, 2015).** Ebbinghaus's self-experiments showed a steep early drop. Murre and Dros fitted R = e^(−t/S) with S ≈ 1.84 hours to his data. We show this reference curve next to the two recall points actually measured.
- **Spacing effect (Cepeda et al., 2006; Roediger & Karpicke, 2006).** Spreading practice and recalling from memory beat cramming and re-reading. The plan's expanding gaps come from this literature.

The AI part is deliberately simple and inspectable:

- **Python, scikit-learn:** a multinomial logistic regression for the profile and a ridge regression for the decay rate k, trained by `ml/train.py`.
- **Export to JSON:** scaler mean/scale, coefficients, intercepts, class order, metrics. One small file.
- **Inference in JavaScript:** `js/model.js` standardises the seven features, computes three logits, applies softmax, and computes the ridge output clipped to the training range. No Python, no server, no API calls.
- **Parity tests:** Python asserts that the exported formula matches scikit-learn to less than 1e-9; the Node tests check the JavaScript against 30 Python reference cases.

This is a small model on purpose. With seven features, 3,000 rows and linear boundaries, a student can read every weight on the model page and see why it gave an answer. "AI for learning" should explain itself.

## Methodology

1. **Task design.** Read the original paradigms, then pick short versions that fit in a 4-minute sitting: span with two trials per length and an adaptive stop rule; 24 Stroop trials with a majority of disagreeing trials; a 10-word list with a filled 30-second delay.
2. **Scoring.** All scoring is in pure functions (`js/scoring.js`): span from the trial log, Stroop RTs filtered to correct trials between 150 and 5000 ms, exact-word free recall ignoring order and case, and a short-delay drop ratio. Edge cases (no valid trials, empty recall) have documented fallbacks so the model always gets finite inputs.
3. **Dataset.** **The training dataset is synthetic.** `ml/train.py` generates 3,000 rows from hand-written rules: span around 5.5 (range 3–9), Stroop interference around 110 ms, recall linked to span and attention, and a latent log decay rate that serves as the label source. The ranges are loosely inspired by typical findings in the literature, but **no real participants were measured**. We had no labelled dataset of real students with multi-day recall, and no ethics approval to collect one during the hackathon. The synthetic data lets us build, test and explain the whole pipeline end to end. The 3,000-row CSV is not stored in the repo; `python3 ml/train.py` regenerates it exactly from a fixed seed.
4. **Training and evaluation.** 2,400 rows for training, 600 held out (stratified split, fixed seed). The exported model is the one fitted on the training split, so the test numbers describe the exact shipped file. We also report 5-fold cross-validation and the always-guess-the-majority-class baseline.
5. **Plan rules.** The profile picks learning days, items per session (scaled by span) and review gaps; the predicted k is shown as the retention curve. The rules are written in one table in `js/plan.js`, so they are easy to audit and change.
6. **Testing.** 30 Node tests with 200+ assertions (scoring, plan, charts, model parity, self-test suite). Plus an optional jsdom smoke test that clicks through the entire app in real time, and an in-browser self-test on the model page.

### Results (synthetic held-out test set)

| What | Result |
| --- | --- |
| Profile accuracy | **81.0%** (majority-class baseline 63.3%) |
| Macro F1 | **0.774** |
| 5-fold CV accuracy | 81.0% ± 1.8% |
| Decay-rate MAE | **0.090 per day** (target SD 0.270) |
| Decay-rate R² | **0.803** |
| JS vs Python max difference | about 2 × 10⁻¹⁶ |

These numbers mean the code learns the synthetic rules and the JavaScript matches Python. They do **not** show that the model works on real students. More in `ml/model_report.md`.

## Potential impact

- **For students like me:** a 4-minute check before a revision week gives a concrete timetable instead of vague advice. The plan can be mapped to any subject: each "Item" is a small topic the student writes next to the number.
- **For classrooms with low connectivity:** the whole app is static files of about 130 KB including the 3 KB model file. It runs offline after one load, needs no accounts, and can be shared on a school computer or a phone home screen.
- **For teachers:** if used with a whole class (on their own devices), the profile distribution could show how many students need more frequent review and smaller chunks. Nothing is collected centrally today; that would need consent and would be a separate project.
- **As an open teaching example:** the repo is a complete, small, readable example of the path from a psychology experiment to a trained model to on-device inference, with honest reporting. Other students can read every line.

## Limitations

- **Synthetic training data.** The biggest limitation. Real-world accuracy is unknown. The next step is a proper study: consenting students do the tests, then repeated recall checks over 1, 3 and 7 days, and we compare the predicted decay with the observed decay.
- **Four minutes cannot measure days.** The tests measure memory over about one minute. The 24-hour and 7-day curves are predictions. The result page says this in plain words.
- **Noisy single-session measurement.** Span, Stroop and recall change with sleep, stress, effort, device speed and distractions. One session is a snapshot.
- **Linear model.** Seven features and linear boundaries cannot capture complex interactions; the middle profile ("steady mixed") has the lowest F1 (0.570).
- **Plan assumptions.** The charts assume a review returns recall to full strength. Real reviews are messier. The plan labels are placeholders; the student maps them to their own topics.
- **Not a diagnosis.** It says nothing about intelligence, ADHD, dyslexia or any health condition, and the app says so before, during and after the tests.
- **Device differences.** Touch and screen latency affect reaction times. We filter RTs outside 150–5000 ms, but small differences between phones remain.
- **No real user study yet.** We have not evaluated whether students who follow the plan remember more. That claim is not made.

## What was built for this hackathon

Everything in this repo was built during the hackathon:

- the three test flows and their scoring (sequence span, Stroop, word recall with distractor);
- the synthetic dataset generator and the training script (`ml/train.py`) with evaluation and automatic model report;
- the JSON export and pure-JS inference (`js/model.js`) with 30 parity fixtures;
- the 7-day plan generator, progress tracking, and three SVG charts;
- the result page with profile probabilities, test breakdown, forgetting-curve chart and disclaimers;
- the "Why this works" page with references and the "The model" page with weights and limits;
- the built-in browser self-test;
- the PWA: manifest, service worker, SVG icons, offline support;
- 30 Node tests, the optional jsdom click-through test, and these docs.

All data stays on the device. The only personal name in the repo is mine, Udipta Patgiri.

## References

- Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., & Rohrer, D. (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. *Psychological Bulletin, 132*(3), 354–380.
- Cowan, N. (2001). The magical number 4 in short-term memory: A reconsideration of mental storage capacity. *Behavioral and Brain Sciences, 24*(1), 87–114.
- Ebbinghaus, H. (1885). *Über das Gedächtnis*. Leipzig: Duncker & Humblot. (English translation, 1913.)
- MacLeod, C. M. (1991). Half a century of research on the Stroop effect: An integrative review. *Psychological Bulletin, 109*(2), 163–203.
- Miller, G. A. (1956). The magical number seven, plus or minus two. *Psychological Review, 63*(2), 81–97.
- Murre, J. M. J., & Dros, J. (2015). Replication and analysis of Ebbinghaus' forgetting curve. *PLoS ONE, 10*(7), e0120644.
- Roediger, H. L., & Karpicke, J. D. (2006). Test-enhanced learning. *Psychological Science, 17*(3), 249–255.
- Stroop, J. R. (1935). Studies of interference in serial verbal reactions. *Journal of Experimental Psychology, 18*(6), 643–662.
