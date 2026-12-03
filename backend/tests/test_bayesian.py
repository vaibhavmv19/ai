from __future__ import annotations

from backend.intelligence.bayesian_model import estimate_pair
from backend.intelligence.classifier import classify_pair
from backend.intelligence.feature_engineering import CategoryFeatures


def _category(name: str, side: str, alpha: float, beta: float, evidence: float):
    return CategoryFeatures(
        category=name,
        pair_key="cats_dogs",
        side=side,
        alpha=alpha,
        beta=beta,
        evidence=evidence,
    )


def test_equal_strong_evidence_is_both_not_random_winner():
    left = _category("Cats", "left", 7.0, 1.5, 7.0)
    right = _category("Dogs", "right", 7.0, 1.5, 7.0)
    posterior = estimate_pair("cats_dogs", "Cats vs Dogs", left, right)
    classification = classify_pair(posterior, "Cats", "Dogs")
    assert classification.outcome == "both"
    assert classification.predicted_choice == "both"
    assert abs(posterior.share_left - 0.5) < 0.03


def test_decisive_engagement_gap_is_strong():
    left = _category("Cats", "left", 7.0, 1.5, 7.0)
    right = _category("Dogs", "right", 2.5, 4.5, 4.0)
    posterior = estimate_pair("cats_dogs", "Cats vs Dogs", left, right)
    classification = classify_pair(posterior, "Cats", "Dogs")
    assert classification.outcome in {"strong", "moderate"}
    assert classification.predicted_choice == "left"


def test_equal_weak_evidence_is_inconclusive():
    left = _category("Cats", "left", 2.0, 4.0, 3.0)
    right = _category("Dogs", "right", 2.0, 4.0, 3.0)
    posterior = estimate_pair("cats_dogs", "Cats vs Dogs", left, right)
    classification = classify_pair(posterior, "Cats", "Dogs")
    assert classification.outcome == "inconclusive"
    assert classification.predicted_choice == "inconclusive"


def test_credible_intervals_are_reported():
    left = _category("Cats", "left", 5.0, 2.0, 4.0)
    right = _category("Dogs", "right", 4.0, 2.5, 3.5)
    posterior = estimate_pair("cats_dogs", "Cats vs Dogs", left, right)
    assert 0.0 <= posterior.left.ci_low <= posterior.left.ci_high <= 1.0
    assert 0.0 <= posterior.right.ci_low <= posterior.right.ci_high <= 1.0
    assert posterior.left.observations == 4
