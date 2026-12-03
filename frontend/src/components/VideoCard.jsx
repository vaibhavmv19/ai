import { useRef, useState } from "react";
import clsx from "clsx";
import {
  CirclePlay,
  Film,
  RotateCcw,
  Sparkles,
  WifiOff,
} from "lucide-react";
import InteractionControls from "./InteractionControls";
import { useVideoTracking } from "../hooks/useVideoTracking";

const palettes = [
  ["#ff7a59", "#2a130c"],
  ["#8ed8ff", "#071823"],
  ["#d8ff63", "#101607"],
  ["#7fe4d4", "#061b1a"],
  ["#c4a1ff", "#100a1d"],
  ["#ffc857", "#1a1207"],
  ["#8ed8ff", "#08101e"],
  ["#9cf2b2", "#07160c"],
  ["#ff9a62", "#1d0d07"],
  ["#b7c9ff", "#0b1023"],
  ["#67e8f9", "#061417"],
  ["#ff9ddb", "#190817"],
];

export default function VideoCard({
  video,
  index,
  total,
  sessionId,
  isActive,
  isLast,
  muted,
  onToggleMute,
  onSignal,
  onError,
  onFinish,
  onEnded,
  finishing,
}) {
  const videoRef = useRef(null);
  const [videoError, setVideoError] = useState(false);
  const [ambient] = useState(
    () => palettes[index % palettes.length]
  );
  const enabled = Boolean(video.available) && !videoError;
  const tracking = useVideoTracking({
    sessionId,
    video,
    orderIndex: index,
    isActive,
    videoRef,
    enabled,
    onSignal,
    onError,
    onEnded,
  });

  const canPlay = enabled;
  const showCenterPlay = canPlay && !tracking.isPlaying && !tracking.ended;

  return (
    <section
      data-index={index}
      className="relative flex h-dvh w-full snap-start items-center justify-center overflow-hidden bg-ink"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          background: `radial-gradient(circle at 50% 30%, ${ambient[0]}18 0%, transparent 46%), radial-gradient(circle at 50% 100%, ${ambient[1]}88 0%, transparent 65%)`,
        }}
      />
      <div className="pointer-events-none absolute inset-0 dot-grid opacity-[0.08]" />

      <div
        className={clsx(
          "scanline relative h-full w-full overflow-hidden bg-black sm:aspect-[9/16] sm:h-[calc(100dvh-28px)] sm:w-auto sm:max-w-[calc(100vw-36px)] sm:rounded-[30px] sm:stage-shadow"
        )}
        onClick={canPlay ? tracking.togglePlayback : undefined}
      >
        {canPlay ? (
          <video
            ref={videoRef}
            src={video.url}
            className="hide-native-video absolute inset-0 h-full w-full object-cover"
            playsInline
            muted={muted}
            preload={isActive ? "auto" : "metadata"}
            disablePictureInPicture
            controls={false}
            onError={() => setVideoError(true)}
            {...tracking.mediaHandlers}
          />
        ) : (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-5 px-8 text-center"
            style={{
              background: `radial-gradient(circle at 40% 25%, ${ambient[0]}33, transparent 45%), linear-gradient(145deg, ${ambient[1]}, #080a08)`,
            }}
          >
            <span className="grid h-16 w-16 place-items-center rounded-full border border-paper/15 bg-paper/[0.04] text-paper/45">
              {video.available ? <WifiOff className="h-6 w-6" /> : <Film className="h-6 w-6" />}
            </span>
            <div>
              <p className="font-display text-xl font-medium text-paper">
                Clip unavailable
              </p>
              <p className="mx-auto mt-2 max-w-xs text-xs leading-5 text-paper/45">
                No media file was found for this slot. The model records no
                playback evidence from a missing clip.
              </p>
            </div>
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/80" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/55 to-transparent" />

        <div className="pointer-events-none absolute left-5 top-24 z-20 sm:left-6 sm:top-6">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-[10px] font-semibold tracking-[0.22em] text-paper/70">
              CLIP {String(index + 1).padStart(2, "0")}
            </span>
            <span className="h-px w-6 bg-paper/25" />
            <span className="text-[10px] tracking-[0.16em] text-paper/40">
              {String(total).padStart(2, "0")}
            </span>
          </div>
        </div>

        <div className="pointer-events-none absolute right-5 top-24 z-20 hidden items-center gap-2 rounded-full border border-paper/10 bg-black/20 px-2.5 py-1.5 text-[9px] uppercase tracking-[0.16em] text-paper/45 backdrop-blur sm:flex sm:right-6 sm:top-6">
          <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-lime" />
          observing
        </div>

        {showCenterPlay ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              tracking.togglePlayback();
            }}
            className="absolute left-1/2 top-1/2 z-20 grid h-16 w-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-paper/20 bg-black/30 text-paper backdrop-blur-md transition hover:scale-105 hover:border-lime/50 hover:text-lime"
            aria-label="Play clip"
          >
            <CirclePlay className="h-7 w-7" />
          </button>
        ) : null}

        {tracking.ended ? (
          <div className="absolute left-1/2 top-1/2 z-20 w-[78%] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-paper/12 bg-black/55 p-5 text-center backdrop-blur-xl">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-lime">
              End of clip
            </p>
            <p className="mt-2 font-display text-lg font-medium text-paper">
              {isLast ? "That was the final clip." : "Keep the signal going."}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  tracking.replay();
                }}
                className="inline-flex items-center gap-2 rounded-full border border-paper/15 px-4 py-2 text-xs font-semibold text-paper/75 transition hover:border-paper/35 hover:text-paper"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Replay
              </button>
              {isLast ? (
                <button
                  type="button"
                  disabled={finishing}
                  onClick={(event) => {
                    event.stopPropagation();
                    onFinish();
                  }}
                  className="inline-flex items-center gap-2 rounded-full bg-lime px-4 py-2 text-xs font-bold text-ink transition hover:bg-paper disabled:opacity-50"
                >
                  {finishing ? "Freezing…" : "Finish & see prediction"}
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-paper/15 px-4 py-2 text-xs text-paper/55">
                  Scroll for next
                </span>
              )}
            </div>
          </div>
        ) : null}

        <div
          className="absolute bottom-[112px] right-4 z-30 sm:bottom-28 sm:right-5"
          onClick={(event) => event.stopPropagation()}
        >
          <InteractionControls
            reaction={tracking.reaction}
            replays={tracking.replays}
            isPlaying={tracking.isPlaying}
            ended={tracking.ended}
            muted={muted}
            onLike={tracking.like}
            onDislike={tracking.dislike}
            onReplay={tracking.replay}
            onTogglePlay={tracking.togglePlayback}
            onToggleMute={onToggleMute}
          />
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 p-5 pb-7 sm:p-6">
          <div className="pr-20">
            <div className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.2em] text-lime/90">
              <Sparkles className="h-3 w-3" />
              Live observation
            </div>
            <p className="mt-2 max-w-[17rem] font-display text-[17px] font-medium leading-snug tracking-[-0.02em] text-paper/90">
              {index === 0
                ? "Scroll naturally. The model learns from attention, not labels."
                : isLast
                  ? "Finish when you are ready. Predictions freeze at the next step."
                  : "Your attention is becoming evidence."}
            </p>
            {index === 0 ? (
              <p className="mt-2 text-[10px] uppercase tracking-[0.16em] text-paper/35">
                Swipe up / scroll down
              </p>
            ) : null}
          </div>

          <div className="mt-5 flex items-center gap-3">
            <div className="h-[2px] flex-1 overflow-hidden rounded-full bg-paper/15">
              <div
                className="h-full rounded-full bg-lime transition-[width] duration-200"
                style={{ width: `${Math.max(2, tracking.progress * 100)}%` }}
              />
            </div>
            <span className="font-mono text-[9px] tracking-[0.12em] text-paper/45">
              {Math.floor(tracking.progress * tracking.duration)}s /{" "}
              {Math.round(tracking.duration)}s
            </span>
          </div>
        </div>

      </div>
    </section>
  );
}
