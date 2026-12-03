import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import Brand from "./Brand";
import VideoCard from "./VideoCard";
import { api } from "../services/api";

export default function VideoFeed({
  session,
  initialIndex = 0,
  onFinish,
  onFinalEnded,
  finishing,
  error,
  onError,
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const scrollRef = useRef(null);
  const previousIndexRef = useRef(0);
  const lastChangeRef = useRef(
    typeof performance !== "undefined" ? performance.now() : 0
  );

  const videos = session.videos;
  const total = videos.length;
  const onLastClip = total > 0 && activeIndex === total - 1;

  const handleScroll = useCallback(() => {
    const container = scrollRef.current;
    if (!container) return;
    const index = Math.round(container.scrollTop / container.clientHeight);
    setActiveIndex((current) => {
      const next = Math.max(0, Math.min(videos.length - 1, index));
      return next === current ? current : next;
    });
  }, [videos.length]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container || !videos.length) return;
    const target = Math.max(0, Math.min(videos.length - 1, Number(initialIndex) || 0));
    container.scrollTop = target * container.clientHeight;
    setActiveIndex(target);
    previousIndexRef.current = target;
    lastChangeRef.current = performance.now();
    // The stored index is restored once when the feed mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const previous = previousIndexRef.current;
    if (previous === activeIndex) return;
    const current = videos[activeIndex];
    if (!current) return;
    const now = performance.now();
    const dwell = Math.max(0, now - lastChangeRef.current);
    previousIndexRef.current = activeIndex;
    lastChangeRef.current = now;
    api
      .sendEvent(session.id, current.id, "scroll", {
        from_index: previous,
        to_index: activeIndex,
        dwell_ms: Math.round(dwell),
        direction: activeIndex > previous ? "down" : "up",
      })
      .catch((err) => {
        if (err?.status !== 409) onError?.(err);
      });
  }, [activeIndex, onError, session.id, videos]);

  const toggleMute = useCallback(() => setMuted((value) => !value), []);

  return (
    <div className="relative h-dvh overflow-hidden bg-ink text-paper">
      <header className="pointer-events-none absolute inset-x-0 top-0 z-50 px-3 pt-3 sm:px-5 sm:pt-4">
        <div className="pointer-events-auto mx-auto flex max-w-[1500px] items-center gap-3 rounded-2xl border border-paper/10 bg-ink/55 px-3 py-2.5 shadow-[0_16px_60px_rgba(0,0,0,0.35)] backdrop-blur-2xl sm:gap-5 sm:px-4">
          <Brand compact to="/" className="shrink-0" />

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-paper/70">
                Video {Math.min(activeIndex + 1, total)} of {total}
              </span>
              <span className="hidden font-mono text-[9px] uppercase tracking-[0.14em] text-paper/30 sm:inline">
                Progress saved automatically
              </span>
            </div>
            <div className="mt-2 flex items-center gap-1">
              {videos.map((video, index) => (
                <span
                  key={video.id}
                  className={clsx(
                    "h-[3px] flex-1 rounded-full transition-all duration-500",
                    index < activeIndex
                      ? "bg-paper/55"
                      : index === activeIndex
                        ? "bg-lime shadow-[0_0_10px_rgba(216,255,99,0.55)]"
                        : "bg-paper/12"
                  )}
                />
              ))}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <span className="hidden items-center gap-2 rounded-full border border-paper/10 bg-paper/[0.03] px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-paper/45 sm:flex">
              <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-lime" />
              Recording
            </span>

            {onLastClip ? (
              <button
                type="button"
                onClick={onFinish}
                disabled={finishing}
                className="inline-flex items-center gap-1.5 rounded-full bg-lime px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.1em] text-ink transition hover:bg-paper disabled:opacity-50"
              >
                {finishing ? "Opening reveal" : "Finish experiment"}
                <ArrowRight className="h-3 w-3" />
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-paper/10 px-3 py-2 text-[9px] uppercase tracking-[0.12em] text-paper/35">
                <LockKeyhole className="h-3 w-3" />
                <span className="hidden sm:inline">Dashboard locked</span>
              </span>
            )}
          </div>
        </div>

        {error ? (
          <div className="pointer-events-auto mx-auto mt-2 max-w-xl rounded-xl border border-coral/25 bg-coral/[0.1] px-4 py-2.5 text-xs text-coral backdrop-blur-xl">
            {error}
          </div>
        ) : null}
      </header>

      {finishing ? (
        <div className="pointer-events-none fixed inset-x-0 top-20 z-40 flex justify-center">
          <span className="rounded-full border border-lime/25 bg-ink/80 px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-lime backdrop-blur">
            Closing the session · freezing the snapshot
          </span>
        </div>
      ) : null}

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="no-scrollbar h-dvh snap-y snap-mandatory overflow-y-scroll overscroll-y-contain"
      >
        {videos.map((video, index) => (
          <VideoCard
            key={video.id}
            video={video}
            index={index}
            total={videos.length}
            sessionId={session.id}
            isActive={index === activeIndex}
            isLast={index === videos.length - 1}
            muted={muted}
            onToggleMute={toggleMute}
            onError={onError}
            onFinish={onFinish}
            onEnded={
              index === videos.length - 1
                ? onFinalEnded
                : undefined
            }
            finishing={finishing}
          />
        ))}
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-24 bg-gradient-to-t from-ink/90 to-transparent" />
      <Link
        to="/"
        className="absolute bottom-4 left-1/2 z-40 -translate-x-1/2 rounded-full border border-paper/10 bg-ink/40 px-3 py-1.5 text-[9px] uppercase tracking-[0.18em] text-paper/35 backdrop-blur transition hover:border-paper/25 hover:text-paper/70 sm:hidden"
      >
        Behavioral AI
      </Link>
    </div>
  );
}
