from __future__ import annotations

from datetime import datetime, timezone

from backend.intelligence.bayesian_model import estimate_all_pairs
from backend.intelligence.classifier import classify_pair
from backend.intelligence.explanation import build_explanation
from backend.intelligence.feature_engineering import (
    FeatureSet,
    build_features,
)
from backend.intelligence.pattern_detector import discover_patterns
from backend.intelligence.signal_extractor import ExtractedSignals, extract_signals
from backend.models import Event, ParticipantSession, Video


PAIR_ORDER = [
    "cats_dogs",
    "mountains_beaches",
    "gaming_reading",
    "city_nature",
    "adventure_relaxation",
    "technology_art",
]

ALGORITHM_VERSION = "1.0.0"


def _pair_payload(
    pair_key: str,
    posterior,
    classification,
    explanation: dict,
    left,
    right,
) -> dict:
    return {
        "pair_key": pair_key,
        "pair_label": posterior.pair_label,
        "left_category": left.category,
        "right_category": right.category,
        "outcome": classification.outcome,
        "outcome_label": classification.outcome_label,
        "predicted_choice": classification.predicted_choice,
        "predicted_label": classification.predicted_label,
        "headline": classification.headline,
        "confidence": round(classification.confidence, 4),
        "confidence_label": classification.confidence_label,
        "reason_code": classification.reason_code,
        "probabilities": {
            "left": round(posterior.share_left, 4),
            "right": round(posterior.share_right, 4),
        },
        "engagement": {
            "left": posterior.left.to_dict(),
            "right": posterior.right.to_dict(),
        },
        "uncertainty": {
            "intervals_overlap": posterior.credible_intervals_overlap,
            "margin": round(posterior.margin, 4),
            "left_interval": [
                round(posterior.left.ci_low, 4),
                round(posterior.left.ci_high, 4),
            ],
            "right_interval": [
                round(posterior.right.ci_low, 4),
                round(posterior.right.ci_high, 4),
            ],
        },
        "explanation": explanation,
    }


def _predict_pairs(
    features: FeatureSet,
    include_explanations: bool,
    draws: int,
) -> list[dict]:
    posteriors = estimate_all_pairs(features.pairs, draws=draws)
    pairs: list[dict] = []
    seen: set[str] = set()
    ordered_keys = [key for key in PAIR_ORDER if key in posteriors] + [
        key for key in posteriors if key not in PAIR_ORDER
    ]
    for pair_key in ordered_keys:
        posterior = posteriors[pair_key]
        sides = features.pairs[pair_key]
        left = sides["left"]
        right = sides["right"]
        classification = classify_pair(posterior, left.category, right.category)
        if include_explanations:
            explanation = build_explanation(posterior, classification, left, right)
        else:
            explanation = {}
        pairs.append(
            _pair_payload(
                pair_key,
                posterior,
                classification,
                explanation,
                left,
                right,
            )
        )
        seen.add(pair_key)
    return pairs


