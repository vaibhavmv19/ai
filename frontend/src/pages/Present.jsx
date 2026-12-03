import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  CircleDot,
  Clock3,
  Eye,
  Fingerprint,
  Info,
  Layers,
  LoaderCircle,
  MonitorPlay,
  Radio,
  RefreshCw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  Users,
  WifiOff,
} from "lucide-react";
import clsx from "clsx";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Brand from "../components/Brand";
import OutcomeBadge from "../components/OutcomeBadge";
import { api } from "../services/api";
import {
  formatDateTime,
  formatDuration,
  formatPct,
  outcomeMeta,
} from "../utils/format";

const OUTCOMES = ["strong", "moderate", "both", "inconclusive"];

const STATE_LABEL = {
  NOT_STARTED: "Not started",
  IN_PROGRESS: "Watching",
  FINALIZING: "Finalizing",
  COMPLETED: "Completed",
  VERIFIED: "Verified",
};

function useLiveExperiment(experimentId) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState("");
  const [streamState, setStreamState] = useState("connecting");
  const [lastUpdated, setLastUpdated] = useState(null);

  const load = useCallback(async () => {
    const payload = await api.getAdminExperiment(experimentId);
    setSnapshot(payload);
    setLastUpdated(new Date());
    setError("");
    setStreamState("live");
    return payload;
  }, [experimentId]);

  useEffect(() => {
    let cancelled = false;
    let socket;

    const poll = async () => {
      if (document.hidden) return;
      try {
        await load();
      } catch (err) {
        if (cancelled) return;
        setStreamState("polling");
        setError((current) => current || err?.message || "");
      }
    };

    const connect = () => {
      const configured = import.meta.env.VITE_API_BASE;
      let url;
      if (configured) {
        const parsed = new URL(configured, window.location.href);
        parsed.protocol = parsed.protocol === "https:" ? "wss:" : "ws:";
        url = `${parsed.origin}/ws/admin/experiments/${experimentId}`;
      } else {
        const protocol = window.location.protocol === "https:" ? "wss" : "ws";
        url = `${protocol}://${window.location.host}/ws/admin/experiments/${experimentId}`;
      }
      socket = new WebSocket(url);
      socket.onopen = () => {
        if (!cancelled) setStreamState("live");
      };
      socket.onmessage = (event) => {
        if (cancelled) return;
        try {
          const payload = JSON.parse(event.data);
          if (payload?.error) return;
          setSnapshot(payload);
          setLastUpdated(new Date());
          setError("");
          setStreamState("live");
        } catch {
          /* ignore malformed frames */
        }
      };
      socket.onerror = () => {
        if (!cancelled) setStreamState("polling");
        socket.close();
      };
      socket.onclose = () => {
        if (!cancelled) setStreamState("polling");
      };
    };

    poll();
    connect();
    const timer = window.setInterval(poll, 3000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      if (socket) socket.close();
    };
  }, [experimentId, load]);

  return { snapshot, error, streamState, lastUpdated, reload: load };
}

function useIndividualResult(participantId) {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!participantId) {
      setResult(null);
      setError("");
      return null;
    }
    setLoading(true);
    try {
      const payload = await api.getAdminParticipantResult(participantId);
      setResult(payload);
      setError("");
      return payload;
    } catch (err) {
      setError(err?.message || "This participant result is not available yet.");
      return null;
    } finally {
      setLoading(false);
    }
  }, [participantId]);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => {
      if (!document.hidden) load();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [load]);

  return { result, loading, error };
}

