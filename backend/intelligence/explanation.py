from __future__ import annotations

from backend.intelligence.bayesian_model import PairPosterior
from backend.intelligence.classifier import Classification
from backend.intelligence.feature_engineering import CategoryFeatures, VideoFeatures


def _factor(
    label: str,
    detail: str,
    impact: str,
    strength: float,
    category: str,
) -> dict:
    return {
        "label": label,
        "detail": detail,
        "impact": impact,
        "strength": round(strength, 3),
        "category": category,
    }


def _video_factors(video: VideoFeatures) -> list[dict]:
    if not video.available:
        return [
            _factor(
                f"{video.category} clip unavailable",
                "No media file was available, so this side contributed no evidence.",
                "neutral",
                0.0,
                video.category,
            )
        ]
    if not video.observed:
        return [
            _factor(
                f"{video.category} clip unseen",
                "No playback was recorded for this clip in the session.",
                "neutral",
                0.0,
                video.category,
            )
        ]

    factors: list[dict] = []
    watched_pct = round(video.attention * 100)
    if video.attention >= 0.65:
        factors.append(
            _factor(
                f"{video.category} held attention",
                f"{watched_pct}% of the clip played while visible "
                f"({video.watched_seconds:.1f}s).",
                "positive",
                min(1.0, video.attention),
                video.category,
            )
        )
    elif video.attention <= 0.22:
        factors.append(
            _factor(
                f"{video.category} was skipped",
                f"Only {video.watched_seconds:.1f}s of visible playback was recorded.",
                "negative",
                1.0 - video.attention,
                video.category,
            )
        )
    else:
        factors.append(
            _factor(
                f"{video.category} got partial attention",
                f"{watched_pct}% of the clip played while visible.",
                "neutral",
                0.35,
                video.category,
            )
        )

    if video.like_indicator:
        factors.append(
            _factor(
                f"Liked {video.category}",
                "An explicit positive reaction was recorded.",
                "positive",
                0.9,
                video.category,
            )
        )
    if video.dislike_indicator:
        factors.append(
            _factor(
                f"Disliked {video.category}",
                "An explicit negative reaction was recorded.",
                "negative",
                1.0,
                video.category,
            )
        )
    if video.replays:
        factors.append(
            _factor(
                f"Replayed {video.category}",
                f"{video.replays} replay{'s' if video.replays != 1 else ''} recorded.",
                "positive",
                min(1.0, 0.45 + 0.15 * video.replays),
                video.category,
            )
        )
    if video.pause_count:
        factors.append(
            _factor(
                f"Paused on {video.category}",
                f"{video.pause_count} pause{'s' if video.pause_count != 1 else ''}, "
                f"{video.pause_seconds:.1f}s in total.",
                "neutral",
                0.2,
                video.category,
            )
        )
    return factors


def build_explanation(
    posterior: PairPosterior,
    classification: Classification,
    left: CategoryFeatures,
    right: CategoryFeatures,
) -> dict:
    factors: list[dict] = []
    for category in (left, right):
        for video in category.videos:
            factors.extend(_video_factors(video))

    factors.sort(key=lambda item: item["strength"], reverse=True)
    factors = factors[:8]

    left_name = left.category
    right_name = right.category
    left_pct = round(posterior.share_left * 100)
    right_pct = round(posterior.share_right * 100)
    dominance = max(
        posterior.probability_left_better, posterior.probability_right_better
    )
    winner = left_name if posterior.probability_left_better >= posterior.probability_right_better else right_name

    if classification.outcome == "both":
        summary = (
            f"Both {left_name} and {right_name} produced strong engagement. "
            "The model does not force a winner when the evidence supports interest "
            "in both."
        )
    elif classification.outcome == "strong":
        summary = (
            f"{winner} produced a decisive engagement advantage in this session. "
            f"The posterior probability that {winner} engagement is higher is "
            f"{dominance * 100:.0f}%."
        )
    elif classification.outcome == "moderate":
        summary = (
            f"The evidence leans toward {winner}, but the margin is not decisive. "
            f"Engagement shares are {left_pct}% {left_name} and {right_pct}% {right_name}."
        )
    else:
        summary = (
            "The observed interactions do not separate these two categories reliably. "
            "The model keeps the result inconclusive rather than guessing."
        )

    if posterior.credible_intervals_overlap:
        uncertainty = (
            "The 90% credible intervals overlap. Treat this as a directional "
            "estimate from a short session, not a settled fact."
        )
    else:
        uncertainty = (
            "The 90% credible intervals do not overlap, but this is still a "
            "session-level estimate with a small number of clips."
        )

    observed_sides = sum(1 for category in (left, right) if category.evidence > 0.5)
    if observed_sides < 2:
        uncertainty += (
            " One or both categories had little or no usable evidence, which "
            "strongly limits the comparison."
        )

    relevant_videos = []
    for category in (left, right):
        for video in category.videos:
            relevant_videos.append(
                {
                    "category": video.category,
                    "clip": f"Clip {video.order_index + 1:02d}",
                    "watched_seconds": round(video.watched_seconds, 2),
                    "completion_pct": round(video.completion_ratio * 100),
                    "reaction": video.reaction,
                    "replays": video.replays,
                    "pauses": video.pause_count,
                    "skipped": bool(video.skip_indicator),
                    "available": video.available,
                    "observed": video.observed,
                    "engagement_pct": round(video.engagement_score * 100),
                }
            )

    return {
        "summary": summary,
        "factors": factors,
        "uncertainty_note": uncertainty,
        "relevant_videos": relevant_videos,
        "method_note": (
            "The estimate combines visible playback, completion, reactions, and "
            "replays. It describes engagement with these clips, not a clinical "
            "or real-world personality probability."
        ),
        "effective_evidence": round(left.evidence + right.evidence, 2),
        "observed_categories": observed_sides,
    }
