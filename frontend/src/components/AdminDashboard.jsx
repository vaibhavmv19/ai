import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  Clock3,
  Copy,
  Download,
  Eye,
  LoaderCircle,
  LockKeyhole,
  MonitorPlay,
  Pause,
  Play,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  UserRound,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import clsx from "clsx";
import QRCode from "qrcode";
import Brand from "./Brand";
import PredictionCard from "./PredictionCard";
import { api, adminToken, setAdminToken } from "../services/api";
import { formatDateTime, formatDuration, formatPct } from "../utils/format";

const STATUS_META = {
  ACTIVE: {
    label: "Live",
    text: "text-lime",
    bg: "bg-lime/10",
    border: "border-lime/25",
    dot: "bg-lime",
  },
  PAUSED: {
    label: "Paused",
    text: "text-amber",
    bg: "bg-amber/10",
    border: "border-amber/25",
    dot: "bg-amber",
  },
  DRAFT: {
    label: "Draft",
    text: "text-sky",
    bg: "bg-sky/10",
    border: "border-sky/25",
    dot: "bg-sky",
  },
  CLOSED: {
    label: "Closed",
    text: "text-muted",
    bg: "bg-white/[0.04]",
    border: "border-white/15",
    dot: "bg-muted",
  },
};

function adminQuery() {
  const token = adminToken();
  return token ? `?token=${encodeURIComponent(token)}` : "";
}

const PARTICIPANT_STATUS = {
  NOT_STARTED: {
    label: "Not started",
    text: "text-muted",
    bg: "bg-white/[0.04]",
    border: "border-white/12",
  },
  IN_PROGRESS: {
    label: "Watching",
    text: "text-sky",
    bg: "bg-sky/10",
    border: "border-sky/25",
  },
  FINALIZING: {
    label: "Finalizing",
    text: "text-amber",
    bg: "bg-amber/10",
    border: "border-amber/25",
  },
  COMPLETED: {
    label: "Completed",
    text: "text-lime",
    bg: "bg-lime/10",
    border: "border-lime/25",
  },
  VERIFIED: {
    label: "Verified",
    text: "text-lime",
    bg: "bg-lime/10",
    border: "border-lime/25",
  },
};

function StatusPill({ status, label }) {
  const meta =
    STATUS_META[status] ||
    PARTICIPANT_STATUS[status] || {
      label: status || "—",
      text: "text-paper/50",
      bg: "bg-paper/[0.04]",
      border: "border-paper/12",
      dot: "bg-paper/30",
    };
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.13em]",
        meta.bg,
        meta.border,
        meta.text
      )}
    >
      <span className={clsx("h-1.5 w-1.5 rounded-full", meta.dot || "bg-current")} />
      {label || meta.label}
    </span>
  );
}

function StreamPill({ state }) {
  const config = {
    live: {
      label: "Live updates",
      icon: Wifi,
      className: "border-lime/25 bg-lime/[0.06] text-lime",
    },
    connecting: {
      label: "Connecting",
      icon: Radio,
      className: "border-sky/25 bg-sky/[0.06] text-sky",
    },
    polling: {
      label: "Polling fallback",
      icon: RefreshCw,
      className: "border-amber/25 bg-amber/[0.06] text-amber",
    },
    offline: {
      label: "Reconnecting",
      icon: WifiOff,
      className: "border-coral/25 bg-coral/[0.06] text-coral",
    },
  }[state] || {
    label: "Idle",
    icon: WifiOff,
    className: "border-paper/15 bg-paper/[0.03] text-muted",
  };
  const Icon = config.icon;
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.15em]",
        config.className
      )}
    >
      <Icon
        className={clsx(
          "h-3 w-3",
          (state === "connecting" || state === "polling") && "animate-pulse"
        )}
      />
      {config.label}
    </span>
  );
}

