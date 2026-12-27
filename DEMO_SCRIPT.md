# NeuroTrace — demo script (2–3 minutes)

**Before you record**

1. Serve the app: `python3 -m http.server 8080` and open `http://localhost:8080` (or the GitHub Pages link).
2. Load the page once while online so the service worker caches everything. Then you can switch off Wi-Fi to prove it works offline.
3. Use a quiet room. Do the tests yourself, live, at normal speed. Do not fake the answers.
4. Have the "Why this works" and "The model" tabs ready. If you already have a saved plan, use "Retake the tests" so the demo is fresh. (You can also record the tests first and cut waiting time.)

Timings are a guide. The tests take about 4 minutes in real time, so most demos either speed up the study/recall countdowns in editing or show the tests briefly and then use a saved result. **If you cut or speed up anything, say so on screen.** A simple approach: run the real test once, then record the narration over that run with short cuts (marked "sped up").

---

## 0:00–0:20 — Hook and problem

**Screen:** Home page.

**Say:**
> "Every student hears 'revise after one day, three days, a week'. But students forget at different speeds. My name is Udipta Patgiri. This is NeuroTrace: a free, offline web app that measures how *you* remember in about four minutes, then uses a small machine-learning model to build your 7-day revision plan."

Point at the line: *Free · Offline · No account · Your data stays on this device.*

## 0:20–0:55 — Test 1 and Test 2

**Screen:** Tap "Start the 4-minute check". Show the sequence test for a few seconds (digits flashing, typing them back). Then show the Stroop test, tapping the ink colours.

**Say:**
> "Test one is sequence recall. Digits flash one at a time and I type them back. The length grows until I miss twice. That gives my working-memory span — Miller and Cowan put the typical limit at about four to seven items.
> Test two is the Stroop task. A colour word appears in a different ink colour, and I tap the ink colour. The word slows me down. That extra time is the Stroop interference score, and it has been measured this way since 1935."

## 0:55–1:25 — Test 3: word recall

**Screen:** Study list (10 words), then immediate recall, then the "count backwards by 7" delay, then recall again. Use short cuts and say they are sped up.

**Say:**
> "Test three: I study ten words for fifteen seconds, type what I remember, count backwards by seven for thirty seconds, and try again. The two recall scores are what the forgetting curve is built on. This is sped up."

## 1:25–1:55 — Result and model

**Screen:** Result page: profile card with confidence, probability bars, forgetting-curve chart, breakdown.

**Say:**
> "Here is my result. The model predicts my learner profile with a confidence score, and it shows the probabilities for all three profiles. The orange dots are the two recall scores I actually did today, one minute apart. The green line is the model's guess for the next 24 hours, and the dashed line is Ebbinghaus's classic reference curve.
> The model is a multinomial logistic regression for the profile and a ridge regression for the daily forgetting rate. Seven numbers go in. Nothing is sent to a server — the model is a JSON file running in plain JavaScript on my phone, and it matches the Python version to about 1e-16."

Point at the disclaimer box.

**Say:**
> "This is a study aid, not a diagnosis. And the training data is synthetic — I say that clearly on the site."

## 1:55–2:25 — The 7-day plan

**Screen:** Tap "Build my 7-day plan". Show the summary, the progress chart, the retention chart, then the day cards. Tick two tasks and show the progress ring change. Reload or go Home → "Open my plan" to show it is saved.

**Say:**
> "The plan turns my predicted forgetting into review gaps. For my profile, new items on these days, and each item comes back after these intervals. The dashed line shows no review, the solid line shows the spaced reviews. I tick tasks as I finish them, and the progress chart fills up. It saves in the browser, so I can close the tab and come back. No account, no internet needed."

Turn off Wi-Fi, reload, show it still works.

**Say:**
> "That is offline from the service worker."

## 2:25–2:50 — Science and honesty

**Screen:** "Why this works" briefly (headings), then "The model" page, run the self-check.

**Say:**
> "The 'Why this works' page explains working memory, Stroop interference, the Ebbinghaus curve and the spacing effect, with the original references.
> On 'The model' page I show honesty numbers. On synthetic test data, profile accuracy is 81% against a 63% baseline, and the forgetting-rate model has an R-squared of 0.80. These numbers show the pipeline learns the synthetic rules and JavaScript matches Python. They do not prove it works on real students. Next step: test it with real students over a week.
> One click runs the built-in self-check in the browser."

## 2:50–3:00 — Close

**Screen:** Home page or GitHub repo.

**Say:**
> "NeuroTrace is free, offline and about the size of a few photos. It is built with plain HTML, CSS and JavaScript, with the model trained in scikit-learn. Thank you for watching."

---

## Backup lines (if asked)

- **Why synthetic data?** "No labelled dataset of real students with multi-day recall was available to me, and I could not run a proper study with ethics approval in hackathon time. I built the full pipeline on synthetic data and stated it plainly. The next step is a real study."
- **Is this a medical test?** "No. It is a revision aid. It says so before, during and after the tests."
- **Why not a neural network?** "With seven features and 3,000 rows, a linear model is easier to check, faster on a phone, and every weight can be read on the model page."
- **How do you know the JS matches Python?** "Training asserts it to below 1e-9, and 30 reference cases are checked in the Node tests and in the browser self-check."
