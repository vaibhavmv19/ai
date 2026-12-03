import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  BrainCircuit,
  CheckCircle2,
  CircleDot,
  Clock3,
  Eye,
  Fingerprint,
  Info,
  LockKeyhole,
  MousePointerClick,
  Pause,
  RotateCcw,
  ScanEye,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import clsx from "clsx";
import Brand from "../components/Brand";
import PredictionCard from "../components/PredictionCard";
import { ErrorPanel, PageLoader } from "../components/UIStates";
import { api, forgetSession } from "../services/api";
import {
  formatDateTime,
  formatDuration,
  formatPct,
  outcomeMeta,
  shortSession,
} from "../utils/format";

export default function Results() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const [predictions, setPredictions] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const data = await api.getPredictions(sessionId);
      setPredictions(data);
    } catch (err) {
      if (err?.status === 409) {
        navigate(`/feed/${sessionId}`, { replace: true });
        return;
      }
      setError(err?.message || "Could not load the prediction snapshot.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  async function deleteSessionData() {
    if (deleting) return;
    const confirmed = window.confirm(
      "Delete this session and all recorded interactions? This cannot be undone."
    );
    if (!confirmed) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await api.deleteSession(sessionId);
      forgetSession();
      navigate("/", { replace: true });
    } catch (err) {
      setDeleteError(err?.message || "The session data could not be deleted.");
      setDeleting(false);
    }
  }

  if (loading) return <PageLoader label="Opening frozen snapshot" />;
  if (error) {
    return (
      <ErrorPanel
        title="The prediction snapshot is unavailable."
        message={error}
        onRetry={load}
        backTo={`/feed/${sessionId}`}
        backLabel="Back to the clips"
      />
    );
  }
  if (!predictions) return null;

  const summary = predictions.session_summary;
  const profile = predictions.profile || {};
  const outcomeCounts = predictions.outcome_counts || {};
  const verification = predictions.verification;
  const totalDecisive =
    (outcomeCounts.strong || 0) + (outcomeCounts.moderate || 0);
  const style = profile.profile_label || "Behavioural profile";
  const styleDescription = profile.profile_description || "";
  const dashboard = predictions.dashboard || {};
  const totals = {
    watched:
      dashboard.videos_watched ??
      summary.videos_watched ??
      summary.observed_videos ??
      0,
    totalVideos: dashboard.total_videos ?? summary.total_videos ?? 15,
    watchSeconds:
      dashboard.total_watch_seconds ?? summary.total_watch_seconds ?? 0,
    completionRate:
      dashboard.completion_rate ?? summary.completion_rate ?? 0,
    likes: dashboard.likes ?? summary.likes ?? 0,
    dislikes: dashboard.dislikes ?? summary.dislikes ?? 0,
    replays: dashboard.replays ?? summary.replays ?? 0,
    pauses: dashboard.pause_events ?? summary.pause_events ?? 0,
    pauseSeconds: dashboard.pause_seconds ?? summary.pause_seconds ?? 0,
  };
  const stats = [
    {
      label: "Videos watched",
      value: `${totals.watched}/${totals.totalVideos}`,
      hint: "observed clips",
      icon: Eye,
      tone: "text-lime",
    },
    {
      label: "Watch time",
      value: formatDuration(totals.watchSeconds, { compact: true }),
      hint: "actual playback",
      icon: Clock3,
      tone: "text-sky",
    },
    {
      label: "Completion",
      value: formatPct(totals.completionRate),
      hint: "watched to end",
      icon: CheckCircle2,
      tone: "text-lime",
    },
    {
      label: "Likes / dislikes",
      value: `${totals.likes} / ${totals.dislikes}`,
      hint: "explicit reactions",
      icon: ThumbsUp,
      tone: "text-amber",
    },
    {
      label: "Replays",
      value: totals.replays,
      hint: "repeat plays",
      icon: RotateCcw,
      tone: "text-sky",
    },
    {
      label: "Pauses",
      value: totals.pauses,
      hint: `${formatDuration(totals.pauseSeconds, { compact: true })} paused`,
      icon: Pause,
      tone: "text-coral",
    },
  ];
  const unavailableCount = dashboard.unavailable_videos?.length || 0;
  const categoryEngagement = [...(dashboard.category_engagement || [])].sort(
    (a, b) => b.engagement_pct - a.engagement_pct
  );

  return (
    <div className="grain relative min-h-dvh overflow-hidden bg-ink text-paper">
      <div className="pointer-events-none absolute inset-0 grid-lines opacity-25" />
      <div className="ambient-orb left-[-12%] top-[4%] h-[420px] w-[420px] bg-lime" />
      <div className="ambient-orb right-[-12%] top-[40%] h-[500px] w-[500px] bg-sky" />

      <header className="relative z-10 mx-auto flex w-full max-w-[1400px] items-center justify-between px-5 py-6 sm:px-8 lg:px-12">
        <Brand />
        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-2 rounded-full border border-lime/25 bg-lime/[0.07] px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-lime sm:flex">
            <CheckCircle2 className="h-3 w-3" />
            Experiment complete
          </span>
          <span className="hidden items-center gap-2 rounded-full border border-paper/10 bg-paper/[0.03] px-3 py-1.5 text-[9px] uppercase tracking-[0.16em] text-paper/40 md:flex">
            <LockKeyhole className="h-3 w-3" />
            Frozen
          </span>
          <Link
            to="/admin"
            className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.16em] text-paper/40 transition hover:text-paper"
          >
            Organizer view <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-[1400px] px-5 pb-20 pt-6 sm:px-8 lg:px-12 lg:pt-12">
        <section className="grid gap-8 lg:grid-cols-[1.25fr_0.75fr] lg:items-end">
          <div>
            <div className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-lime">
              <Sparkles className="h-3.5 w-3.5" />
              Experiment complete · prediction reveal · session{" "}
              {shortSession(predictions.session_id)}
            </div>
            <h1 className="mt-5 max-w-3xl font-display text-[clamp(3rem,6vw,6.4rem)] font-medium leading-[0.88] tracking-[-0.065em]">
              Your behavioural
              <br />
              <span className="text-gradient-lime">profile.</span>
            </h1>
            <p className="mt-6 max-w-2xl text-sm leading-6 text-paper/55 sm:text-base sm:leading-7">
              Based on your interactions with 15 videos. The model compared six
              independent preference pairs and kept uncertainty visible instead
              of inventing a winner.
            </p>
            <p className="mt-3 max-w-2xl rounded-xl border border-amber/15 bg-amber/[0.04] px-3.5 py-2.5 text-[11px] leading-5 text-paper/42">
              This is a short-session experimental estimate, not a validated
              personality assessment. Results describe engagement within this
              viewing session only.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3 text-[10px] uppercase tracking-[0.14em] text-paper/35">
              <span className="inline-flex items-center gap-1.5">
                <Clock3 className="h-3 w-3" />
                Frozen {formatDateTime(predictions.frozen_at)}
              </span>
              <span className="h-3 w-px bg-paper/15" />
              <span>v{predictions.algorithm_version}</span>
              <span className="h-3 w-px bg-paper/15" />
              <span>No answers used in prediction</span>
            </div>
          </div>

          <div className="rounded-[1.6rem] border border-paper/12 bg-paper/[0.035] p-5 backdrop-blur-sm sm:p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[9px] uppercase tracking-[0.2em] text-paper/35">
                  Observed viewing style
                </p>
                <h2 className="mt-2 font-display text-2xl font-medium tracking-[-0.04em] text-paper">
                  {style}
                </h2>
              </div>
              <span className="grid h-11 w-11 place-items-center rounded-full border border-sky/20 bg-sky/[0.06] text-sky">
                <Fingerprint className="h-5 w-5" />
              </span>
            </div>
            <p className="mt-3 text-xs leading-5 text-paper/45">{styleDescription}</p>
            <div className="mt-5 grid grid-cols-3 gap-2">
              {[
                ["Clips", summary.observed_videos, Eye],
                ["Watch", formatDuration(summary.total_watch_seconds, { compact: true }), Clock3],
                ["Replays", summary.replays, RotateCcw],
              ].map(([label, value, Icon]) => (
                <div
                  key={label}
                  className="rounded-xl border border-paper/[0.08] bg-black/15 px-2.5 py-2.5"
                >
                  <Icon className="h-3 w-3 text-paper/35" />
                  <p className="mt-2 font-display text-lg font-medium text-paper">
                    {value}
                  </p>
                  <p className="text-[8px] uppercase tracking-[0.14em] text-paper/28">
                    {label}
                  </p>
                </div>
              ))}
            </div>
            <p className="mt-4 flex items-start gap-2 text-[9px] leading-4 text-paper/28">
              <Info className="mt-0.5 h-3 w-3 shrink-0 text-sky/60" />
              This is an observed viewing style, not a personality diagnosis.
            </p>
          </div>
        </section>

        <section className="mt-10">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-paper/10 pb-4">
            <div>
              <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-paper/35">
                <CheckCircle2 className="h-3.5 w-3.5 text-lime" />
                Session complete · {totals.watched} of {totals.totalVideos} clips observed
              </div>
              <h2 className="mt-2 font-display text-2xl font-medium tracking-[-0.04em] sm:text-3xl">
                Experiment totals
              </h2>
            </div>
            <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-lime/70">
              Snapshot frozen · dashboard unlocked
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {stats.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="rounded-2xl border border-paper/10 bg-paper/[0.025] px-4 py-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9px] uppercase tracking-[0.14em] text-paper/35">
                      {item.label}
                    </span>
                    <Icon className={clsx("h-3.5 w-3.5", item.tone)} />
                  </div>
                  <p className="mt-3 font-display text-2xl font-medium tracking-[-0.04em] text-paper">
                    {item.value}
                  </p>
                  <p className="mt-1 text-[8px] uppercase tracking-[0.12em] text-paper/25">
                    {item.hint}
                  </p>
                </div>
              );
            })}
          </div>

          {unavailableCount > 0 ? (
            <p className="mt-3 flex items-start gap-2 rounded-xl border border-coral/20 bg-coral/[0.05] px-3.5 py-2.5 text-[10px] leading-5 text-coral/80">
              <Info className="mt-0.5 h-3 w-3 shrink-0" />
              {unavailableCount} clip{unavailableCount > 1 ? "s were" : " was"}{" "}
              unavailable during this session. Predictions stay cautious and may
              be inconclusive where evidence was missing.
            </p>
          ) : null}
        </section>

        <section className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              label: "Strong calls",
              value: outcomeCounts.strong || 0,
              icon: TrendingUp,
              tone: "text-lime",
            },
            {
              label: "Moderate calls",
              value: outcomeCounts.moderate || 0,
              icon: ArrowRight,
              tone: "text-amber",
            },
            {
              label: "Both",
              value: outcomeCounts.both || 0,
              icon: Users,
              tone: "text-sky",
            },
            {
              label: "Inconclusive",
              value: outcomeCounts.inconclusive || 0,
              icon: Info,
              tone: "text-muted",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="rounded-2xl border border-paper/10 bg-paper/[0.025] px-4 py-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[9px] uppercase tracking-[0.16em] text-paper/35">
                    {item.label}
                  </span>
                  <Icon className={clsx("h-3.5 w-3.5", item.tone)} />
                </div>
                <p className="mt-3 font-display text-3xl font-medium tracking-[-0.04em] text-paper">
                  {item.value}
                </p>
              </div>
            );
          })}
        </section>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky/15 bg-sky/[0.035] px-4 py-3 text-[10px] leading-5 text-paper/42">
          <span className="flex items-start gap-2">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky" />
            <span>
              Percentages are <span className="text-paper/75">posterior engagement shares</span>{" "}
              within this session — not probabilities of a real-world preference.
            </span>
          </span>
          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-sky/60">
            {totalDecisive} decisive · {outcomeCounts.inconclusive || 0} cautious
          </span>
        </div>

        <section className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-paper/10 pb-5">
            <div>
              <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-paper/35">
                <CircleDot className="h-3.5 w-3.5 text-lime" />
                Six independent pairs
              </div>
              <h2 className="mt-3 font-display text-3xl font-medium tracking-[-0.04em] sm:text-4xl">
                The model's read
              </h2>
            </div>
            <p className="max-w-md text-xs leading-5 text-paper/35">
              Each pair is estimated separately. A strong result for one pair
              does not force a result for another.
            </p>
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            {predictions.pairs.map((pair, index) => (
              <div
                key={pair.pair_key}
                className="animate-rise"
                style={{ animationDelay: `${index * 80}ms` }}
              >
                <PredictionCard pair={pair} index={index} />
              </div>
            ))}
          </div>
        </section>

        {categoryEngagement.length ? (
          <section className="mt-14 rounded-[1.6rem] border border-paper/10 bg-[#0d100c] p-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-paper/35">
                  <TrendingUp className="h-3.5 w-3.5 text-lime" />
                  Engagement patterns
                </div>
                <h2 className="mt-2 font-display text-2xl font-medium tracking-[-0.04em] sm:text-3xl">
                  Which categories held attention
                </h2>
              </div>
              <p className="max-w-md text-[10px] leading-4 text-paper/32">
                Session-level engagement estimates. Bars compare categories
                within this viewing session only.
              </p>
            </div>
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              {categoryEngagement.map((category) => (
                <div
                  key={`${category.pair_key}-${category.category}`}
                  className="rounded-xl border border-paper/[0.07] bg-paper/[0.02] px-3.5 py-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-paper/70">
                        {category.category}
                      </p>
                      <p className="mt-0.5 text-[8px] uppercase tracking-[0.12em] text-paper/25">
                        {category.observed_videos > 0
                          ? `${category.observed_videos} observed · evidence ${category.evidence}`
                          : "not observed"}
                      </p>
                    </div>
                    <span className="font-mono text-[10px] text-paper/55">
                      {category.engagement_pct}%
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper/[0.08]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-lime/70 to-lime"
                      style={{
                        width: `${Math.max(2, Math.min(100, category.engagement_pct))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section className="mt-14 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-[1.6rem] border border-paper/10 bg-[#0d100c] p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[9px] uppercase tracking-[0.2em] text-paper/30">
                  Pattern discovery · scikit-learn
                </p>
                <h2 className="mt-2 font-display text-2xl font-medium tracking-[-0.04em]">
                  How you moved through the set
                </h2>
              </div>
              <BrainCircuit className="h-5 w-5 text-sky" />
            </div>
            <p className="mt-3 max-w-xl text-xs leading-5 text-paper/45">
              {profile.note ||
                "Exploratory clustering of this session's feature vectors. It is not a trained personality model."}
            </p>
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              {(profile.patterns || []).map((pattern) => (
                <div
                  key={pattern.label}
                  className="rounded-xl border border-paper/[0.08] bg-paper/[0.02] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-paper/75">
                      {pattern.label}
                    </p>
                    <span className="font-mono text-[9px] text-paper/30">
                      {pattern.videos} clips
                    </span>
                  </div>
                  <p className="mt-1.5 text-[10px] leading-4 text-paper/35">
                    {pattern.description}
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-paper/10">
                      <div
                        className="h-full rounded-full bg-sky/70"
                        style={{ width: `${Math.round(pattern.average_engagement * 100)}%` }}
                      />
                    </div>
                    <span className="font-mono text-[8px] text-paper/30">
                      {Math.round(pattern.average_attention * 100)}% attention
                    </span>
                  </div>
                </div>
              ))}
              {!profile.patterns?.length ? (
                <div className="rounded-xl border border-paper/[0.08] bg-paper/[0.02] p-4 text-xs leading-5 text-paper/35">
                  {profile.available
                    ? "No stable clusters formed."
                    : "Not enough varied observations for stable clustering in this session."}
                </div>
              ) : null}
            </div>
          </div>

          <div className="rounded-[1.6rem] border border-paper/10 bg-[#0d100c] p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[9px] uppercase tracking-[0.2em] text-paper/30">
                  Neutral baseline
                </p>
                <h2 className="mt-2 font-display text-2xl font-medium tracking-[-0.04em]">
                  Mixed clips
                </h2>
              </div>
              <ScanEye className="h-5 w-5 text-amber" />
            </div>
            <p className="mt-3 text-xs leading-5 text-paper/45">
              {predictions.neutral.note}
            </p>
            <div className="mt-5 space-y-2">
              {predictions.neutral.categories.map((category) => (
                <div
                  key={category.category}
                  className="flex items-center justify-between gap-3 rounded-lg border border-paper/[0.07] bg-paper/[0.02] px-3 py-2.5"
                >
                  <span className="text-xs text-paper/60">{category.category}</span>
                  <div className="flex items-center gap-3">
                    <div className="h-1 w-20 overflow-hidden rounded-full bg-paper/10">
                      <div
                        className="h-full rounded-full bg-amber/70"
                        style={{ width: `${Math.round(category.engagement * 100)}%` }}
                      />
                    </div>
                    <span className="w-8 text-right font-mono text-[9px] text-paper/35">
                      {Math.round(category.engagement * 100)}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-4 text-[9px] leading-4 text-paper/28">
              Neutral clips are not part of a preference pair. They help show
              whether engagement was broadly high or specific to certain clips.
            </p>
          </div>
        </section>

        <section className="mt-14 rounded-[1.8rem] border border-paper/10 bg-paper/[0.025] p-6 sm:p-8">
          <div className="grid gap-8 lg:grid-cols-[1fr_1fr]">
            <div>
              <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-paper/35">
                <BrainCircuit className="h-3.5 w-3.5 text-lime" />
                What this is / what it is not
              </div>
              <h2 className="mt-3 font-display text-2xl font-medium tracking-[-0.04em]">
                A transparent inference prototype.
              </h2>
              <p className="mt-3 text-xs leading-5 text-paper/45">
                {predictions.methodology.summary}
              </p>
              <p className="mt-3 text-xs leading-5 text-paper/45">
                {predictions.caveat}
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {predictions.methodology.limitations.map((limitation) => (
                <div
                  key={limitation}
                  className="flex items-start gap-2.5 rounded-xl border border-paper/[0.07] bg-black/15 px-3 py-3"
                >
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber/60" />
                  <p className="text-[10px] leading-4 text-paper/38">{limitation}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mt-10 flex flex-col items-start justify-between gap-5 rounded-[1.8rem] border border-lime/20 bg-lime/[0.045] p-6 sm:flex-row sm:items-center sm:p-8">
          <div className="flex items-start gap-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-lime/25 bg-lime/10 text-lime">
              {verification ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : (
                <MousePointerClick className="h-5 w-5" />
              )}
            </span>
            <div>
              <p className="text-[10px] uppercase tracking-[0.18em] text-lime/70">
                {verification ? "Verification complete" : "Reality check"}
              </p>
              <h2 className="mt-1 font-display text-2xl font-medium tracking-[-0.04em]">
                {verification
                  ? verification.headline
                  : "Now tell the model what you actually prefer."}
              </h2>
              <p className="mt-1.5 max-w-xl text-xs leading-5 text-paper/45">
                {verification
                  ? "Your answers were compared against the frozen snapshot. They were never used to update it."
                  : "Six questions, with both and neither allowed. The prediction is already frozen — your answers cannot change it."}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link
              to={`/verify/${predictions.session_id}`}
              className="group inline-flex items-center gap-2 rounded-full bg-lime px-5 py-3 text-xs font-bold text-ink transition hover:bg-paper"
            >
              {verification ? "See comparison" : "Verify the prediction"}
              <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
            </Link>
            <Link
              to="/"
              className="inline-flex items-center rounded-full border border-paper/15 px-5 py-3 text-xs font-medium text-paper/60 transition hover:border-paper/30 hover:text-paper"
            >
              New session
            </Link>
          </div>
        </section>

        {deleteError ? (
          <p className="mt-4 rounded-xl border border-coral/25 bg-coral/[0.07] px-4 py-2.5 text-[10px] text-coral">
            {deleteError}
          </p>
        ) : null}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-paper/10 pt-5 text-[9px] uppercase tracking-[0.16em] text-paper/25">
          <span>Behavioral AI · snapshot {shortSession(predictions.session_id)}</span>
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-2">
              <LockKeyhole className="h-3 w-3" />
              Predictions frozen before verification
            </span>
            <button
              type="button"
              onClick={deleteSessionData}
              disabled={deleting}
              className="inline-flex items-center gap-1.5 text-[9px] uppercase tracking-[0.16em] text-coral/60 transition hover:text-coral disabled:opacity-40"
            >
              <Trash2 className="h-3 w-3" />
              {deleting ? "Deleting" : "Delete this session"}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