function Metric({ label, value, hint, icon: Icon, tone = "text-paper" }) {
  return (
    <div className="rounded-2xl border border-paper/10 bg-paper/[0.025] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[9px] uppercase tracking-[0.15em] text-paper/35">
          {label}
        </span>
        {Icon ? <Icon className={clsx("h-3.5 w-3.5", tone)} /> : null}
      </div>
      <p
        className={clsx(
          "mt-3 font-display text-[30px] font-medium leading-none tracking-[-0.05em]",
          tone
        )}
      >
        {value}
      </p>
      {hint ? (
        <p className="mt-1.5 truncate text-[9px] uppercase tracking-[0.1em] text-paper/28">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function QrPanel({
  snapshot,
  visible,
  onToggle,
  onCopy,
  copied,
  qrDataUrl,
  qrError,
  busy,
  onStart,
  invites = [],
  invite,
  inviteQr,
  inviteQrError,
  onGenerateInvite,
  generating,
}) {
  const experiment = snapshot?.experiment;
  const status = experiment?.status;
  const joinUrl = experiment?.join_url;
  // The big QR always targets the newest per-participant slot when one exists,
  // so scanning it never falls back to the shared round code.
  const activeUrl = invite?.join_url || joinUrl;
  const activeQr = invite && inviteQr ? inviteQr : qrDataUrl;
  const loopbackJoin = Boolean(
    activeUrl && /\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/)/i.test(activeUrl)
  );
  const meta = STATUS_META[status] || STATUS_META.DRAFT;

  return (
    <div className="relative overflow-hidden rounded-[1.6rem] border border-paper/12 bg-[#0d100c]/95 p-5">
      <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-lime/[0.08] blur-3xl" />
      <div className="relative">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.2em] text-paper/35">
              <QrCode className="h-3.5 w-3.5 text-lime" />
              Participant entry
            </div>
            <p className="mt-1.5 font-display text-2xl font-medium tracking-[-0.04em]">
              Scan to join
            </p>
            <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-lime/70">
              {invite ? "New participant QR" : "Shared round code"}
            </p>
          </div>
          <StatusPill status={status} />
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center xl:grid-cols-1">
          <div className="relative mx-auto w-full max-w-[260px]">
            {visible && activeQr ? (
              <div className="overflow-hidden rounded-2xl border border-paper/15 bg-white p-3 shadow-[0_16px_50px_rgba(0,0,0,0.35)]">
                <img
                  src={activeQr}
                  alt={
                    invite
                      ? `QR code for ${invite.display_name || "the next participant"}`
                      : `QR code for experiment ${experiment?.code || ""}`
                  }
                  className="aspect-square w-full"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={onToggle}
                className="grid aspect-square w-full place-items-center rounded-2xl border border-dashed border-paper/15 bg-paper/[0.02] text-paper/35 transition hover:border-lime/30 hover:text-lime"
              >
                <span className="flex flex-col items-center gap-3">
                  <QrCode className="h-9 w-9" />
                  <span className="text-[10px] uppercase tracking-[0.16em]">
                    {visible ? "Preparing QR" : "Show QR code"}
                  </span>
                </span>
              </button>
            )}
          </div>

          <div className="min-w-0 text-center sm:text-left xl:text-center">
            <p className="text-[9px] uppercase tracking-[0.18em] text-paper/30">
              {invite ? "Participant code" : "Join code"}
            </p>
            <p
              className={clsx(
                "mt-1 font-semibold text-paper",
                invite
                  ? "font-display text-[26px] leading-tight tracking-[-0.03em]"
                  : "font-mono text-[30px] tracking-[0.18em]"
              )}
            >
              {invite ? invite.display_name : experiment?.code || "—"}
            </p>
            {invite ? (
              <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.14em] text-paper/30">
                {invite.invite_token
                  ? `ref ${invite.invite_token.slice(0, 6)}`
                  : "one scan"}
                {" \u00b7 round "}
                {experiment?.code}
              </p>
            ) : null}
            {qrError ? (
              <p className="mt-2 text-[10px] leading-4 text-coral">{qrError}</p>
            ) : null}
            <p className="mt-3 break-all rounded-xl border border-paper/[0.08] bg-black/20 px-3 py-2 text-[10px] leading-4 text-paper/40">
              {activeUrl || "Generate a round to create a join link."}
            </p>
            {loopbackJoin ? (
              <p className="mt-2 rounded-xl border border-amber/20 bg-amber/[0.05] px-3 py-2 text-left text-[9px] leading-4 text-amber/75 sm:text-center xl:text-center">
                Phones cannot open 127.0.0.1. Reopen this console from your
                computer&apos;s LAN address (for example
                {" "}
                <span className="font-mono">http://192.168.1.20:8000/admin</span>
                ) or set <span className="font-mono">BEHAVIORAL_PUBLIC_URL</span>{" "}
                to the deployed domain.
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start xl:justify-center">
              <button
                type="button"
                onClick={onToggle}
                className="inline-flex items-center gap-1.5 rounded-full border border-paper/12 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.13em] text-paper/50 transition hover:border-paper/30 hover:text-paper"
              >
                {visible ? "Hide QR" : "Show QR"}
              </button>
              <button
                type="button"
                onClick={() => onCopy(activeUrl)}
                disabled={!activeUrl}
                className="inline-flex items-center gap-1.5 rounded-full border border-paper/12 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.13em] text-paper/50 transition hover:border-lime/30 hover:text-lime disabled:opacity-30"
              >
                {copied ? <CheckCircle2 className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied ? "Copied" : "Copy link"}
              </button>
              {activeUrl ? (
                <a
                  href={activeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-paper/12 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.13em] text-paper/50 transition hover:border-sky/30 hover:text-sky"
                >
                  <ArrowUpRight className="h-3 w-3" />
                  Open
                </a>
              ) : null}
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-2xl border border-paper/10 bg-black/20 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.18em] text-paper/40">
              <UserRound className="h-3.5 w-3.5 text-sky" />
              Per-participant QR
            </span>
            <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-paper/28">
              {invites.length} waiting
            </span>
          </div>

          {invite ? (
            <div className="mt-3">
              <p className="text-xs font-semibold text-paper/85">
                {invite.display_name}
                <span className="ml-2 font-normal text-paper/35">
                  shown in the QR above
                </span>
              </p>
              <p className="mt-1 break-all text-[9px] leading-4 text-paper/32">
                {invite.join_url}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onCopy(invite.join_url)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-paper/12 px-2.5 py-1 text-[8px] font-semibold uppercase tracking-[0.12em] text-paper/45 transition hover:border-lime/30 hover:text-lime"
                >
                  <Copy className="h-2.5 w-2.5" />
                  Copy invite
                </button>
                <a
                  href={invite.join_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-paper/12 px-2.5 py-1 text-[8px] font-semibold uppercase tracking-[0.12em] text-paper/45 transition hover:border-sky/30 hover:text-sky"
                >
                  <ArrowUpRight className="h-2.5 w-2.5" />
                  Open
                </a>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-[9px] leading-4 text-paper/32">
              Each code opens one pre-created slot, so every person gets their
              own QR instead of sharing the round code.
            </p>
          )}

          {inviteQrError ? (
            <p className="mt-2 text-[10px] leading-4 text-coral">{inviteQrError}</p>
          ) : null}

          <button
            type="button"
            onClick={onGenerateInvite}
            disabled={generating || status === "CLOSED"}
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-sky/25 bg-sky/[0.06] px-3 py-2.5 text-[9px] font-semibold uppercase tracking-[0.13em] text-sky transition hover:bg-sky/[0.12] disabled:opacity-35"
          >
            {generating ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            {generating ? "Creating slot" : "Generate next participant QR"}
          </button>
        </div>

        {status === "DRAFT" ? (
          <button
            type="button"
            onClick={onStart}
            disabled={busy}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-lime px-4 py-3 text-xs font-bold text-ink transition hover:bg-paper disabled:opacity-40"
          >
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Start this round
          </button>
        ) : null}

        <div className="mt-4 flex items-start gap-2 rounded-xl border border-paper/[0.07] bg-black/20 px-3 py-2.5">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lime/70" />
          <p className="text-[9px] leading-4 text-paper/32">
            One scan creates one anonymous slot. No account, name, camera or
            location. Participant data stays in the local database.
          </p>
        </div>
      </div>
    </div>
  );
}

function ParticipantRow({ row, onOpen }) {
  const progress = Math.round((row.progress_percent || 0) * 100);
  const completed = row.videos_completed || 0;
  return (
    <tr className="group border-b border-paper/[0.06] last:border-0">
      <td className="px-3 py-3">
        <div className="flex items-center gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-paper/10 bg-paper/[0.03] font-mono text-[9px] text-paper/55">
            {String(row.participant_number || 0).padStart(2, "0")}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-paper/80">
              {row.display_name}
            </p>
            <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-paper/25">
              {row.short_id}
            </p>
          </div>
        </div>
      </td>
      <td className="px-3 py-3">
        <div className="flex items-center gap-2">
          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-paper/10">
            <div
              className={clsx(
                "h-full rounded-full transition-all duration-500",
                row.result_ready ? "bg-lime" : "bg-sky"
              )}
              style={{ width: `${Math.max(2, progress)}%` }}
            />
          </div>
          <span className="font-mono text-[9px] text-paper/45">
            {row.videos_watched}/{row.total_videos}
          </span>
        </div>
        <p className="mt-1 text-[8px] uppercase tracking-[0.1em] text-paper/25">
          {completed} completed
        </p>
      </td>
      <td className="px-3 py-3">
        <span className="font-mono text-[10px] text-paper/60">
          {row.current_video_number || 0}/{row.total_videos}
        </span>
      </td>
      <td className="px-3 py-3">
        <StatusPill status={row.state} label={row.status_label} />
      </td>
      <td className="px-3 py-3 font-mono text-[10px] text-paper/55">
        {formatDuration(row.watch_seconds || 0, { compact: true })}
      </td>
      <td className="px-3 py-3">
        <div className="flex items-center gap-2 font-mono text-[9px] text-paper/40">
          <span className="inline-flex items-center gap-1">
            <ThumbsUp className="h-2.5 w-2.5 text-lime/60" />
            {row.likes || 0}
          </span>
          <span className="inline-flex items-center gap-1">
            <ThumbsDown className="h-2.5 w-2.5 text-coral/60" />
            {row.dislikes || 0}
          </span>
          <span className="inline-flex items-center gap-1">
            <RotateCcw className="h-2.5 w-2.5 text-sky/60" />
            {row.replays || 0}
          </span>
        </div>
      </td>
      <td className="px-3 py-3">
        {row.result_ready ? (
          <button
            type="button"
            onClick={() => onOpen(row.id)}
            className="inline-flex items-center gap-1 rounded-full border border-lime/25 bg-lime/[0.07] px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-lime transition hover:bg-lime hover:text-ink"
          >
            Ready
            <ChevronRight className="h-3 w-3" />
          </button>
        ) : (
          <span className="text-[9px] uppercase tracking-[0.12em] text-paper/25">
            Pending
          </span>
        )}
      </td>
    </tr>
  );
}

function ParticipantCard({ row, onOpen }) {
  const progress = Math.round((row.progress_percent || 0) * 100);
  return (
    <button
      type="button"
      onClick={() => row.result_ready && onOpen(row.id)}
      className={clsx(
        "w-full rounded-2xl border border-paper/10 bg-paper/[0.02] p-4 text-left transition",
        row.result_ready && "hover:border-lime/25 hover:bg-lime/[0.03]"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-paper/80">{row.display_name}</p>
          <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-paper/25">
            {row.short_id}
          </p>
        </div>
        <StatusPill status={row.state} label={row.status_label} />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper/10">
          <div
            className={clsx(
              "h-full rounded-full",
              row.result_ready ? "bg-lime" : "bg-sky"
            )}
            style={{ width: `${Math.max(2, progress)}%` }}
          />
        </div>
        <span className="font-mono text-[9px] text-paper/40">
          {row.videos_watched}/{row.total_videos}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[9px] text-paper/35">
        <span className="inline-flex items-center gap-1">
          <Clock3 className="h-3 w-3" />
          {formatDuration(row.watch_seconds || 0, { compact: true })}
        </span>
        <span className="inline-flex items-center gap-1">
          <Eye className="h-3 w-3" />
          clip {row.current_video_number || 0}/{row.total_videos}
        </span>
        <span className="inline-flex items-center gap-1">
          <ThumbsUp className="h-3 w-3 text-lime/60" />
          {row.likes || 0}
        </span>
        <span className="inline-flex items-center gap-1">
          <RotateCcw className="h-3 w-3 text-sky/60" />
          {row.replays || 0}
        </span>
        {row.result_ready ? (
          <span className="ml-auto inline-flex items-center gap-1 text-lime">
            View result <ChevronRight className="h-3 w-3" />
          </span>
        ) : null}
      </div>
    </button>
  );
}

function ResultModal({ participantId, onClose, experimentId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    api
      .getAdminParticipantResult(participantId)
      .then((payload) => {
        if (!cancelled) setData(payload);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || "Could not load this result.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [participantId]);

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm sm:p-6">
      <div className="relative my-4 w-full max-w-5xl rounded-[1.8rem] border border-paper/15 bg-[#0b0e0a] shadow-stage">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 rounded-t-[1.8rem] border-b border-paper/10 bg-[#0b0e0a]/95 px-5 py-4 backdrop-blur-xl sm:px-7">
          <div>
            <p className="text-[9px] uppercase tracking-[0.2em] text-lime">
              Frozen participant result
            </p>
            <h2 className="mt-1 font-display text-2xl font-medium tracking-[-0.04em]">
              {data?.participant?.display_name || "Participant result"}
            </h2>
            <p className="mt-1 text-[10px] text-paper/35">
              {data?.frozen_at
                ? `Frozen ${formatDateTime(data.frozen_at)}`
                : "Prediction snapshot"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to={`/present/${experimentId}?participant=${encodeURIComponent(participantId)}`}
              target="_blank"
              className="hidden items-center gap-1.5 rounded-full border border-paper/15 px-3 py-2 text-[9px] uppercase tracking-[0.12em] text-paper/55 transition hover:border-paper/30 hover:text-paper sm:inline-flex"
            >
              <MonitorPlay className="h-3.5 w-3.5" />
              Project
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="grid h-9 w-9 place-items-center rounded-full border border-paper/12 text-paper/45 transition hover:border-paper/30 hover:text-paper"
              aria-label="Close result"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="px-5 pb-8 pt-5 sm:px-7">
          {loading ? (
            <div className="grid place-items-center py-20 text-paper/40">
              <LoaderCircle className="h-6 w-6 animate-spin text-lime" />
              <p className="mt-3 text-[10px] uppercase tracking-[0.16em]">
                Opening frozen snapshot
              </p>
            </div>
          ) : error ? (
            <p className="rounded-2xl border border-coral/25 bg-coral/[0.06] px-4 py-3 text-sm text-coral">
              {error}
            </p>
          ) : data ? (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                {[
                  ["Watched", `${data.dashboard?.videos_watched ?? 0}/15`],
                  ["Watch time", formatDuration(data.dashboard?.total_watch_seconds || 0, { compact: true })],
                  ["Completion", formatPct(data.dashboard?.completion_rate || 0)],
                  ["Likes", data.dashboard?.likes ?? 0],
                  ["Dislikes", data.dashboard?.dislikes ?? 0],
                  ["Replays", data.dashboard?.replays ?? 0],
                  ["Pauses", data.dashboard?.pause_events ?? 0],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="rounded-xl border border-paper/[0.08] bg-paper/[0.02] px-3 py-2.5"
                  >
                    <p className="text-[8px] uppercase tracking-[0.12em] text-paper/28">
                      {label}
                    </p>
                    <p className="mt-1.5 font-display text-lg font-medium text-paper">
                      {value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                {(data.pairs || []).map((pair, index) => (
                  <PredictionCard key={pair.pair_key} pair={pair} index={index} />
                ))}
              </div>

              {data.verification ? (
                <div className="mt-4 rounded-2xl border border-lime/20 bg-lime/[0.04] px-4 py-3">
                  <p className="text-[9px] uppercase tracking-[0.16em] text-lime/70">
                    Prediction vs actual
                  </p>
                  <p className="mt-1 text-sm text-paper/70">
                    {data.verification.headline}
                  </p>
                  <p className="mt-1 text-[10px] leading-4 text-paper/35">
                    {data.verification.note}
                  </p>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ResetModal({ experiment, onClose, onConfirm, busy }) {
  const [text, setText] = useState("");
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-[1.6rem] border border-coral/25 bg-[#0d100c] p-6">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-full border border-coral/30 bg-coral/10 text-coral">
            <Trash2 className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[9px] uppercase tracking-[0.18em] text-coral/70">
              Destructive action
            </p>
            <h2 className="font-display text-xl font-medium">Reset this round?</h2>
          </div>
        </div>
        <p className="mt-4 text-xs leading-5 text-paper/48">
          This permanently deletes every participant, interaction and frozen
          prediction in <span className="text-paper/80">{experiment?.code}</span>.
          The QR code stays valid and the round reopens empty. This cannot be
          undone.
        </p>
        <p className="mt-4 text-[9px] uppercase tracking-[0.14em] text-paper/30">
          Type RESET to confirm
        </p>
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="RESET"
          className="mt-2 w-full rounded-xl border border-paper/15 bg-ink px-3.5 py-2.5 font-mono text-sm tracking-[0.18em] text-paper outline-none transition focus:border-coral/50"
        />
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-paper/15 px-4 py-2.5 text-xs font-semibold text-paper/60 transition hover:border-paper/30 hover:text-paper"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={text !== "RESET" || busy}
            onClick={onConfirm}
            className="flex-1 rounded-xl bg-coral px-4 py-2.5 text-xs font-bold text-ink transition hover:bg-paper disabled:cursor-not-allowed disabled:opacity-30"
          >
            {busy ? "Resetting…" : "Reset round"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const [experiments, setExperiments] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [needsKey, setNeedsKey] = useState(false);
  const [keyDraft, setKeyDraft] = useState("");
  const [streamState, setStreamState] = useState("connecting");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [qrVisible, setQrVisible] = useState(true);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [qrError, setQrError] = useState("");
  const [invite, setInvite] = useState(null);
  const [inviteQr, setInviteQr] = useState("");
  const [inviteQrError, setInviteQrError] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");
  const [resultParticipantId, setResultParticipantId] = useState(null);
  const [showReset, setShowReset] = useState(false);
  const completedRef = useRef(0);
  const toastTimerRef = useRef(null);
  const pendingInviteRef = useRef(null);

  const showToast = useCallback((message) => {
    setToast(message);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(""), 3800);
  }, []);

  // A public deployment sets ADMIN_TOKEN; accept it from ?key= once, then keep
  // it in local storage so the URL stays clean.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const key = params.get("key");
    if (!key) return;
    setAdminToken(key.trim());
    params.delete("key");
    const query = params.toString();
    window.history.replaceState(
      {},
      "",
      `${window.location.pathname}${query ? `?${query}` : ""}`
    );
  }, []);

  const loadExperiments = useCallback(async () => {
    const payload = await api.getAdminExperiments();
    setExperiments(payload.experiments || []);
    setSelectedId((current) => {
      if (current) return current;
      return payload.active_experiment?.id || payload.experiments?.[0]?.id || null;
    });
  }, []);

  const loadSnapshot = useCallback(async (experimentId) => {
    if (!experimentId) return null;
    const payload = await api.getAdminExperiment(experimentId);
    setSnapshot(payload);
    setLastUpdated(new Date());
    return payload;
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loadExperiments()
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 401) setNeedsKey(true);
        else setError(err?.message || "Could not reach the admin API.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadExperiments]);

  useEffect(() => {
    if (!selectedId) return undefined;
    let cancelled = false;
    setLoading(true);
    setQrDataUrl("");
    setQrError("");
    setInvite(null);
    completedRef.current = 0;
    loadSnapshot(selectedId)
      .then((payload) => {
        if (cancelled || !payload) return;
        completedRef.current = payload.counts?.completed || 0;
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 401) setNeedsKey(true);
        else setError(err?.message || "Could not load this round.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadSnapshot, selectedId]);

  // WebSocket live stream with a polling reconciliation fallback.
  useEffect(() => {
    if (!selectedId) return undefined;
    let socket;
    let reconnectTimer;
    let pollTimer;
    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      setStreamState("connecting");
      const configured = import.meta.env.VITE_API_BASE;
      let url;
      if (configured) {
        const parsed = new URL(configured, window.location.href);
        parsed.protocol = parsed.protocol === "https:" ? "wss:" : "ws:";
        url = `${parsed.origin}/ws/admin/experiments/${selectedId}${adminQuery()}`;
      } else {
        const protocol = window.location.protocol === "https:" ? "wss" : "ws";
        url = `${protocol}://${window.location.host}/ws/admin/experiments/${selectedId}${adminQuery()}`;
      }
      socket = new WebSocket(url);
      socket.onopen = () => setStreamState("live");
      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload?.error) return;
          setSnapshot(payload);
          setLastUpdated(new Date());
          const completed = payload.counts?.completed || 0;
          if (completed > completedRef.current) {
            const newest = [...(payload.participants || [])]
              .filter((row) => row.result_ready)
              .sort((a, b) =>
                String(b.completed_at || "").localeCompare(String(a.completed_at || ""))
              )[0];
            showToast(
              newest
                ? `${newest.display_name}'s frozen result is ready.`
                : "A new participant result is ready."
            );
          }
          completedRef.current = completed;
        } catch {
          /* ignore malformed stream frames */
        }
      };
      socket.onclose = () => {
        if (cancelled) return;
        setStreamState("polling");
        reconnectTimer = window.setTimeout(connect, 3500);
      };
      socket.onerror = () => {
        if (!cancelled) setStreamState("offline");
        socket.close();
      };
    };

    connect();
    pollTimer = window.setInterval(() => {
      if (document.hidden) return;
      loadSnapshot(selectedId)
        .then((payload) => {
          if (!payload || cancelled) return;
          const completed = payload.counts?.completed || 0;
          if (completed > completedRef.current) {
            showToast("A new participant result is ready.");
          }
          completedRef.current = completed;
          setStreamState((current) => (current === "live" ? current : "polling"));
        })
        .catch(() => {
          if (!cancelled) setStreamState("offline");
        });
    }, 4000);

    return () => {
      cancelled = true;
      window.clearTimeout(reconnectTimer);
      window.clearInterval(pollTimer);
      if (socket) socket.close();
    };
  }, [loadSnapshot, selectedId, showToast]);

  useEffect(() => {
    const url = snapshot?.experiment?.join_url;
    if (!url || !qrVisible) {
      setQrDataUrl("");
      return undefined;
    }
    let cancelled = false;
    setQrError("");
    QRCode.toDataURL(url, {
      width: 720,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#0b100a", light: "#ffffff" },
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrError("Could not render the QR code. Use the join link.");
      });
    return () => {
      cancelled = true;
    };
  }, [qrVisible, snapshot?.experiment?.join_url]);

  // Render the QR for the most recently generated participant invite.
  useEffect(() => {
    if (!invite?.join_url) {
      setInviteQr("");
      return undefined;
    }
    let cancelled = false;
    setInviteQrError("");
    QRCode.toDataURL(invite.join_url, {
      width: 480,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#0b100a", light: "#ffffff" },
    })
      .then((dataUrl) => {
        if (!cancelled) setInviteQr(dataUrl);
      })
      .catch(() => {
        if (!cancelled)
          setInviteQrError("Could not render this QR. Use the invite link.");
      });
    return () => {
      cancelled = true;
    };
  }, [invite?.join_url]);

  // Keep the entry QR on a real participant slot instead of the shared round
  // code: adopt the newest waiting invite, and advance once it is scanned.
  useEffect(() => {
    const waiting = snapshot?.invites || [];
    const currentId = invite?.participant_id;
    if (!waiting.length) {
      // A slot that was scanned (or started) is no longer offered to anyone.
      if (currentId && pendingInviteRef.current !== currentId) setInvite(null);
      return;
    }
    if (currentId && pendingInviteRef.current === currentId) {
      // Keep a freshly generated invite until a snapshot confirms it exists.
      if (waiting.some((item) => item.participant_id === currentId)) {
        pendingInviteRef.current = null;
      } else {
        return;
      }
    }
    if (
      currentId &&
      waiting.some((item) => item.participant_id === currentId)
    ) {
      return;
    }
    setInvite(waiting[waiting.length - 1]);
  }, [snapshot?.invites, invite]);

  useEffect(() => {
    return () => window.clearTimeout(toastTimerRef.current);
  }, []);

  const counts = snapshot?.counts || {
    joined: 0,
    not_started: 0,
    watching: 0,
    completed: 0,
    verified: 0,
  };
  const participants = useMemo(
    () =>
      [...(snapshot?.participants || [])].sort(
        (a, b) => (a.participant_number || 0) - (b.participant_number || 0)
      ),
    [snapshot]
  );
  const experiment = snapshot?.experiment;
  const selectedSummary = experiments.find((item) => item.id === selectedId);

  async function runAction(name, action, message) {
    if (busy) return;
    setBusy(name);
    setError("");
    try {
      const payload = await action();
      if (payload?.participants) {
        setSnapshot(payload);
        completedRef.current = payload.counts?.completed || 0;
        setLastUpdated(new Date());
      }
      await loadExperiments().catch(() => {});
      if (message) showToast(message);
      return payload;
    } catch (err) {
      if (err?.status === 401) setNeedsKey(true);
      else setError(err?.message || "The action could not be completed.");
      return null;
    } finally {
      setBusy("");
    }
  }

  async function createRound() {
    const created = await runAction(
      "create",
      () => api.createAdminExperiment(),
      "New round created. Start it when the room is ready."
    );
    if (created?.id) {
      setSelectedId(created.id);
    }
  }

  async function startRound() {
    if (!experiment) return;
    await runAction(
      "start",
      () => api.startAdminExperiment(experiment.id),
      "Round is live and accepting participants."
    );
  }

  async function pauseRound() {
    if (!experiment) return;
    await runAction(
      "pause",
      () => api.pauseAdminExperiment(experiment.id),
      "Round paused. Existing sessions are safe."
    );
  }

  async function closeRound() {
    if (!experiment) return;
    const confirmed = window.confirm(
      "Close this round? New participants cannot join, but completed results stay available."
    );
    if (!confirmed) return;
    await runAction(
      "close",
      () => api.closeAdminExperiment(experiment.id),
      "Round closed to new participants."
    );
  }

  async function resetRound() {
    if (!experiment) return;
    const payload = await runAction(
      "reset",
      () => api.resetAdminExperiment(experiment.id),
      "Round reset. All participant data was removed."
    );
    if (payload) setShowReset(false);
  }

  async function generateInvite() {
    if (!experiment || busy) return;
    const payload = await runAction(
      "invite",
      () => api.createParticipantInvite(experiment.id),
      "New participant QR created."
    );
    if (payload?.join_url) {
      pendingInviteRef.current = payload.participant_id;
      setInvite(payload);
    }
  }

  async function copyJoinLink(
    explicitUrl = snapshot?.experiment?.join_url,
  ) {
    const url = explicitUrl;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this join link", url);
    }
  }

  const totalCompleted = counts.completed || 0;
  const progressPct = counts.joined
    ? Math.round((totalCompleted / counts.joined) * 100)
    : 0;

  if (needsKey) {
    return (
      <div className="grain grid min-h-dvh place-items-center bg-ink px-5 text-paper">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!keyDraft.trim()) return;
            setAdminToken(keyDraft.trim());
            window.location.reload();
          }}
          className="w-full max-w-md rounded-[1.8rem] border border-paper/12 bg-[#0d100c] p-7"
        >
          <Brand />
          <h1 className="mt-7 font-display text-3xl font-medium tracking-[-0.04em]">
            Organizer key
          </h1>
          <p className="mt-2 text-xs leading-5 text-paper/45">
            This deployment is public, so the control room is locked. Enter the
            key configured as <span className="font-mono text-paper/70">ADMIN_TOKEN</span>.
          </p>
          <input
            type="password"
            value={keyDraft}
            onChange={(event) => setKeyDraft(event.target.value)}
            placeholder="Organizer key"
            autoFocus
            className="mt-5 w-full rounded-xl border border-paper/15 bg-ink px-3.5 py-2.5 text-sm text-paper outline-none transition focus:border-lime/50"
          />
          <button
            type="submit"
            className="mt-4 w-full rounded-xl bg-lime px-4 py-3 text-xs font-bold uppercase tracking-[0.12em] text-ink transition hover:bg-paper"
          >
            Unlock control room
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="grain relative min-h-dvh overflow-hidden bg-ink text-paper">
      <div className="pointer-events-none absolute inset-0 grid-lines opacity-20" />
      <div className="ambient-orb left-[-12%] top-[-10%] h-[460px] w-[460px] bg-lime" />
      <div className="ambient-orb bottom-[-18%] right-[-10%] h-[460px] w-[460px] bg-sky" />

      <header className="relative z-10 mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-7 lg:px-10">
        <div className="flex items-center gap-4">
          <Brand />
          <span className="hidden h-5 w-px bg-paper/15 sm:block" />
          <span className="hidden items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.2em] text-paper/35 sm:flex">
            <CircleDot className="h-3 w-3 text-lime" />
            Organizer control room
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StreamPill state={streamState} />
          {lastUpdated ? (
            <span className="hidden text-[9px] uppercase tracking-[0.13em] text-paper/25 md:inline">
              Updated {formatDateTime(lastUpdated)}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => {
              selectedId && loadSnapshot(selectedId).catch(() => {});
              loadExperiments().catch(() => {});
            }}
            className="grid h-8 w-8 place-items-center rounded-full border border-paper/12 text-paper/40 transition hover:border-paper/30 hover:text-paper"
            aria-label="Refresh dashboard"
          >
            <RefreshCw className={clsx("h-3.5 w-3.5", loading && "animate-spin")} />
          </button>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-[1600px] px-4 pb-16 sm:px-7 lg:px-10">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-paper/10 pb-5">
          <div>
            <div className="inline-flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.2em] text-lime">
              <Activity className="h-3.5 w-3.5" />
              Multi-participant live study
            </div>
            <h1 className="mt-2 font-display text-[clamp(2.2rem,4.5vw,4.2rem)] font-medium leading-[0.95] tracking-[-0.055em]">
              The room,
              <span className="text-gradient-lime"> in real time.</span>
            </h1>
            <p className="mt-2 max-w-2xl text-xs leading-5 text-paper/40 sm:text-sm sm:leading-6">
              Project the QR code, watch every independent session progress, and
              open frozen results the moment a participant finishes. No
              participant can see another participant&apos;s data.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={createRound}
              disabled={Boolean(busy)}
              className="inline-flex items-center gap-2 rounded-full border border-paper/15 px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.13em] text-paper/60 transition hover:border-lime/30 hover:text-lime disabled:opacity-40"
            >
              {busy === "create" ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              New round
            </button>
            {experiment ? (
              <>
                {experiment.status === "ACTIVE" ? (
                  <button
                    type="button"
                    onClick={pauseRound}
                    disabled={Boolean(busy)}
                    className="inline-flex items-center gap-2 rounded-full border border-amber/25 bg-amber/[0.06] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.13em] text-amber transition hover:bg-amber/[0.12] disabled:opacity-40"
                  >
                    <Pause className="h-3.5 w-3.5" />
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startRound}
                    disabled={Boolean(busy) || experiment.status === "CLOSED"}
                    className="inline-flex items-center gap-2 rounded-full bg-lime px-4 py-2.5 text-[10px] font-bold uppercase tracking-[0.13em] text-ink transition hover:bg-paper disabled:opacity-40"
                  >
                    {busy === "start" ? (
                      <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    {experiment.status === "PAUSED" ? "Resume" : "Start"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeRound}
                  disabled={Boolean(busy) || experiment.status === "CLOSED"}
                  className="inline-flex items-center gap-2 rounded-full border border-paper/12 px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.13em] text-paper/45 transition hover:border-coral/30 hover:text-coral disabled:opacity-30"
                >
                  <Square className="h-3 w-3" />
                  Close
                </button>
                <Link
                  to={`/present/${experiment.id}`}
                  target="_blank"
                  className="inline-flex items-center gap-2 rounded-full bg-paper px-4 py-2.5 text-[10px] font-bold uppercase tracking-[0.13em] text-ink transition hover:bg-lime"
                >
                  <MonitorPlay className="h-3.5 w-3.5" />
                  Project results
                </Link>
              </>
            ) : null}
          </div>
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-coral/25 bg-coral/[0.07] px-4 py-3 text-xs text-coral">
            {error}
          </div>
        ) : null}

        {loading && !snapshot ? (
          <div className="mt-10 grid place-items-center rounded-3xl border border-paper/10 bg-paper/[0.02] py-24">
            <LoaderCircle className="h-7 w-7 animate-spin text-lime" />
            <p className="mt-3 text-[10px] uppercase tracking-[0.18em] text-paper/35">
              Loading the control room
            </p>
          </div>
        ) : !experiment ? (
          <div className="mt-10 rounded-3xl border border-paper/12 bg-paper/[0.025] p-10 text-center">
            <QrCode className="mx-auto h-8 w-8 text-paper/25" />
            <h2 className="mt-4 font-display text-2xl font-medium">
              No experiment round yet.
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-paper/40">
              Create a round, start it, and project the QR code for the room.
            </p>
            <button
              type="button"
              onClick={createRound}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-lime px-5 py-3 text-xs font-bold text-ink transition hover:bg-paper"
            >
              <Plus className="h-4 w-4" />
              Create the first round
            </button>
          </div>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 rounded-full border border-paper/10 bg-paper/[0.025] px-2 py-1.5">
                <span className="pl-1 text-[8px] uppercase tracking-[0.14em] text-paper/28">
                  Round
                </span>
                <select
                  value={selectedId || ""}
                  onChange={(event) => setSelectedId(Number(event.target.value))}
                  className="rounded-full border border-paper/10 bg-[#10140f] px-2.5 py-1 text-[10px] font-semibold text-paper/75 outline-none"
                >
                  {experiments.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} · {item.status}
                    </option>
                  ))}
                </select>
              </div>
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-paper/28">
                {experiment.title}
              </span>
              {experiment.accepting_participants ? (
                <span className="inline-flex items-center gap-1.5 text-[9px] uppercase tracking-[0.13em] text-lime/70">
                  <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-lime" />
                  Accepting joins
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[9px] uppercase tracking-[0.13em] text-amber/70">
                  <LockKeyhole className="h-3 w-3" />
                  Joins closed
                </span>
              )}
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <a
                  href={api.adminExportUrl(experiment.id)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-paper/12 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.13em] text-paper/45 transition hover:border-sky/30 hover:text-sky"
                >
                  <Download className="h-3 w-3" />
                  Export CSV
                </a>
                <Link
                  to={`/present/${experiment.id}?mode=aggregate`}
                  target="_blank"
                  className="inline-flex items-center gap-1.5 rounded-full border border-paper/12 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.13em] text-paper/45 transition hover:border-lime/30 hover:text-lime"
                >
                  <BarChart3 className="h-3 w-3" />
                  Aggregate
                </Link>
                <button
                  type="button"
                  onClick={() => setShowReset(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-paper/12 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.13em] text-paper/30 transition hover:border-coral/30 hover:text-coral"
                >
                  <Trash2 className="h-3 w-3" />
                  Reset
                </button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <Metric
                label="Joined"
                value={counts.joined}
                hint="anonymous slots"
                icon={Users}
                tone="text-paper"
              />
              <Metric
                label="Watching"
                value={counts.watching}
                hint="currently in a reel"
                icon={Eye}
                tone="text-sky"
              />
              <Metric
                label="Completed"
                value={counts.completed}
                hint={`${progressPct}% of joined`}
                icon={CheckCircle2}
                tone="text-lime"
              />
              <Metric
                label="Yet to start"
                value={counts.not_started}
                hint={`${counts.verified} verified`}
                icon={Clock3}
                tone="text-amber"
              />
            </div>

            <div className="mt-5 grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
              <div className="space-y-4">
                <QrPanel
                  snapshot={snapshot}
                  visible={qrVisible}
                  onToggle={() => setQrVisible((value) => !value)}
                  onCopy={copyJoinLink}
                  copied={copied}
                  qrDataUrl={qrDataUrl}
                  qrError={qrError}
                  busy={busy === "start"}
                  onStart={startRound}
                  invites={snapshot?.invites || []}
                  invite={invite}
                  inviteQr={inviteQr}
                  inviteQrError={inviteQrError}
                  onGenerateInvite={generateInvite}
                  generating={busy === "invite"}
                  onCopy={copyJoinLink}
                />

                <div className="rounded-[1.4rem] border border-paper/10 bg-paper/[0.025] p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[9px] uppercase tracking-[0.18em] text-paper/30">
                        Round health
                      </p>
                      <p className="mt-1 font-display text-xl font-medium">
                        {counts.joined ? formatPct(progressPct / 100) : "—"}
                      </p>
                    </div>
                    <span className="grid h-10 w-10 place-items-center rounded-full border border-sky/20 bg-sky/[0.06] text-sky">
                      <BarChart3 className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-paper/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky/70 to-lime transition-all duration-700"
                      style={{ width: `${Math.max(2, progressPct)}%` }}
                    />
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                    {[
                      ["Watching", counts.watching, "text-sky"],
                      ["Ready", counts.completed, "text-lime"],
                      ["Pending", Math.max(0, counts.joined - counts.completed), "text-amber"],
                    ].map(([label, value, tone]) => (
                      <div
                        key={label}
                        className="rounded-xl border border-paper/[0.07] bg-black/15 px-2 py-2.5"
                      >
                        <p className={clsx("font-display text-xl font-medium", tone)}>
                          {value}
                        </p>
                        <p className="text-[8px] uppercase tracking-[0.12em] text-paper/25">
                          {label}
                        </p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-[9px] leading-4 text-paper/25">
                    Reports aggregate completed participants only. Individual
                    predictions are never mixed across sessions.
                  </p>
                </div>
              </div>
            </div>
          </>
        )}

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-paper/10 pt-4 text-[9px] uppercase tracking-[0.14em] text-paper/25">
          <span>
            Behavioral AI · {selectedSummary?.code || "—"} · {selectedSummary?.title || "Live study"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3 w-3" />
            Local SQLite · no account · no cloud
          </span>
        </footer>
      </main>

      {resultParticipantId ? (
        <ResultModal
          participantId={resultParticipantId}
          experimentId={experiment?.id}
          onClose={() => setResultParticipantId(null)}
        />
      ) : null}

      {showReset && experiment ? (
        <ResetModal
          experiment={experiment}
          onClose={() => setShowReset(false)}
          onConfirm={resetRound}
          busy={busy === "reset"}
        />
      ) : null}

      {toast ? (
        <div className="fixed bottom-5 right-5 z-[90] flex max-w-sm items-center gap-3 rounded-2xl border border-lime/25 bg-[#0d100c] px-4 py-3 text-xs text-paper/75 shadow-stage">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-lime" />
          {toast}
          <button
            type="button"
            onClick={() => setToast("")}
            className="ml-2 text-paper/30 transition hover:text-paper"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
