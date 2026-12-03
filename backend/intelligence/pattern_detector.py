from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

from backend.intelligence.feature_engineering import FeatureSet, VideoFeatures


@dataclass
class ViewingPattern:
    label: str
    videos: int
    average_attention: float
    average_engagement: float
    categories: list[str]
    description: str

    def to_dict(self) -> dict:
        return asdict(self)


def _profile_label(features: FeatureSet, observed: list[VideoFeatures]) -> tuple[str, str]:
    if not observed:
        return (
            "No signal yet",
            "The model has not seen enough playback to describe a viewing style.",
        )
    attention = float(np.median([video.attention for video in observed]))
    reaction_rate = sum(
        1 for video in observed if video.reaction != "none"
    ) / len(observed)
    replay_rate = sum(video.replays for video in observed) / len(observed)
    skip_rate = sum(video.skip_indicator for video in observed) / len(observed)

    if attention >= 0.75 and reaction_rate < 0.2:
        label = "The Quiet Completionist"
        description = (
            "You tended to let clips run and let attention, rather than explicit "
            "reactions, carry the signal."
        )
    elif reaction_rate >= 0.35:
        label = "The Expressive Scroller"
        description = (
            "You used likes and dislikes frequently, giving the model clear "
            "explicit signals alongside watch behaviour."
        )
    elif skip_rate >= 0.5:
        label = "The Rapid Scanner"
        description = (
            "You moved quickly through the set. The model has to be cautious "
            "about preferences when watch time is short."
        )
    elif replay_rate >= 0.35:
        label = "The Replayer"
        description = (
            "You returned to clips more than once, which the model treats as "
            "strong evidence of attention."
        )
    else:
        label = "The Deliberate Viewer"
        description = (
            "Your attention was selective rather than uniform, with enough "
            "variation for the model to compare categories."
        )
    return label, description


def discover_patterns(features: FeatureSet) -> dict:
    observed = [video for video in features.videos if video.observed]
    profile_label, profile_description = _profile_label(features, observed)

    if len(observed) < 5:
        return {
            "available": False,
            "profile_label": profile_label,
            "profile_description": profile_description,
            "patterns": [],
            "silhouette": None,
            "note": (
                "Exploratory clustering needs at least five observed clips. "
                "No personality traits are inferred."
            ),
        }

    matrix = np.array(
        [
            [
                video.attention,
                video.completion_ratio,
                video.like_indicator,
                video.dislike_indicator,
                video.replay_frequency,
                video.pause_rate,
                video.skip_indicator,
            ]
            for video in observed
        ],
        dtype=float,
    )

    if float(np.nanstd(matrix)) == 0.0:
        return {
            "available": False,
            "profile_label": profile_label,
            "profile_description": profile_description,
            "patterns": [],
            "silhouette": None,
            "note": "The observed clips were too uniform for exploratory clustering.",
        }

    try:
        scaled = StandardScaler().fit_transform(matrix)
        n_clusters = 3 if len(observed) >= 9 else 2
        if len(np.unique(scaled, axis=0)) < n_clusters:
            raise ValueError("Not enough distinct feature vectors")
        import warnings

        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            model = KMeans(n_clusters=n_clusters, n_init=10, random_state=42)
            labels = model.fit_predict(scaled)
        if len(set(labels)) < 2:
            raise ValueError("Only one cluster formed")
        silhouette = float(silhouette_score(scaled, labels))
    except (ValueError, TypeError):
        return {
            "available": False,
            "profile_label": profile_label,
            "profile_description": profile_description,
            "patterns": [],
            "silhouette": None,
            "note": "Exploratory clustering could not form stable groups for this session.",
        }

    patterns: list[ViewingPattern] = []
    for cluster_id in sorted(set(labels)):
        members = [
            video for video, label in zip(observed, labels) if int(label) == int(cluster_id)
        ]
        avg_attention = float(np.mean([video.attention for video in members]))
        avg_engagement = float(np.mean([video.engagement_score for video in members]))
        if avg_attention >= 0.7:
            label = "Deep attention"
            description = "These clips held you to the end and produced dense evidence."
        elif avg_attention >= 0.35:
            label = "Partial attention"
            description = "These clips held you briefly, producing weaker evidence."
        else:
            label = "Quick scan"
            description = "These clips were passed quickly, so the model treats them cautiously."
        categories = sorted({video.category for video in members})
        patterns.append(
            ViewingPattern(
                label=label,
                videos=len(members),
                average_attention=round(avg_attention, 4),
                average_engagement=round(avg_engagement, 4),
                categories=categories,
                description=description,
            )
        )

    patterns.sort(key=lambda item: item.average_engagement, reverse=True)

    # Two exploratory clusters can land in the same attention band. Keep the
    # labels distinct so the reveal does not look like a duplicated card.
    label_counts: dict[str, int] = {}
    for pattern in patterns:
        label_counts[pattern.label] = label_counts.get(pattern.label, 0) + 1
    seen: dict[str, int] = {}
    for pattern in patterns:
        if label_counts[pattern.label] > 1:
            seen[pattern.label] = seen.get(pattern.label, 0) + 1
            pattern.label = f"{pattern.label} · group {seen[pattern.label]}"

    return {
        "available": True,
        "profile_label": profile_label,
        "profile_description": profile_description,
        "patterns": [pattern.to_dict() for pattern in patterns],
        "silhouette": round(silhouette, 4),
        "note": (
            "Scikit-learn KMeans is used only to explore this session's viewing "
            "patterns. It is not a trained personality model."
        ),
    }
