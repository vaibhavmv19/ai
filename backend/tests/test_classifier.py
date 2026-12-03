from __future__ import annotations

from backend.intelligence.bayesian_model import estimate_pair
from backend.intelligence.classifier import classify_pair
from backend.intelligence.feature_engineering import CategoryFeatures


def category(name: str, side: str, alpha: float, beta: float, evidence: float):
    return CategoryFeatures(
        category=name,
        pair_key="pair",
        side=side,
        alpha=alpha,
        beta=beta,
        evidence=evidence,
    )


def test_both_when_both_categories_are_strong_and_close():
    posterior = estimate_pair(
        "pair",
        "Cats vs Dogs",
        category("Cats", "left", 7.5, 1.5, 7.5),
        category("Dogs", "right", 7.0, 1.5, 7.0),
    )
    result = classify_pair(posterior, "Cats", "Dogs")
    assert result.outcome == "both"
    assert result.confidence_label in {"High", "Moderate"}


def test_inconclusive_when_one_side_has_no_evidence():
    posterior = estimate_pair(
        "pair",
        "Cats vs Dogs",
        category("Cats", "left", 7.0, 1.5, 7.0),
        category("Dogs", "right", 1.5, 1.5, 0.0),
    )
    result = classify_pair(posterior, "Cats", "Dogs")
    assert result.outcome == "inconclusive"
    assert result.reason_code == "insufficient_evidence"


def test_inconclusive_when_both_weak():
    posterior = estimate_pair(
        "pair",
        "Cats vs Dogs",
        category("Cats", "left", 2.3, 4.7, 4.0),
        category("Dogs", "right", 2.4, 4.6, 4.0),
    )
    result = classify_pair(posterior, "Cats", "Dogs")
    assert result.outcome == "inconclusive"
