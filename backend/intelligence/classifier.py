from __future__ import annotations

from dataclasses import asdict, dataclass

from backend.intelligence.bayesian_model import PairPosterior


OUTCOME_LABELS = {
    "strong": "STRONG PREFERENCE",
    "moderate": "MODERATE PREFERENCE",
    "both": "BOTH",
    "inconclusive": "INCONCLUSIVE",
}


@dataclass
class Classification:
    outcome: str
    outcome_label: str
    predicted_choice: str
    predicted_label: str
    headline: str
    confidence: float
    confidence_label: str
    reason_code: str

    def to_dict(self) -> dict:
        data = asdict(self)
        data["confidence"] = round(self.confidence, 4)
        return data


def _confidence_label(outcome: str, confidence: float) -> str:
    if outcome == "inconclusive":
        return "Low"
    if outcome == "both":
        return "High" if confidence >= 0.72 else "Moderate"
    if outcome == "strong":
        return "High" if confidence >= 0.9 else "Moderate"
    return "Moderate" if confidence >= 0.7 else "Low"


def classify_pair(posterior: PairPosterior, left_name: str, right_name: str) -> Classification:
    left = posterior.left
    right = posterior.right
    dominance = max(posterior.probability_left_better, posterior.probability_right_better)
    winner_is_left = posterior.probability_left_better >= posterior.probability_right_better
    winner = left if winner_is_left else right
    winner_name = left_name if winner_is_left else right_name
    winner_choice = "left" if winner_is_left else "right"

    both_strong = (
        left.mean >= 0.60
        and right.mean >= 0.60
        and left.ci_low >= 0.50
        and right.ci_low >= 0.50
        and left.evidence >= 2.0
        and right.evidence >= 2.0
    )
    both_close = posterior.margin <= 0.16 and dominance < 0.85

    if both_strong and both_close:
        confidence = min(left.prob_above_055, right.prob_above_055)
        return Classification(
            outcome="both",
            outcome_label=OUTCOME_LABELS["both"],
            predicted_choice="both",
            predicted_label="Both",
            headline="Both",
            confidence=confidence,
            confidence_label=_confidence_label("both", confidence),
            reason_code="dual_strong_engagement",
        )

    total_evidence = left.evidence + right.evidence
    both_observed = left.evidence > 0.5 and right.evidence > 0.5
    if not both_observed or total_evidence < 3.0:
        confidence = max(0.0, 1.0 - dominance)
        return Classification(
            outcome="inconclusive",
            outcome_label=OUTCOME_LABELS["inconclusive"],
            predicted_choice="inconclusive",
            predicted_label="Inconclusive",
            headline="Inconclusive",
            confidence=confidence,
            confidence_label="Low",
            reason_code="insufficient_evidence",
        )

    decisive_margin = posterior.margin >= 0.16
    if (
        dominance >= 0.90
        and decisive_margin
        and winner.mean >= 0.62
        and winner.evidence >= 3.5
    ):
        return Classification(
            outcome="strong",
            outcome_label=OUTCOME_LABELS["strong"],
            predicted_choice=winner_choice,
            predicted_label=winner_name,
            headline=f"Strong {winner_name}",
            confidence=dominance,
            confidence_label=_confidence_label("strong", dominance),
            reason_code="decisive_engagement_gap",
        )

    if dominance >= 0.67 and posterior.margin >= 0.05 and winner.mean >= 0.55:
        return Classification(
            outcome="moderate",
            outcome_label=OUTCOME_LABELS["moderate"],
            predicted_choice=winner_choice,
            predicted_label=winner_name,
            headline=f"Leaning {winner_name}",
            confidence=dominance,
            confidence_label=_confidence_label("moderate", dominance),
            reason_code="limited_engagement_gap",
        )

    confidence = max(0.0, 1.0 - dominance)
    return Classification(
        outcome="inconclusive",
        outcome_label=OUTCOME_LABELS["inconclusive"],
        predicted_choice="inconclusive",
        predicted_label="Inconclusive",
        headline="Inconclusive",
        confidence=confidence,
        confidence_label="Low",
        reason_code="overlapping_evidence",
    )
