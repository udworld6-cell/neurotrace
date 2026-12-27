#!/usr/bin/env python3
"""
NeuroTrace synthetic dataset and pure-Python inference helpers (used by ml/train.py).

Shared constants, the synthetic data generator and the reference inference used
for export parity checks. See ml/train.py for training and export.

  1. A multinomial logistic-regression classifier that predicts a learner
     profile: "strong_short_term", "steady_mixed" or "needs_repetition".
  2. A ridge regressor that predicts a decay rate k (per day), where
     retention(t days) = exp(-k * t).

Both models are exported to model/model.json and run in the browser in pure
JavaScript (js/model.js). No Python is needed at runtime.

IMPORTANT: the dataset is synthetic. See "Dataset" below and README.md.

Usage:
    python3 ml/train.py            # train, write model, dataset, report, fixtures

Outputs:
    data/synthetic_dataset.csv
    model/model.json
    tests/fixtures/reference.json
    ml/model_report.md
"""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SEED = 20261226
N_SAMPLES = 3000
TEST_SIZE = 0.2

FEATURES = [
    "span",                    # working-memory span from the sequence-recall task (3-9)
    "stroop_interference_ms",  # mean RT(incongruent) - mean RT(congruent), ms
    "stroop_error_rate",       # errors / trials on incongruent Stroop trials (0-1)
    "mean_stroop_rt_ms",       # mean RT over all correct Stroop trials, ms
    "immediate_recall",        # fraction of the 10 words recalled right after study
    "delayed_recall",          # fraction of the 10 words recalled after a 30 s delay
    "short_delay_drop",        # 1 - delayed_recall / immediate_recall (0 if immediate_recall = 0)
]

CLASSES = ["strong_short_term", "steady_mixed", "needs_repetition"]

# Label thresholds on the latent log decay rate (log k, k per day).
# strong: log k < -1.22   (predicted 24 h retention above ~0.70)
# steady: -1.22 <= log k < -0.88
# needs:  log k >= -0.88  (predicted 24 h retention below ~0.66)
STRONG_MAX_LOGK = -1.22
NEEDS_MIN_LOGK = -0.88

K_MIN = 0.02
K_MAX = 1.50


# ---------------------------------------------------------------------------
# Dataset
# ---------------------------------------------------------------------------
def make_dataset(n: int = N_SAMPLES, seed: int = SEED) -> dict[str, np.ndarray]:
    """Generate the synthetic dataset.

    The generating rules are hand-written and loosely anchored to typical
    findings in the literature (working-memory span around 4-7 items,
    Stroop interference of ~100 ms, forgetting that is faster for weaker
    memory). They are NOT fitted to real participants. The data exists so
    that the whole pipeline (training -> JSON export -> JS inference -> plan)
    can be built, tested and demonstrated offline.
    """
    rng = np.random.default_rng(seed)

    # --- Working-memory span, 3..9, centred near 5.5 -------------------------
    span = np.clip(np.rint(rng.normal(5.5, 1.4, n)), 3, 9)

    # --- Stroop interference (ms), typical range 0..400 ----------------------
    interference = np.clip(rng.normal(110, 55, n), 0, 400)

    # --- Stroop error rate on incongruent trials -----------------------------
    err = np.clip(rng.beta(2, 13, n) + interference / 2500.0, 0.0, 1.0)

    # --- Overall Stroop response speed (ms) ----------------------------------
    mean_rt = np.clip(rng.normal(620, 110, n) + 0.35 * interference, 250, 1500)

    # --- Latent ability factors ----------------------------------------------
    z_mem = (span - 5.5) / 1.4
    z_focus = -(interference - 110) / 75.0 - 2.5 * (err - 0.13)

    # --- Immediate free recall of a 10-word list -----------------------------
    imm_latent = 0.58 + 0.11 * z_mem + 0.05 * z_focus + rng.normal(0, 0.07, n)
    imm_items = np.clip(np.rint(imm_latent * 10), 0, 10)
    immediate_recall = imm_items / 10.0

    # --- Delayed recall after a 30 s filled delay ----------------------------
    # Over 30 s the long-term decay exp(-k*t) is almost 1, so most of the drop
    # comes from distraction. This mirrors what the browser test can measure.
    p_delay = np.clip(0.88 - 0.03 * np.maximum(0, -z_mem), 0.5, 0.98)
    delayed_items = rng.binomial(imm_items.astype(int), p_delay)
    delayed_recall = delayed_items / 10.0

    with np.errstate(divide="ignore", invalid="ignore"):
        short_delay_drop = np.where(
            imm_items > 0, 1.0 - delayed_items / np.maximum(imm_items, 1), 0.0
        )
    short_delay_drop = np.clip(short_delay_drop, 0.0, 1.0)

    # --- Latent long-term decay rate (per day) --------------------------------
    # This is the label source. It is synthetic: in a real study it would come
    # from repeated recall tests over days.
    z_rec = (immediate_recall - 0.6) / 0.15
    logk_latent = (
        -1.05
        - 0.36 * z_mem
        - 0.14 * z_focus
        - 0.22 * z_rec
        + rng.normal(0, 0.20, n)
    )
    k_true = np.clip(np.exp(logk_latent), K_MIN, K_MAX)

    labels = np.where(
        logk_latent < STRONG_MAX_LOGK,
        "strong_short_term",
        np.where(logk_latent < NEEDS_MIN_LOGK, "steady_mixed", "needs_repetition"),
    )

    return {
        "X": np.column_stack(
            [
                span,
                interference,
                err,
                mean_rt,
                immediate_recall,
                delayed_recall,
                short_delay_drop,
            ]
        ),
        "k_true": k_true,
        "labels": labels,
    }


# ---------------------------------------------------------------------------
# Pure-Python inference from the exported JSON (used for parity fixtures)
# ---------------------------------------------------------------------------
def softmax(z: list[float]) -> list[float]:
    m = max(z)
    e = [math.exp(v - m) for v in z]
    s = sum(e)
    return [v / s for v in e]


def export_predict(export: dict, x: list[float]) -> dict:
    """Predict with the exported JSON exactly the way js/model.js does."""
    mean = export["scaler"]["mean"]
    scale = export["scaler"]["scale"]
    xs = [(x[i] - mean[i]) / scale[i] for i in range(len(x))]

    coef = export["classifier"]["coef"]
    intercept = export["classifier"]["intercept"]
    logits = [
        sum(coef[c][i] * xs[i] for i in range(len(xs))) + intercept[c]
        for c in range(len(coef))
    ]
    proba = softmax(logits)
    best = max(range(len(proba)), key=lambda c: proba[c])

    rcoef = export["regressor"]["coef"]
    rint = export["regressor"]["intercept"]
    decay = sum(rcoef[i] * xs[i] for i in range(len(xs))) + rint
    lo, hi = export["decay_clip"]
    decay = min(max(decay, lo), hi)

    return {
        "proba": proba,
        "logits": logits,
        "profile": export["classes"][best],
        "confidence": proba[best],
        "decay_rate_per_day": decay,
    }