def predict_session(
    session: ParticipantSession,
    events: list[Event],
    videos: list[Video],
    include_patterns: bool = True,
    include_explanations: bool = True,
    draws: int = 16000,
) -> dict:
    signals: ExtractedSignals = extract_signals(events, videos)
    features = build_features(signals)
    pairs = _predict_pairs(features, include_explanations, draws)

    neutral_categories = [
        category
        for category in features.categories.values()
        if category.pair_key == "neutral"
    ]
    neutral_engagement_values = [
        category.mean_engagement
        for category in neutral_categories
        if category.observed_videos
    ]
    neutral = {
        "categories": [
            {
                "category": category.category,
                "engagement": round(category.mean_engagement, 4),
                "watched_seconds": round(category.watched_seconds, 3),
                "observed": category.observed_videos > 0,
            }
            for category in neutral_categories
        ],
        "average_engagement": round(
            sum(neutral_engagement_values) / len(neutral_engagement_values), 4
        )
        if neutral_engagement_values
        else 0.0,
        "note": (
            "Neutral clips act as a baseline for the viewing session. They are "
            "not part of a preference pair."
        ),
    }

    profile = (
        discover_patterns(features)
        if include_patterns
        else {
            "available": False,
            "profile_label": "Analysis available at reveal",
            "profile_description": "",
            "patterns": [],
            "silhouette": None,
            "note": "",
        }
    )

    outcome_counts = {
        "strong": 0,
        "moderate": 0,
        "both": 0,
        "inconclusive": 0,
    }
    for pair in pairs:
        outcome_counts[pair["outcome"]] += 1

    observed = [video for video in features.videos if video.observed]
    median_attention = (
        sorted(video.attention for video in observed)[len(observed) // 2]
        if observed
        else 0.0
    )
    total_videos = len(features.videos)
    completed_videos = sum(1 for video in features.videos if video.completed)
    likes = sum(1 for video in features.videos if video.reaction == "like")
    dislikes = sum(1 for video in features.videos if video.reaction == "dislike")
    replays = sum(video.replays for video in features.videos)
    pause_events = sum(video.pause_count for video in features.videos)
    pause_seconds = sum(video.pause_seconds for video in features.videos)

    return {
        "session_id": session.id,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "algorithm_version": ALGORITHM_VERSION,
        "model_type": "session-level behavioral preference inference",
        "pairs": pairs,
        "neutral": neutral,
        "profile": profile,
        "session_summary": {
            "total_watch_seconds": signals.session.total_watch_seconds,
            "videos_watched": signals.session.observed_videos,
            "observed_videos": signals.session.observed_videos,
            "total_videos": total_videos,
            "completed_videos": completed_videos,
            "completion_rate": round(completed_videos / total_videos, 4)
            if total_videos
            else 0.0,
            "observation_rate": signals.session.completion_rate,
            "median_attention": round(median_attention, 4),
            "reactions": sum(1 for video in observed if video.reaction != "none"),
            "likes": likes,
            "dislikes": dislikes,
            "replays": replays,
            "pause_events": pause_events,
            "pause_seconds": round(pause_seconds, 2),
            "skips": sum(1 for video in observed if video.skip_indicator),
            "rapid_transitions": signals.session.rapid_transitions,
            "median_scroll_dwell_ms": signals.session.median_scroll_dwell_ms,
        },
        "outcome_counts": outcome_counts,
        "methodology": {
            "summary": (
                "Independent Beta-Binomial estimates are maintained for every "
                "category, then compared with a transparent four-way decision rule. "
                "Scikit-learn KMeans is used only for exploratory viewing-pattern "
                "discovery."
            ),
            "engagement_probabilities": (
                "Displayed percentages are posterior engagement shares within this "
                "session. They are not real-world preference probabilities."
            ),
            "uncertainty": (
                "90% credible intervals come from the Beta posterior. Short sessions "
                "and missing clips widen uncertainty."
            ),
            "limitations": [
                "15 clips cannot establish a general personality profile.",
                "Engagement is inferred from playback and explicit reactions only.",
                "No camera, microphone, location, or identity data is collected.",
                "The model may confuse novelty, boredom, or autoplay with preference.",
            ],
        },
        "caveat": (
            "This is a behavioural preference inference prototype, not a trained "
            "personality AI. The prediction describes engagement in this session."
        ),
    }


def build_prediction_timeline(
    events: list[Event],
    videos: list[Video],
    max_points: int = 18,
    draws: int = 1200,
) -> list[dict]:
    ordered = sorted(events, key=lambda event: event.id)
    if not ordered:
        return []

    checkpoints: list[tuple[int, Event]] = []
    for index, event in enumerate(ordered):
        if event.event_type in {"scroll", "ended", "reaction"}:
            checkpoints.append((index, event))

    if len(checkpoints) > max_points:
        step = max(1, len(checkpoints) // max_points)
        checkpoints = checkpoints[::step][:max_points]

    if not checkpoints or checkpoints[-1][0] != len(ordered) - 1:
        checkpoints.append((len(ordered) - 1, ordered[-1]))

    timeline: list[dict] = []
    for index, event in checkpoints:
        subset = ordered[: index + 1]
        signals = extract_signals(subset, videos)
        features = build_features(signals)
        posteriors = estimate_all_pairs(features.pairs, draws=draws)
        pair_states = {}
        for pair_key, posterior in posteriors.items():
            sides = features.pairs[pair_key]
            classification = classify_pair(
                posterior, sides["left"].category, sides["right"].category
            )
            pair_states[pair_key] = {
                "left": round(posterior.share_left, 4),
                "right": round(posterior.share_right, 4),
                "outcome": classification.outcome,
            }
        payload = event.payload or {}
        to_index = payload.get("to_index")
        if isinstance(to_index, int):
            label = f"Clip {to_index + 1:02d}"
        else:
            label = f"Signal {index + 1}"
        timeline.append(
            {
                "step": len(timeline) + 1,
                "event_index": index,
                "label": label,
                "event_type": event.event_type,
                "timestamp": event.created_at.isoformat(),
                "pairs": pair_states,
            }
        )
    return timeline
