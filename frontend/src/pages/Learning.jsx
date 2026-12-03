import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight,
  BrainCircuit,
  Check,
  CircleDot,
  Database,
  Fingerprint,
  LockKeyhole,
  ScanLine,
  Sparkles,
  Waves,
} from "lucide-react";
import clsx from "clsx";
import Brand from "../components/Brand";
import { ErrorPanel } from "../components/UIStates";
import { api } from "../services/api";
import { formatDuration } from "../utils/format";

const steps = [
  {
    label: "Normalise interaction signals",
    detail: "Visible playback · completion · reactions · replays · pauses",
    icon: ScanLine,
  },
  {
    label: "Build behavioural features",
    detail: "Attention, consistency, skip and replay indicators",
    icon: Waves,
  },
  {
    label: "Update independent Bayesian estimates",
    detail: "Both sides of every pair are estimated separately",
    icon: BrainCircuit,
  },
  {
    label: "Explore viewing patterns",
    detail: "Scikit-learn clustering · exploratory only",
    icon: Database,
  },
  {
    label: "Freeze the prediction snapshot",
    detail: "Your reveal cannot change after this point",
    icon: LockKeyhole,
  },
];

export default function Learning() {
  const { sessionId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);

  const reason = location.state?.reason === "final_video_ended"
    ? "final_video_ended"
    : "user_finished";

  useEffect(() => {
    let cancelled = false;
    let interval;
    let timeout;
    setError("");
    setReady(false);
    setResult(null);
    setStep(0);

    async function run() {
      interval = window.setInterval(() => {
        setStep((current) => Math.min(steps.length - 1, current + 1));
      }, 750);
      try {
        const session = await api.getSession(sessionId);
        if (cancelled) return;
        if (session.state === "VERIFIED") {
          navigate(`/verify/${sessionId}`, { replace: true });
          return;
        }
        if (session.state === "COMPLETED") {
          navigate(`/results/${sessionId}`, { replace: true });
          return;
        }
        if (session.state === "NOT_STARTED") {
          throw new Error("This experiment has not started yet.");
        }

        window.dispatchEvent(new Event("behavioral-ai:flush"));
        const response = await api.completeSession(sessionId, reason);
        if (cancelled) return;
        setResult(response);
        setReady(true);
        timeout = window.setTimeout(() => {
          if (!cancelled) navigate(`/results/${sessionId}`, { replace: true });
        }, 3600);
      } catch (err) {
        if (cancelled) return;
        setError(
          err?.message ||
            "The prediction snapshot could not be frozen. Your progress is safe."
        );
      } finally {
        window.clearInterval(interval);
      }
    }

    run();
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.clearTimeout(timeout);
    };
  }, [attempt, navigate, reason, sessionId]);

  const predictions = result?.predictions;
  const summary = predictions?.session_summary;
  const outcomeCounts = predictions?.outcome_counts;

  const highlight = useMemo(() => {
    if (!outcomeCounts) return "Reading behavioural signals";
    const decisive = (outcomeCounts.strong || 0) + (outcomeCounts.moderate || 0);
    if (outcomeCounts.both > 0) return `${outcomeCounts.both} dual-interest pair${outcomeCounts.both > 1 ? "s" : ""} detected`;
    if (decisive > 0) return `${decisive} directional pair${decisive > 1 ? "s" : ""} detected`;
    return "The evidence stays cautious";
  }, [outcomeCounts]);

  if (error) {
    return (
      <ErrorPanel
        title="The model could not freeze this session."
        message={error}
        onRetry={() => setAttempt((value) => value + 1)}
        backTo={`/feed/${sessionId}`}
        backLabel="Return to the clips"
      />
    );
  }

  return (
    <div className="grain relative min-h-dvh overflow-hidden bg-ink text-paper">
      <div className="pointer-events-none absolute inset-0 grid-lines opacity-25" />
      <div className="ambient-orb left-1/2 top-1/2 h-[650px] w-[650px] -translate-x-1/2 -translate-y-1/2 bg-lime" />
      <div className="ambient-orb right-[-10%] top-[-10%] h-[420px] w-[420px] bg-sky" />

      <header className="relative z-10 mx-auto flex w-full max-w-[1400px] items-center justify-between px-5 py-6 sm:px-8 lg:px-12">
        <Brand />
        <div className="flex items-center gap-2 rounded-full border border-paper/10 bg-paper/[0.03] px-3.5 py-2 text-[10px] uppercase tracking-[0.18em] text-paper/45">
          <LockKeyhole className="h-3 w-3 text-lime" />
          Snapshot {ready ? "frozen" : "forming"}
        </div>
      </header>

      <main className="relative z-10 mx-auto grid w-full max-w-[1400px] items-center gap-14 px-5 pb-16 pt-8 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20 lg:px-12 lg:pb-24 lg:pt-16">
        <section className="relative order-2 flex justify-center lg:order-1">
          <div className="relative grid aspect-square w-full max-w-[500px] place-items-center">
            <div className="absolute inset-[3%] animate-spin-slow rounded-full border border-dashed border-lime/20" />
            <div className="absolute inset-[13%] animate-spin-slower rounded-full border border-paper/10" />
            <div className="absolute inset-[24%] rounded-full border border-sky/15" />
            <div className="absolute inset-[9%] rounded-full border border-lime/[0.07] shadow-[0_0_120px_rgba(216,255,99,0.06)]" />

            <div className="absolute inset-x-[12%] top-1/2 h-px bg-gradient-to-r from-transparent via-lime/25 to-transparent" />
            <div className="absolute inset-y-[12%] left-1/2 w-px bg-gradient-to-b from-transparent via-sky/20 to-transparent" />

            {steps.map((item, index) => {
              const angle = (index / steps.length) * Math.PI * 2 - Math.PI / 2;
              const x = 50 + Math.cos(angle) * 43;
              const y = 50 + Math.sin(angle) * 43;
              const done = ready || index < step;
              const active = !ready && index === step;
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="absolute -translate-x-1/2 -translate-y-1/2"
                  style={{ left: `${x}%`, top: `${y}%` }}
                >
                  <div
                    className={clsx(
                      "grid h-11 w-11 place-items-center rounded-full border backdrop-blur-xl transition-all duration-700 sm:h-12 sm:w-12",
                      done
                        ? "border-lime/40 bg-lime/10 text-lime"
                        : active
                          ? "border-sky/45 bg-sky/10 text-sky shadow-[0_0_30px_rgba(142,216,255,0.15)]"
                          : "border-paper/10 bg-ink/60 text-paper/30"
                    )}
                  >
                    {done ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Icon className={clsx("h-4 w-4", active && "animate-pulse")} />
                    )}
                  </div>
                </div>
              );
            })}

            <div className="relative z-10 flex h-[42%] w-[42%] flex-col items-center justify-center rounded-full border border-lime/20 bg-[#0b0e09]/90 text-center shadow-[0_0_100px_rgba(216,255,99,0.12)] backdrop-blur-xl">
              <div className="absolute inset-3 rounded-full border border-paper/[0.06]" />
              <Sparkles className="h-5 w-5 text-lime" />
              <div className="mt-3 font-mono text-[9px] uppercase tracking-[0.22em] text-paper/40">
                {ready ? "prediction frozen" : "inference running"}
              </div>
              <div className="mt-2 font-display text-3xl font-medium tracking-[-0.05em] text-paper sm:text-4xl">
                {ready ? "100%" : `${Math.min(96, 18 + step * 19)}%`}
              </div>
              <div className="mt-2 max-w-[8rem] text-[10px] leading-4 text-paper/40">
                {ready ? highlight : "Combining behavioural evidence"}
              </div>
            </div>
          </div>
        </section>

        <section className="order-1 lg:order-2">
          <div className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-lime">
            <CircleDot className="h-3.5 w-3.5" />
            Live AI learning
          </div>
          <h1 className="mt-5 max-w-xl font-display text-[clamp(2.8rem,5vw,5rem)] font-medium leading-[0.95] tracking-[-0.06em]">
            {ready ? (
              <>
                The model has
                <br />
                <span className="text-gradient-lime">a view of you.</span>
              </>
            ) : (
              <>
                Turning attention
                <br />
                into <span className="text-gradient-lime">evidence.</span>
              </>
            )}
          </h1>
          <p className="mt-5 max-w-lg text-sm leading-6 text-paper/55 sm:text-base sm:leading-7">
            {ready
              ? "Your prediction snapshot is frozen. The model will now show what it inferred, how certain it is, and where the evidence is too thin."
              : "Each interaction is converted into a feature, then compared across six independent preference pairs. No winner is invented when the evidence supports both sides."}
          </p>

          <div className="mt-9 space-y-1.5">
            {steps.map((item, index) => {
              const done = ready || index < step;
              const active = !ready && index === step;
              return (
                <div
                  key={item.label}
                  className={clsx(
                    "flex items-start gap-4 rounded-2xl border px-4 py-3.5 transition-all duration-500",
                    done
                      ? "border-lime/15 bg-lime/[0.035]"
                      : active
                        ? "border-sky/20 bg-sky/[0.035]"
                        : "border-transparent bg-paper/[0.015]"
                  )}
                >
                  <span
                    className={clsx(
                      "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[9px]",
                      done
                        ? "border-lime/30 bg-lime/10 text-lime"
                        : active
                          ? "border-sky/30 bg-sky/10 text-sky"
                          : "border-paper/10 text-paper/25"
                    )}
                  >
                    {done ? <Check className="h-3 w-3" /> : `0${index + 1}`}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-4">
                      <p
                        className={clsx(
                          "text-xs font-semibold",
                          done || active ? "text-paper/85" : "text-paper/35"
                        )}
                      >
                        {item.label}
                      </p>
                      {active ? (
                        <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.15em] text-sky">
                          running
                        </span>
                      ) : done ? (
                        <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.15em] text-lime/70">
                          done
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-[10px] leading-4 text-paper/30">
                      {item.detail}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {ready && summary ? (
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <div className="rounded-full border border-paper/10 bg-paper/[0.03] px-3.5 py-2 text-[10px] uppercase tracking-[0.14em] text-paper/45">
                <span className="text-paper">{summary.observed_videos}</span> clips observed
              </div>
              <div className="rounded-full border border-paper/10 bg-paper/[0.03] px-3.5 py-2 text-[10px] uppercase tracking-[0.14em] text-paper/45">
                <span className="text-paper">{formatDuration(summary.total_watch_seconds)}</span> watch time
              </div>
              <div className="rounded-full border border-paper/10 bg-paper/[0.03] px-3.5 py-2 text-[10px] uppercase tracking-[0.14em] text-paper/45">
                <span className="text-paper">{summary.reactions}</span> reactions
              </div>
            </div>
          ) : null}

          {ready ? (
            <button
              type="button"
              onClick={() => navigate(`/results/${sessionId}`, { replace: true })}
              className="group mt-7 inline-flex items-center gap-3 rounded-full bg-lime px-5 py-3 text-sm font-bold text-ink transition hover:bg-paper"
            >
              Open my profile
              <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
            </button>
          ) : (
            <div className="mt-8 flex items-center gap-3 text-[10px] uppercase tracking-[0.18em] text-paper/35">
              <Fingerprint className="h-3.5 w-3.5" />
              Local computation · no network calls
            </div>
          )}
        </section>
      </main>

      <footer className="relative z-10 mx-auto flex w-full max-w-[1400px] items-center justify-between border-t border-paper/10 px-5 py-5 text-[9px] uppercase tracking-[0.18em] text-paper/30 sm:px-8 lg:px-12">
        <span>Independent Beta estimates · six pairs</span>
        <span>Engagement is not a personality diagnosis</span>
      </footer>
    </div>
  );
}
