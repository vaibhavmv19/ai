from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np
from scipy.stats import beta as beta_distribution

from backend.intelligence.feature_engineering import CategoryFeatures


@dataclass
class BetaEstimate:
    alpha: float
    beta: float
    mean: float
    ci_low: float
    ci_high: float
    evidence: float
    observations: int
    prob_above_055: float

    def to_dict(self) -> dict:
        return {
            "alpha": round(self.alpha, 4),
            "beta": round(self.beta, 4),
            "mean": round(self.mean, 4),
            "ci_low": round(self.ci_low, 4),
            "ci_high": round(self.ci_high, 4),
            "evidence": round(self.evidence, 4),
            "observations": self.observations,
            "prob_above_055": round(self.prob_above_055, 4),
        }


@dataclass
class PairPosterior:
    pair_key: str
    pair_label: str
    left: BetaEstimate
    right: BetaEstimate
    probability_left_better: float
    probability_right_better: float
    share_left: float
    share_right: float
    margin: float
    credible_intervals_overlap: bool

    def to_dict(self) -> dict:
        return {
            "pair_key": self.pair_key,
            "pair_label": self.pair_label,
            "left": self.left.to_dict(),
            "right": self.right.to_dict(),
            "probability_left_better": round(self.probability_left_better, 4),
            "probability_right_better": round(self.probability_right_better, 4),
            "share_left": round(self.share_left, 4),
            "share_right": round(self.share_right, 4),
            "margin": round(self.margin, 4),
            "credible_intervals_overlap": self.credible_intervals_overlap,
        }


def _estimate(category: CategoryFeatures) -> BetaEstimate:
    alpha = max(0.01, float(category.alpha))
    beta = max(0.01, float(category.beta))
    mean = alpha / (alpha + beta)
    ci_low = float(beta_distribution.ppf(0.05, alpha, beta))
    ci_high = float(beta_distribution.ppf(0.95, alpha, beta))
    prob_above = float(beta_distribution.sf(0.55, alpha, beta))
    return BetaEstimate(
        alpha=alpha,
        beta=beta,
        mean=mean,
        ci_low=ci_low,
        ci_high=ci_high,
        evidence=float(category.evidence),
        observations=max(0, int(round(category.evidence))),
        prob_above_055=prob_above,
    )


def estimate_pair(
    pair_key: str,
    pair_label: str,
    left_category: CategoryFeatures,
    right_category: CategoryFeatures,
    draws: int = 16000,
) -> PairPosterior:
    left = _estimate(left_category)
    right = _estimate(right_category)

    # Deterministic Monte Carlo keeps the reveal reproducible for a frozen
    # session while still giving an intuitive comparison probability.
    rng = np.random.default_rng(20260214)
    left_samples = rng.beta(left.alpha, left.beta, draws)
    right_samples = rng.beta(right.alpha, right.beta, draws)
    probability_left = float(np.mean(left_samples > right_samples))
    probability_right = float(np.mean(right_samples > left_samples))
    share_left = float(np.mean(left_samples / (left_samples + right_samples)))
    share_right = 1.0 - share_left
    overlap = not (left.ci_high < right.ci_low or right.ci_high < left.ci_low)

    return PairPosterior(
        pair_key=pair_key,
        pair_label=pair_label,
        left=left,
        right=right,
        probability_left_better=probability_left,
        probability_right_better=probability_right,
        share_left=share_left,
        share_right=share_right,
        margin=abs(share_left - share_right),
        credible_intervals_overlap=overlap,
    )


def estimate_all_pairs(
    pairs: dict[str, dict[str, CategoryFeatures]], draws: int = 16000
) -> dict[str, PairPosterior]:
    result: dict[str, PairPosterior] = {}
    for pair_key, sides in pairs.items():
        left = sides.get("left")
        right = sides.get("right")
        if left is None or right is None:
            continue
        result[pair_key] = estimate_pair(
            pair_key=pair_key,
            pair_label=left.pair_label,
            left_category=left,
            right_category=right,
            draws=draws,
        )
    return result
