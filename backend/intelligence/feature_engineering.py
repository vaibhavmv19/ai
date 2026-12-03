from __future__ import annotations

from dataclasses import asdict, dataclass, field

from backend.intelligence.signal_extractor import ExtractedSignals, VideoSignal


PRIOR_ALPHA = 1.5
PRIOR_BETA = 1.5


@dataclass
class VideoFeatures:
    video_id: int
    filename: str
    category: str
    pair_key: str
    pair_label: str
    side: str
    order_index: int
    available: bool
    observed: bool
    completed: bool
    duration: float
    watched_seconds: float
    completion_ratio: float
    relative_watch: float
    attention: float
    like_indicator: float
    dislike_indicator: float
    replay_frequency: float
    skip_indicator: float
    pause_rate: float
    reaction: str
    replays: int
    pause_count: int
    pause_seconds: float
    engagement_score: float
    alpha: float
    beta: float
    evidence: float
    event_count: int

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class CategoryFeatures:
    category: str
    pair_key: str
    side: str
    pair_label: str = ""
    alpha: float = PRIOR_ALPHA
    beta: float = PRIOR_BETA
    evidence: float = 0.0
    engagement_values: list[float] = field(default_factory=list)
    videos: list[VideoFeatures] = field(default_factory=list)
    likes: int = 0
    dislikes: int = 0
    replays: int = 0
    watched_seconds: float = 0.0

    @property
    def mean_engagement(self) -> float:
        if not self.engagement_values:
            return 0.0
        return sum(self.engagement_values) / len(self.engagement_values)

    @property
    def observed_videos(self) -> int:
        return sum(1 for video in self.videos if video.observed)

    def to_dict(self) -> dict:
        return {
            "category": self.category,
            "pair_key": self.pair_key,
            "side": self.side,
            "alpha": round(self.alpha, 4),
            "beta": round(self.beta, 4),
            "evidence": round(self.evidence, 4),
            "mean_engagement": round(self.mean_engagement, 4),
            "observed_videos": self.observed_videos,
            "likes": self.likes,
            "dislikes": self.dislikes,
            "replays": self.replays,
            "watched_seconds": round(self.watched_seconds, 3),
        }


@dataclass
class FeatureSet:
    videos: list[VideoFeatures]
    categories: dict[str, CategoryFeatures]
    pairs: dict[str, dict[str, CategoryFeatures]]
    total_engagement: float
    neutral_engagement: float

    def to_dict(self) -> dict:
        return {
            "videos": [video.to_dict() for video in self.videos],
            "categories": {
                key: value.to_dict() for key, value in self.categories.items()
            },
            "total_engagement": round(self.total_engagement, 4),
            "neutral_engagement": round(self.neutral_engagement, 4),
        }


def _engagement_score(signal: VideoSignal, attention: float) -> float:
    like = 1.0 if signal.reaction > 0 else 0.0
    dislike = 1.0 if signal.reaction < 0 else 0.0
    replay = min(signal.replays / 3.0, 1.0)
    completion_bonus = 0.05 if signal.completed else 0.0
    score = (
        0.10
        + 0.60 * attention
        + 0.15 * like
        - 0.20 * dislike
        + 0.10 * replay
        + completion_bonus
    )
    return round(max(0.0, min(1.0, score)), 4)


def build_features(signals: ExtractedSignals) -> FeatureSet:
    videos: list[VideoFeatures] = []
    for signal in signals.videos:
        duration = max(0.1, signal.duration)
        attention = signal.attention
        relative_watch = min(2.0, signal.watched_seconds / duration)
        like = 1.0 if signal.reaction > 0 else 0.0
        dislike = 1.0 if signal.reaction < 0 else 0.0
        replay_frequency = min(signal.replays / 3.0, 1.0)
        skip = 1.0 if signal.skipped else 0.0
        pause_rate = min(signal.pause_count / 3.0, 1.0)

        if signal.observed:
            # Attention contributes once. Completion is reported separately but
            # is not counted a second time in the evidence model.
            success = 4.0 * attention + 1.5 * like + 0.5 * min(signal.replays, 3)
            failure = 4.0 * (1.0 - attention) + 1.5 * dislike + 1.0 * skip
        else:
            success = 0.0
            failure = 0.0

        alpha = PRIOR_ALPHA + success
        beta = PRIOR_BETA + failure
        evidence = (alpha + beta) - (PRIOR_ALPHA + PRIOR_BETA) if signal.observed else 0.0

        videos.append(
            VideoFeatures(
                video_id=signal.video_id,
                filename=signal.filename,
                category=signal.category,
                pair_key=signal.pair_key,
                pair_label=signal.pair_label,
                side=signal.side,
                order_index=signal.order_index,
                available=signal.available,
                observed=signal.observed,
                completed=signal.completed,
                duration=round(duration, 3),
                watched_seconds=round(signal.watched_seconds, 3),
                completion_ratio=round(signal.completion_ratio, 4),
                relative_watch=round(relative_watch, 4),
                attention=round(attention, 4),
                like_indicator=like,
                dislike_indicator=dislike,
                replay_frequency=round(replay_frequency, 4),
                skip_indicator=skip,
                pause_rate=round(pause_rate, 4),
                reaction=signal.reaction_label,
                replays=signal.replays,
                pause_count=signal.pause_count,
                pause_seconds=signal.pause_seconds,
                engagement_score=_engagement_score(signal, attention),
                alpha=round(alpha, 4),
                beta=round(beta, 4),
                evidence=round(evidence, 4),
                event_count=signal.event_count,
            )
        )

    categories: dict[str, CategoryFeatures] = {}
    for video in videos:
        category = categories.get(video.category)
        if category is None:
            category = CategoryFeatures(
                category=video.category,
                pair_key=video.pair_key,
                side=video.side,
                pair_label=video.pair_label,
            )
            categories[video.category] = category
        if video.observed:
            category.alpha += video.alpha - PRIOR_ALPHA
            category.beta += video.beta - PRIOR_BETA
            category.evidence += video.evidence
            category.engagement_values.append(video.engagement_score)
            category.likes += int(video.like_indicator)
            category.dislikes += int(video.dislike_indicator)
            category.replays += video.replays
            category.watched_seconds += video.watched_seconds
        category.videos.append(video)

    pairs: dict[str, dict[str, CategoryFeatures]] = {}
    for category in categories.values():
        if category.pair_key == "neutral":
            continue
        pairs.setdefault(category.pair_key, {})[category.side] = category

    total_values = [video.engagement_score for video in videos if video.observed]
    neutral_values = [
        video.engagement_score
        for video in videos
        if video.observed and video.pair_key == "neutral"
    ]
    return FeatureSet(
        videos=videos,
        categories=categories,
        pairs=pairs,
        total_engagement=round(sum(total_values) / len(total_values), 4)
        if total_values
        else 0.0,
        neutral_engagement=round(sum(neutral_values) / len(neutral_values), 4)
        if neutral_values
        else 0.0,
    )
