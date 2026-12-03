import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../services/api";

export function useVideoTracking({
  sessionId,
  video,
  orderIndex,
  isActive,
  videoRef,
  enabled = true,
  onSignal,
  onError,
  onEnded,
}) {
  const [reaction, setReaction] = useState("none");
  const [replays, setReplays] = useState(0);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(video.duration_seconds || 8);
  const [isPlaying, setIsPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [hasPlayed, setHasPlayed] = useState(false);

  const activeRef = useRef(false);
  const pendingRef = useRef(0);
  const lastTickRef = useRef(null);
  const pauseStartRef = useRef(null);
  const endedRef = useRef(false);
  const reactionRef = useRef("none");
  const replayRef = useRef(0);
  const durationRef = useRef(video.duration_seconds || 8);
  const signalRef = useRef(onSignal);
  const errorRef = useRef(onError);
  const endedCallbackRef = useRef(onEnded);

  useEffect(() => {
    signalRef.current = onSignal;
  }, [onSignal]);

  useEffect(() => {
    errorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    endedCallbackRef.current = onEnded;
  }, [onEnded]);

  const send = useCallback(
    async (eventType, payload = {}) => {
      if (!enabled) return;
      try {
        await api.sendEvent(sessionId, video.id, eventType, payload);
        signalRef.current?.(eventType);
      } catch (error) {
        if (error?.status === 409) return;
        errorRef.current?.(error);
      }
    },
    [enabled, sessionId, video.id]
  );

  const flush = useCallback(() => {
    const delta = pendingRef.current;
    if (delta < 0.12) return;
    pendingRef.current = 0;
    const element = videoRef.current;
    send("heartbeat", {
      watched_delta: Number(delta.toFixed(3)),
      position: Number((element?.currentTime || 0).toFixed(3)),
      playing: true,
      visible: true,
    });
  }, [send, videoRef]);

  useEffect(() => {
    if (!enabled) return;
    activeRef.current = isActive;
    const element = videoRef.current;
    if (isActive) {
      const reportedDuration = durationRef.current || video.duration_seconds || 8;
      send("view", {
        order_index: orderIndex,
        duration: Number(reportedDuration.toFixed(3)),
      });
      lastTickRef.current = null;
      if (element && !endedRef.current) {
        element.play().catch(() => {
          // Autoplay can be blocked; the participant can tap the stage.
        });
      }
    } else {
      pauseStartRef.current = null;
      lastTickRef.current = null;
      flush();
      if (element) element.pause();
    }
  }, [enabled, isActive, orderIndex, send, flush, video.duration_seconds, videoRef]);

  useEffect(() => {
    if (!enabled || !isActive) return undefined;
    const tick = () => {
      const element = videoRef.current;
      if (!element || element.paused || element.ended || document.hidden) {
        lastTickRef.current = null;
        return;
      }
      const now = performance.now();
      if (lastTickRef.current == null) {
        lastTickRef.current = now;
        return;
      }
      const delta = Math.min(2, (now - lastTickRef.current) / 1000);
      lastTickRef.current = now;
      pendingRef.current += delta;
      if (pendingRef.current >= 1.8) flush();
    };
    const timer = window.setInterval(tick, 400);
    return () => {
      window.clearInterval(timer);
      flush();
    };
  }, [enabled, isActive, flush, videoRef]);

  useEffect(() => {
    if (!enabled) return undefined;
    const handleFlush = () => flush();
    const handleVisibility = () => {
      if (document.hidden) {
        flush();
        lastTickRef.current = null;
        videoRef.current?.pause();
      }
    };
    window.addEventListener("behavioral-ai:flush", handleFlush);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("behavioral-ai:flush", handleFlush);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [enabled, flush, videoRef]);

  useEffect(() => {
    return () => {
      activeRef.current = false;
      flush();
    };
  }, [flush]);

  const handlePlay = useCallback(() => {
    if (!activeRef.current) return;
    setIsPlaying(true);
    setHasPlayed(true);
    lastTickRef.current = performance.now();
    if (pauseStartRef.current != null) {
      const pauseSeconds = (performance.now() - pauseStartRef.current) / 1000;
      pauseStartRef.current = null;
      send("resume", {
        pause_seconds: Number(pauseSeconds.toFixed(3)),
        position: Number((videoRef.current?.currentTime || 0).toFixed(3)),
      });
    }
  }, [send, videoRef]);

  const handlePause = useCallback(() => {
    setIsPlaying(false);
    lastTickRef.current = null;
    const element = videoRef.current;
    if (element?.ended) return;
    flush();
    if (activeRef.current && !endedRef.current) {
      pauseStartRef.current = performance.now();
      send("pause", {
        position: Number((element?.currentTime || 0).toFixed(3)),
      });
    }
  }, [flush, send, videoRef]);

  const handleEnded = useCallback(() => {
    flush();
    endedRef.current = true;
    pauseStartRef.current = null;
    lastTickRef.current = null;
    setIsPlaying(false);
    setEnded(true);
    setProgress(1);
    send("ended", {
      position: Number(durationRef.current.toFixed(3)),
    }).finally(() => {
      endedCallbackRef.current?.();
    });
  }, [flush, send]);

  const handleLoadedMetadata = useCallback(() => {
    const element = videoRef.current;
    if (!element) return;
    const nextDuration = Number(element.duration);
    if (Number.isFinite(nextDuration) && nextDuration > 0) {
      durationRef.current = nextDuration;
      setDuration(nextDuration);
      if (activeRef.current) {
        send("video_meta", { duration: Number(nextDuration.toFixed(3)) });
      }
    }
  }, [send, videoRef]);

  const handleTimeUpdate = useCallback(() => {
    const element = videoRef.current;
    if (!element) return;
    const total = Number(element.duration) || durationRef.current || 1;
    setProgress(Math.min(1, Math.max(0, element.currentTime / total)));
  }, [videoRef]);

  const handleCanPlay = useCallback(() => {
    if (activeRef.current && !endedRef.current) {
      videoRef.current?.play().catch(() => {});
    }
  }, [videoRef]);

  const togglePlayback = useCallback(() => {
    const element = videoRef.current;
    if (!element) return;
    if (endedRef.current || element.ended) {
      element.currentTime = 0;
      endedRef.current = false;
      setEnded(false);
      element.play().catch(() => {});
      return;
    }
    if (element.paused) {
      element.play().catch(() => {});
    } else {
      element.pause();
    }
  }, [videoRef]);

  const replay = useCallback(() => {
    const element = videoRef.current;
    replayRef.current += 1;
    setReplays(replayRef.current);
    send("replay", { count: replayRef.current });
    endedRef.current = false;
    setEnded(false);
    setProgress(0);
    if (element) {
      element.currentTime = 0;
      element.play().catch(() => {});
    }
  }, [send, videoRef]);

  const setReactionValue = useCallback(
    (value) => {
      const next = reactionRef.current === value ? "none" : value;
      reactionRef.current = next;
      setReaction(next);
      send("reaction", { value: next });
    },
    [send]
  );

  return {
    reaction,
    replays,
    progress,
    duration,
    isPlaying,
    ended,
    hasPlayed,
    like: () => setReactionValue("like"),
    dislike: () => setReactionValue("dislike"),
    replay,
    togglePlayback,
    mediaHandlers: {
      onPlay: handlePlay,
      onPause: handlePause,
      onEnded: handleEnded,
      onLoadedMetadata: handleLoadedMetadata,
      onTimeUpdate: handleTimeUpdate,
      onCanPlay: handleCanPlay,
    },
  };
}
