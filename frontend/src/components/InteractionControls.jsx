import clsx from "clsx";
import {
  Heart,
  Pause,
  Play,
  RotateCcw,
  ThumbsDown,
  Volume2,
  VolumeX,
} from "lucide-react";

function ActionButton({
  label,
  active = false,
  tone = "neutral",
  onClick,
  children,
  badge,
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={clsx(
        "group relative grid h-12 w-12 place-items-center rounded-full border backdrop-blur-xl transition duration-200 sm:h-[52px] sm:w-[52px]",
        active && tone === "like"
          ? "border-lime/60 bg-lime text-ink shadow-[0_0_30px_rgba(216,255,99,0.28)]"
          : active && tone === "dislike"
            ? "border-coral/60 bg-coral text-ink shadow-[0_0_30px_rgba(255,122,89,0.25)]"
            : "border-paper/15 bg-black/35 text-paper/80 hover:border-paper/35 hover:bg-black/55 hover:text-paper"
      )}
    >
      {children}
      {badge ? (
        <span className="absolute -right-1 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-sky px-1 text-[9px] font-bold text-ink">
          {badge}
        </span>
      ) : null}
    </button>
  );
}

export default function InteractionControls({
  reaction,
  replays,
  isPlaying,
  ended,
  muted,
  onLike,
  onDislike,
  onReplay,
  onTogglePlay,
  onToggleMute,
}) {
  return (
    <div className="flex flex-col items-center gap-3">
      <ActionButton
        label={reaction === "like" ? "Remove like" : "Like this clip"}
        active={reaction === "like"}
        tone="like"
        onClick={onLike}
      >
        <Heart
          className="h-5 w-5"
          fill={reaction === "like" ? "currentColor" : "none"}
        />
      </ActionButton>
      <ActionButton
        label={reaction === "dislike" ? "Remove dislike" : "Dislike this clip"}
        active={reaction === "dislike"}
        tone="dislike"
        onClick={onDislike}
      >
        <ThumbsDown
          className="h-5 w-5"
          fill={reaction === "dislike" ? "currentColor" : "none"}
        />
      </ActionButton>
      <ActionButton
        label="Replay this clip"
        onClick={onReplay}
        badge={replays > 0 ? replays : null}
      >
        <RotateCcw className="h-[19px] w-[19px]" />
      </ActionButton>
      <ActionButton
        label={isPlaying ? "Pause playback" : ended ? "Replay clip" : "Play"}
        onClick={onTogglePlay}
      >
        {isPlaying ? (
          <Pause className="h-5 w-5" fill="currentColor" />
        ) : (
          <Play className="h-5 w-5 translate-x-0.5" fill="currentColor" />
        )}
      </ActionButton>
      <ActionButton
        label={muted ? "Turn sound on" : "Mute sound"}
        onClick={onToggleMute}
      >
        {muted ? (
          <VolumeX className="h-[19px] w-[19px]" />
        ) : (
          <Volume2 className="h-[19px] w-[19px]" />
        )}
      </ActionButton>
    </div>
  );
}