function useAggregate(experimentId, enabled) {
  const [aggregate, setAggregate] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!enabled) return null;
    try {
      const payload = await api.getAdminExperimentResults(experimentId);
      setAggregate(payload);
      setError("");
      return payload;
    } catch (err) {
      setError(err?.message || "Aggregate results are unavailable.");
      return null;
    }
  }, [enabled, experimentId]);

  useEffect(() => {
    if (!enabled) return undefined;
    load();
    const timer = window.setInterval(() => {
      if (!document.hidden) load();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [enabled, load]);

  return { aggregate, error };
}

function StreamBadge({ state }) {
  const config = {
    live: {
      label: "Live",
      icon: Radio,
      className: "border-lime/30 bg-lime/[0.08] text-lime",
    },
    connecting: {
      label: "Connecting",
      icon: RefreshCw,
      className: "border-sky/30 bg-sky/[0.08] text-sky",
    },
    polling: {
      label: "Live polling",
      icon: Radio,
      className: "border-amber/30 bg-amber/[0.08] text-amber",
    },
    offline: {
      label: "Offline",
      icon: WifiOff,
      className: "border-coral/30 bg-coral/[0.08] text-coral",
    },
  }[state] || {
    label: "Standby",
    icon: WifiOff,
    className: "border-paper/15 bg-paper/[0.04] text-muted",
  };
  const Icon = config.icon;
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.16em]",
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

function EngagementBar({ side, value, category, tone }) {
  const pct = Math.round((value || 0) * 100);
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <span className="truncate text-xs font-medium text-paper/75">
          {category}
        </span>
        <span className="font-mono text-xs text-paper/55">{pct}%</span>
      </div>
      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-paper/[0.07]">
        <div
          className={clsx("h-full rounded-full transition-all duration-1000", tone)}
          style={{ width: `${Math.max(2, pct)}%` }}
        />
      </div>
      <p className="mt-1 text-[8px] uppercase tracking-[0.14em] text-paper/22">
        {side} engagement share
      </p>
    </div>
  );
}

function ProjectorPair({ pair, index, revealed }) {
  const meta = outcomeMeta[pair.outcome] || outcomeMeta.inconclusive;
  const explanation = pair.explanation || {};
  const left = pair.engagement?.left || {};
  const right = pair.engagement?.right || {};
  const chartData = useMemo(
    () => [
      {
        name: pair.left_category,
        engagement: Math.round((left.mean || 0) * 100),
        fill: "#d8ff63",
      },
      {
        name: pair.right_category,
        engagement: Math.round((right.mean || 0) * 100),
        fill: "#7dd3fc",
      },
    ],
    [left.mean, pair.left_category, pair.right_category, right.mean]
  );
  const factors = (explanation.factors || []).slice(0, 2);
  const decisive =
    pair.outcome === "strong" || pair.outcome === "moderate";

  return (
    <article
      className={clsx(
        "relative overflow-hidden rounded-[1.4rem] border bg-[#0d100c] p-4 transition-all duration-700 sm:p-5",
        meta.border,
        revealed ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
      )}
      style={{ transitionDelay: `${index * 90}ms` }}
    >
      <div
        className={clsx(
          "pointer-events-none absolute -right-14 -top-14 h-36 w-36 rounded-full opacity-[0.1] blur-3xl",
          meta.bar
        )}
      />
      <div className="relative">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[8px] tracking-[0.2em] text-paper/25">
                PAIR {String(index + 1).padStart(2, "0")}
              </span>
              <span className="h-px w-4 bg-paper/15" />
              <span className="text-[8px] uppercase tracking-[0.14em] text-paper/30">
                {explanation.observed_categories || 0}/2 sides observed
              </span>
            </div>
            <h3 className="mt-1.5 font-display text-xl font-medium tracking-[-0.035em] text-paper">
              {pair.pair_label}
            </h3>
          </div>
          <OutcomeBadge outcome={pair.outcome} className="shrink-0 text-[8px]" />
        </div>

        <p className={clsx("mt-3 font-display text-2xl font-medium tracking-[-0.04em]", meta.text)}>
          {pair.headline}
        </p>

        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_140px] sm:items-center">
          <div className="space-y-2.5">
            <EngagementBar
              side="Left"
              category={pair.left_category}
              value={pair.probabilities?.left}
              tone="bg-lime/85"
            />
            <EngagementBar
              side="Right"
              category={pair.right_category}
              value={pair.probabilities?.right}
              tone="bg-sky/80"
            />
          </div>
          <div className="h-[86px] rounded-xl border border-paper/[0.07] bg-black/25 p-1.5">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 4, right: 4, left: -26, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: "rgba(255,255,255,0.35)", fontSize: 8 }}
                  axisLine={false}
                  tickLine={false}
                  interval={0}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fill: "rgba(255,255,255,0.25)", fontSize: 8 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(value) => `${value}%`}
                />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.03)" }}
                  contentStyle={{
                    background: "#0b0e0a",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: 10,
                    fontSize: 10,
                  }}
                  formatter={(value) => [`${value}%`, "engagement"]}
                />
                <Bar dataKey="engagement" radius={[4, 4, 0, 0]} barSize={18}>
                  {chartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-paper/[0.07] pt-2.5 text-[9px] text-paper/35">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3 w-3 text-lime/70" />
            {decisive
              ? `${Math.round((pair.confidence || 0) * 100)}% model certainty`
              : pair.outcome === "both"
                ? "Both sides engaged"
                : "No forced winner"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Layers className="h-3 w-3" />
            {Math.round(explanation.effective_evidence || 0)} evidence weight
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Eye className="h-3 w-3" />
            {formatPct(left.mean || 0)} vs {formatPct(right.mean || 0)}
          </span>
        </div>

        {factors.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {factors.map((factor) => (
              <span
                key={factor.label}
                className={clsx(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[8px]",
                  factor.impact === "positive"
                    ? "border-lime/20 bg-lime/[0.05] text-lime/70"
                    : factor.impact === "negative"
                      ? "border-coral/20 bg-coral/[0.05] text-coral/70"
                      : "border-paper/10 bg-paper/[0.03] text-paper/40"
                )}
              >
                {factor.impact === "positive" ? (
                  <ThumbsUp className="h-2.5 w-2.5" />
                ) : factor.impact === "negative" ? (
                  <ThumbsDown className="h-2.5 w-2.5" />
                ) : (
                  <Info className="h-2.5 w-2.5" />
                )}
                {factor.label}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function IndividualReveal({ result, revealed }) {
  const participant = result.participant || {};
  const dashboard = result.dashboard || {};
  const pairs = result.pairs || [];
  const outcomeCounts = result.outcome_counts || {};
  const decisive = (outcomeCounts.strong || 0) + (outcomeCounts.moderate || 0);

  return (
    <div>
      <div className="grid gap-4 lg:grid-cols-[1.4fr_0.6fr] lg:items-end">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-lime/25 bg-lime/[0.06] px-3.5 py-2 text-[9px] font-semibold uppercase tracking-[0.2em] text-lime">
            <Fingerprint className="h-3.5 w-3.5" />
            Live reveal · anonymous participant
          </div>
          <h1 className="mt-4 font-display text-[clamp(2.8rem,7vw,6.5rem)] font-medium leading-[0.86] tracking-[-0.06em]">
            {participant.display_name || "Participant"}.
            <br />
            <span className="text-gradient-lime">Six frozen calls.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-xs leading-6 text-paper/42 sm:text-sm">
            Predicted only from visible engagement with the 15 clips. Frozen{" "}
            {result.frozen_at ? formatDateTime(result.frozen_at) : "on completion"}.
            Uncertainty stays on screen: BOTH and INCONCLUSIVE are real outcomes.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
          {[
            ["Watched", `${dashboard.videos_watched ?? 0}/15`, Eye, "text-lime"],
            [
              "Watch time",
              formatDuration(dashboard.total_watch_seconds || 0, { compact: true }),
              Clock3,
              "text-sky",
            ],
            [
              "Completion",
              formatPct(dashboard.completion_rate || 0),
              CheckCircle2,
              "text-lime",
            ],
            [
              "Interactions",
              (dashboard.likes || 0) + (dashboard.dislikes || 0) + (dashboard.replays || 0),
              Sparkles,
              "text-amber",
            ],
          ].map(([label, value, Icon, tone]) => (
            <div
              key={label}
              className="rounded-2xl border border-paper/10 bg-paper/[0.025] px-3.5 py-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[8px] uppercase tracking-[0.14em] text-paper/30">
                  {label}
                </span>
                <Icon className={clsx("h-3 w-3", tone)} />
              </div>
              <p className="mt-2 font-display text-2xl font-medium tracking-[-0.04em] text-paper">
                {value}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {OUTCOMES.map((outcome) => {
          const meta = outcomeMeta[outcome];
          return (
            <span
              key={outcome}
              className={clsx(
                "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.13em]",
                meta.bg,
                meta.border,
                meta.text
              )}
            >
              <span className={clsx("h-1.5 w-1.5 rounded-full", meta.dot)} />
              {outcomeCounts[outcome] || 0} {meta.label.toLowerCase()}
            </span>
          );
        })}
        <span className="ml-auto font-mono text-[9px] uppercase tracking-[0.13em] text-paper/25">
          {decisive} decisive · {6 - decisive} cautious / balanced
        </span>
        {participant.verification_submitted ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-lime/20 bg-lime/[0.05] px-3 py-1.5 text-[9px] uppercase tracking-[0.13em] text-lime/70">
            <CheckCircle2 className="h-3 w-3" />
            Self-check submitted
          </span>
        ) : null}
      </div>

      <div className="mt-4 grid gap-3 xl:grid-cols-2">
        {pairs.map((pair, index) => (
          <ProjectorPair
            key={pair.pair_key}
            pair={pair}
            index={index}
            revealed={revealed}
          />
        ))}
      </div>

      <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber/15 bg-amber/[0.035] px-3.5 py-2.5 text-[10px] leading-5 text-paper/38">
        <Info className="mt-0.5 h-3 w-3 shrink-0 text-amber/70" />
        Short-session engagement estimates from a single anonymous participant.
        They are not validated personality measurements or real-world
        probabilities, and they are never mixed with another participant&apos;s
        session.
      </p>
    </div>
  );
}

function AggregateView({ aggregate }) {
  const pairStats = aggregate.pair_stats || [];
  const totals = aggregate.outcome_totals || {};
  const completed = aggregate.participants_completed || 0;
  const distribution = OUTCOMES.map((outcome) => ({
    name: outcomeMeta[outcome].short,
    key: outcome,
    value: totals[outcome] || 0,
    fill: {
      strong: "#d8ff63",
      moderate: "#fbbf24",
      both: "#7dd3fc",
      inconclusive: "#8b9287",
    }[outcome],
  }));
  const pairChart = pairStats.map((pair) => ({
    name: pair.pair_label
      ? pair.pair_label.replace(" vs ", " / ")
      : pair.pair_key,
    left: Math.round((pair.average_left_share || 0) * 100),
    right: Math.round((pair.average_right_share || 0) * 100),
  }));

  return (
    <div>
      <div className="inline-flex items-center gap-2 rounded-full border border-sky/25 bg-sky/[0.06] px-3.5 py-2 text-[9px] font-semibold uppercase tracking-[0.2em] text-sky">
        <Users className="h-3.5 w-3.5" />
        Group view · completed participants only
      </div>
      <div className="mt-4 grid gap-5 lg:grid-cols-[1.3fr_0.7fr] lg:items-end">
        <div>
          <h1 className="font-display text-[clamp(2.6rem,6vw,5.6rem)] font-medium leading-[0.88] tracking-[-0.06em]">
            The room,
            <br />
            <span className="text-gradient-lime">aggregated.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-xs leading-6 text-paper/42 sm:text-sm">
            {completed} completed participant{completed === 1 ? "" : "s"}. Each
            individual snapshot stays isolated; this view combines only finished
            sessions and keeps BOTH / INCONCLUSIVE visible rather than forcing a
            group winner.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[
            ["Completed", completed, CheckCircle2, "text-lime"],
            ["Verified", aggregate.participants_verified || 0, CheckCircle2, "text-sky"],
          ].map(([label, value, Icon, tone]) => (
            <div
              key={label}
              className="rounded-2xl border border-paper/10 bg-paper/[0.025] px-4 py-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[8px] uppercase tracking-[0.14em] text-paper/30">
                  {label}
                </span>
                <Icon className={clsx("h-3.5 w-3.5", tone)} />
              </div>
              <p className="mt-2 font-display text-3xl font-medium tracking-[-0.04em] text-paper">
                {value}
              </p>
            </div>
          ))}
        </div>
      </div>

      {completed === 0 ? (
        <div className="mt-8 grid place-items-center rounded-[1.6rem] border border-dashed border-paper/15 bg-paper/[0.02] px-6 py-20 text-center">
          <LoaderCircle className="h-7 w-7 animate-spin text-lime" />
          <p className="mt-4 font-display text-xl font-medium text-paper/65">
            Waiting for the first completed participant.
          </p>
          <p className="mt-1 max-w-md text-[11px] leading-5 text-paper/30">
            Aggregate charts appear automatically when a participant finishes all
            15 clips. Unfinished sessions never enter the group view.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-5 grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
            <div className="rounded-[1.5rem] border border-paper/12 bg-[#0d100c] p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[9px] uppercase tracking-[0.18em] text-paper/30">
                    Outcome distribution
                  </p>
                  <h2 className="mt-1 font-display text-xl font-medium">
                    All six calls
                  </h2>
                </div>
                <BarChart3 className="h-4 w-4 text-lime" />
              </div>
              <div className="mt-4 h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={distribution}
                    layout="vertical"
                    margin={{ top: 0, right: 20, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid
                      stroke="rgba(255,255,255,0.05)"
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      tick={{ fill: "rgba(255,255,255,0.3)", fontSize: 9 }}
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={90}
                      tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 9 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: "rgba(255,255,255,0.03)" }}
                      contentStyle={{
                        background: "#0b0e0a",
                        border: "1px solid rgba(255,255,255,0.12)",
                        borderRadius: 10,
                        fontSize: 10,
                      }}
                      formatter={(value) => [`${value} calls`, ""]}
                    />
                    <Bar dataKey="value" radius={[0, 5, 5, 0]} barSize={22}>
                      {distribution.map((entry) => (
                        <Cell key={entry.key} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-[1.5rem] border border-paper/12 bg-[#0d100c] p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[9px] uppercase tracking-[0.18em] text-paper/30">
                    Average engagement share
                  </p>
                  <h2 className="mt-1 font-display text-xl font-medium">
                    Side by side across the room
                  </h2>
                </div>
                <Trophy className="h-4 w-4 text-sky" />
              </div>
              <div className="mt-4 h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={pairChart}
                    margin={{ top: 4, right: 8, left: -20, bottom: 24 }}
                  >
                    <CartesianGrid
                      stroke="rgba(255,255,255,0.05)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: "rgba(255,255,255,0.35)", fontSize: 8 }}
                      axisLine={false}
                      tickLine={false}
                      interval={0}
                      angle={-18}
                      textAnchor="end"
                      height={48}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: "rgba(255,255,255,0.25)", fontSize: 9 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(value) => `${value}%`}
                    />
                    <Tooltip
                      cursor={{ fill: "rgba(255,255,255,0.03)" }}
                      contentStyle={{
                        background: "#0b0e0a",
                        border: "1px solid rgba(255,255,255,0.12)",
                        borderRadius: 10,
                        fontSize: 10,
                      }}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: 9, color: "rgba(255,255,255,0.45)" }}
                    />
                    <Bar
                      dataKey="left"
                      name="Left side"
                      fill="#d8ff63"
                      radius={[4, 4, 0, 0]}
                      barSize={12}
                    />
                    <Bar
                      dataKey="right"
                      name="Right side"
                      fill="#7dd3fc"
                      radius={[4, 4, 0, 0]}
                      barSize={12}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="mt-4 grid gap-3 xl:grid-cols-2">
            {pairStats.map((pair) => {
              const counts = pair.counts || {};
              return (
                <div
                  key={pair.pair_key}
                  className="rounded-[1.3rem] border border-paper/10 bg-[#0d100c] p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[8px] uppercase tracking-[0.16em] text-paper/25">
                        {pair.participants} completed participant
                        {pair.participants === 1 ? "" : "s"}
                      </p>
                      <h3 className="mt-1 font-display text-lg font-medium">
                        {pair.pair_label}
                      </h3>
                    </div>
                    <span className="font-mono text-[9px] text-paper/35">
                      {Math.round((pair.average_confidence || 0) * 100)}% avg
                      certainty
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <EngagementBar
                      side="Room left"
                      category={pair.left_category}
                      value={pair.average_left_share}
                      tone="bg-lime/85"
                    />
                    <EngagementBar
                      side="Room right"
                      category={pair.right_category}
                      value={pair.average_right_share}
                      tone="bg-sky/80"
                    />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {OUTCOMES.map((outcome) => {
                      const meta = outcomeMeta[outcome];
                      return (
                        <span
                          key={outcome}
                          className={clsx(
                            "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[8px] font-semibold uppercase tracking-[0.1em]",
                            meta.bg,
                            meta.border,
                            meta.text
                          )}
                        >
                          <span className={clsx("h-1 w-1 rounded-full", meta.dot)} />
                          {counts[outcome] || 0} {meta.short}
                        </span>
                      );
                    })}
                    <span className="ml-auto inline-flex items-center gap-1 text-[8px] uppercase tracking-[0.1em] text-paper/25">
                      <Layers className="h-2.5 w-2.5" />
                      {Math.round(pair.average_evidence || 0)} evidence
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber/15 bg-amber/[0.035] px-3.5 py-2.5 text-[10px] leading-5 text-paper/38">
            <Info className="mt-0.5 h-3 w-3 shrink-0 text-amber/70" />
            {aggregate.note ||
              "Aggregate results use completed participants only. Engagement patterns are not validated group psychology or real-world probabilities."}
          </p>
        </>
      )}
    </div>
  );
}

export default function Present() {
  const { experimentId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = searchParams.get("mode") === "aggregate" ? "aggregate" : "individual";
  const queryParticipant = searchParams.get("participant");
  const { snapshot, error, streamState, lastUpdated, reload } =
    useLiveExperiment(experimentId);
  const { aggregate, error: aggregateError } = useAggregate(
    experimentId,
    mode === "aggregate"
  );

  const completed = useMemo(
    () =>
      [...(snapshot?.participants || [])]
        .filter((row) => row.result_ready)
        .sort((a, b) =>
          String(b.completed_at || "").localeCompare(String(a.completed_at || ""))
        ),
    [snapshot]
  );
  const [autoFollow, setAutoFollow] = useState(!queryParticipant);
  const [selectedId, setSelectedId] = useState(queryParticipant || null);
  const [revealed, setRevealed] = useState(false);
  const followRef = useRef(autoFollow);
  followRef.current = autoFollow;

  // Auto-follow the newest completed participant unless the presenter picked
  // a specific one.
  useEffect(() => {
    if (!autoFollow || completed.length === 0) return;
    const newest = completed[0].id;
    setSelectedId((current) => (current === newest ? current : newest));
  }, [autoFollow, completed]);

  // Fall back to the newest completed participant if a requested one is not
  // ready (e.g. a stale projector URL).
  useEffect(() => {
    if (mode !== "individual") return;
    if (!selectedId && completed.length > 0) {
      setSelectedId(completed[0].id);
    }
  }, [completed, mode, selectedId]);

  useEffect(() => {
    if (!queryParticipant) return;
    setSelectedId(queryParticipant);
    setAutoFollow(false);
  }, [queryParticipant]);

  const { result, loading } = useIndividualResult(
    mode === "individual" ? selectedId : null
  );

  useEffect(() => {
    if (!result) return;
    setRevealed(false);
    const frame = requestAnimationFrame(() => setRevealed(true));
    return () => cancelAnimationFrame(frame);
  }, [result?.participant?.id, result?.frozen_at]);

  const experiment = snapshot?.experiment;
  const counts = snapshot?.counts || {};
  const selectedParticipant = completed.find((row) => row.id === selectedId);

  function chooseParticipant(event) {
    const value = event.target.value;
    setAutoFollow(false);
    setSelectedId(value || null);
    const next = new URLSearchParams(searchParams);
    if (value) next.set("participant", value);
    else next.delete("participant");
    setSearchParams(next, { replace: true });
  }

  function switchMode(nextMode) {
    const next = new URLSearchParams(searchParams);
    if (nextMode === "aggregate") next.set("mode", "aggregate");
    else next.delete("mode");
    if (nextMode === "individual" && selectedId) {
      next.set("participant", selectedId);
    }
    setSearchParams(next, { replace: true });
  }

  return (
    <div className="grain relative min-h-dvh overflow-hidden bg-ink text-paper">
      <div className="pointer-events-none absolute inset-0 grid-lines opacity-20" />
      <div className="ambient-orb left-[-10%] top-[-12%] h-[500px] w-[500px] bg-lime" />
      <div className="ambient-orb bottom-[-20%] right-[-10%] h-[520px] w-[520px] bg-sky" />

      <header className="relative z-10 mx-auto flex w-full max-w-[1700px] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-7 lg:px-10">
        <div className="flex items-center gap-4">
          <Brand />
          <span className="hidden h-5 w-px bg-paper/15 lg:block" />
          <span className="hidden items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.2em] text-paper/35 lg:flex">
            <MonitorPlay className="h-3 w-3 text-lime" />
            Projector results
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StreamBadge state={streamState} />
          {lastUpdated ? (
            <span className="hidden text-[9px] uppercase tracking-[0.13em] text-paper/25 md:inline">
              Updated {formatDateTime(lastUpdated)}
            </span>
          ) : null}
          <div className="flex items-center rounded-full border border-paper/12 bg-paper/[0.025] p-0.5">
            <button
              type="button"
              onClick={() => switchMode("individual")}
              className={clsx(
                "rounded-full px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.12em] transition",
                mode === "individual"
                  ? "bg-lime text-ink"
                  : "text-paper/45 hover:text-paper"
              )}
            >
              Participant
            </button>
            <button
              type="button"
              onClick={() => switchMode("aggregate")}
              className={clsx(
                "rounded-full px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.12em] transition",
                mode === "aggregate"
                  ? "bg-sky text-ink"
                  : "text-paper/45 hover:text-paper"
              )}
            >
              Group
            </button>
          </div>
          <button
            type="button"
            onClick={() => reload().catch(() => {})}
            className="grid h-8 w-8 place-items-center rounded-full border border-paper/12 text-paper/40 transition hover:border-paper/30 hover:text-paper"
            aria-label="Refresh projector"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <Link
            to="/admin"
            className="inline-flex items-center gap-1.5 rounded-full border border-paper/12 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-paper/40 transition hover:border-paper/30 hover:text-paper"
          >
            <ArrowLeft className="h-3 w-3" />
            Console
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-[1700px] px-4 pb-14 sm:px-7 lg:px-10">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-paper/10 pb-3">
          <div className="flex flex-wrap items-center gap-2 text-[9px] uppercase tracking-[0.14em] text-paper/30">
            <span className="inline-flex items-center gap-1.5">
              <CircleDot className="h-3 w-3 text-lime" />
              {experiment?.code || "—"} · {experiment?.title || "Live study"}
            </span>
            <span className="h-3 w-px bg-paper/15" />
            <span>{counts.joined || 0} joined</span>
            <span>{counts.watching || 0} watching</span>
            <span className="text-lime/70">{counts.completed || 0} completed</span>
          </div>
          {mode === "individual" ? (
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 rounded-full border border-paper/10 bg-paper/[0.025] px-2.5 py-1.5">
                <span className="text-[8px] uppercase tracking-[0.12em] text-paper/28">
                  Participant
                </span>
                <select
                  value={selectedId || ""}
                  onChange={chooseParticipant}
                  className="max-w-[190px] rounded-full border border-paper/10 bg-[#10140f] px-2 py-1 text-[10px] font-semibold text-paper/75 outline-none"
                >
                  {completed.length === 0 ? (
                    <option value="">No completed results yet</option>
                  ) : null}
                  {completed.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.display_name} · {STATE_LABEL[row.state] || row.state}
                    </option>
                  ))}
                </select>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-paper/10 bg-paper/[0.025] px-3 py-1.5 text-[9px] uppercase tracking-[0.12em] text-paper/40">
                <input
                  type="checkbox"
                  checked={autoFollow}
                  onChange={(event) => {
                    setAutoFollow(event.target.checked);
                    if (event.target.checked && completed[0]) {
                      setSelectedId(completed[0].id);
                    }
                  }}
                  className="peer sr-only"
                />
                <span className="h-2 w-2 rounded-full bg-paper/20 transition peer-checked:bg-lime" />
                Auto-follow newest
              </label>
            </div>
          ) : null}
        </div>

        {error && !snapshot ? (
          <div className="mt-10 rounded-2xl border border-coral/25 bg-coral/[0.07] px-5 py-4 text-sm text-coral">
            {error}
          </div>
        ) : null}

        {mode === "aggregate" ? (
          aggregate ? (
            <div className="mt-6">
              <AggregateView aggregate={aggregate} />
            </div>
          ) : (
            <div className="mt-12 grid place-items-center rounded-[1.6rem] border border-dashed border-paper/15 bg-paper/[0.02] py-24">
              <LoaderCircle className="h-7 w-7 animate-spin text-lime" />
              <p className="mt-4 text-[10px] uppercase tracking-[0.18em] text-paper/35">
                Building the group view
              </p>
              {aggregateError ? (
                <p className="mt-2 text-[10px] text-coral">{aggregateError}</p>
              ) : null}
            </div>
          )
        ) : result ? (
          <div className="mt-6">
            <IndividualReveal result={result} revealed={revealed} />
          </div>
        ) : loading ? (
          <div className="mt-12 grid place-items-center rounded-[1.6rem] border border-dashed border-paper/15 bg-paper/[0.02] py-24">
            <LoaderCircle className="h-7 w-7 animate-spin text-lime" />
            <p className="mt-4 text-[10px] uppercase tracking-[0.18em] text-paper/35">
              Loading participant reveal
            </p>
          </div>
        ) : (
          <div className="mt-8 grid place-items-center rounded-[1.8rem] border border-dashed border-paper/15 bg-paper/[0.02] px-6 py-24 text-center">
            <span className="grid h-16 w-16 place-items-center rounded-full border border-lime/20 bg-lime/[0.05] text-lime">
              <BrainCircuit className="h-7 w-7" />
            </span>
            <h2 className="mt-5 font-display text-3xl font-medium tracking-[-0.045em]">
              Waiting for the first frozen result.
            </h2>
            <p className="mt-2 max-w-lg text-xs leading-6 text-paper/38">
              This projector updates automatically. As soon as a participant
              finishes all 15 clips, their six predictions reveal here — with
              evidence, engagement comparison, and no forced winner.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
              {[
                ["Joined", counts.joined || 0],
                ["Watching", counts.watching || 0],
                ["Completed", counts.completed || 0],
              ].map(([label, value]) => (
                <span
                  key={label}
                  className="inline-flex items-baseline gap-2 rounded-full border border-paper/10 bg-paper/[0.025] px-3.5 py-2 text-[9px] uppercase tracking-[0.14em] text-paper/35"
                >
                  <span className="font-display text-lg text-paper/80">{value}</span>
                  {label}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => switchMode("aggregate")}
              className="mt-6 inline-flex items-center gap-2 rounded-full border border-paper/15 px-4 py-2 text-[9px] font-semibold uppercase tracking-[0.13em] text-paper/45 transition hover:border-sky/30 hover:text-sky"
            >
              Open group view
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        )}

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-paper/10 pt-4 text-[9px] uppercase tracking-[0.14em] text-paper/25">
          <span>
            Behavioral AI · projector ·{" "}
            {mode === "aggregate"
              ? `group view · ${experiment?.code || "—"}`
              : selectedParticipant?.display_name || experiment?.code || "—"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Radio className="h-3 w-3 text-lime/60" />
            {streamState === "live"
              ? "WebSocket live"
              : "Live polling · auto-refresh"}
          </span>
        </footer>
      </main>
    </div>
  );
}
