import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Equal,
  Fingerprint,
  Info,
  LockKeyhole,
  Minus,
  Scale,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import clsx from "clsx";
import Brand from "../components/Brand";
import { ErrorPanel, PageLoader } from "../components/UIStates";
import { api } from "../services/api";
import {
  formatPct,
  shortSession,
  verificationStatusMeta,
} from "../utils/format";

const options = [
  { key: "left", icon: ArrowLeft },
  { key: "right", icon: ArrowRight },
  { key: "both", icon: Equal, label: "Both equally" },
  { key: "neither", icon: Minus, label: "Neither / no preference" },
];

function StatusBadge({ status, label }) {
  const meta = verificationStatusMeta[status] || verificationStatusMeta.neutral;
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.13em]",
        meta.bg,
        meta.border,
        meta.text
      )}
    >
      <span className="h-1 w-1 rounded-full bg-current" />
      {label || meta.label}
    </span>
  );
}

export default function Verification() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [session, setSession] = useState(null);
  const [predictions, setPredictions] = useState(null);
  const [answers, setAnswers] = useState({});
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState("questions");
  const [submitting, setSubmitting] = useState(false);
  const [summary, setSummary] = useState(null);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [sessionData, predictionData] = await Promise.all([
        api.getSession(sessionId),
        api.getPredictions(sessionId),
      ]);
      setSession(sessionData);
      setPredictions(predictionData);
      if (sessionData.verification) {
        setSummary(sessionData.verification);
        setPhase("done");
      } else if (predictionData.verification) {
        setSummary(predictionData.verification);
        setPhase("done");
      }
      if (sessionData.prediction_status !== "frozen" && !sessionData.verification) {
        navigate(`/feed/${sessionId}`, { replace: true });
      }
    } catch (err) {
      if (err?.status === 409) {
        navigate(`/results/${sessionId}`, { replace: true });
        return;
      }
      setError(err?.message || "Could not load the verification step.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const pairs = predictions?.pairs || [];
  const currentPair = pairs[step];
  const answeredCount = useMemo(
    () => Object.keys(answers).filter((key) => answers[key]).length,
    [answers]
  );

  function choose(value) {
    if (!currentPair) return;
    setAnswers((current) => ({ ...current, [currentPair.pair_key]: value }));
  }

  function next() {
    if (!answers[currentPair.pair_key]) return;
    if (step === pairs.length - 1) {
      setPhase("review");
    } else {
      setStep((value) => value + 1);
    }
  }

  async function submit() {
    if (submitting) return;
    if (Object.keys(answers).length !== pairs.length) return;
    setSubmitting(true);
    setError("");
    try {
      const response = await api.submitVerification(sessionId, answers);
      setSummary(response.verification);
      setPhase("done");
    } catch (err) {
      setError(err?.message || "Your answers could not be stored.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <PageLoader label="Opening reality check" />;
  if (error && !summary) {
    return (
      <ErrorPanel
        title="The verification step is unavailable."
        message={error}
        onRetry={load}
        backTo={`/results/${sessionId}`}
        backLabel="Back to profile"
      />
    );
  }
  if (!predictions) return null;

  if (phase === "done" && summary) {
    return (
      <ComparisonView
        summary={summary}
        predictions={predictions}
        session={session}
        sessionId={sessionId}
      />
    );
  }

  const progress =
    phase === "review" ? 1 : (step + (answers[currentPair?.pair_key] ? 1 : 0)) / pairs.length;

  return (
    <div className="grain relative min-h-dvh overflow-hidden bg-ink text-paper">
      <div className="pointer-events-none absolute inset-0 grid-lines opacity-20" />
      <div className="ambient-orb left-1/2 top-[-20%] h-[520px] w-[520px] -translate-x-1/2 bg-lime" />
      <div className="ambient-orb bottom-[-20%] right-[-10%] h-[420px] w-[420px] bg-sky" />

      <header className="relative z-10 mx-auto flex w-full max-w-[1200px] items-center justify-between px-5 py-6 sm:px-8">
        <Brand />
        <span className="flex items-center gap-2 rounded-full border border-paper/10 bg-paper/[0.03] px-3.5 py-2 text-[9px] uppercase tracking-[0.16em] text-paper/40">
          <LockKeyhole className="h-3 w-3 text-lime" />
          Predictions frozen
        </span>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-[1100px] px-5 pb-20 pt-6 sm:px-8 lg:pt-10">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-lime">
            <Scale className="h-3.5 w-3.5" />
            Reality verification · {shortSession(sessionId)}
          </div>
          <h1 className="mt-5 font-display text-[clamp(2.6rem,6vw,5.2rem)] font-medium leading-[0.92] tracking-[-0.06em]">
            {phase === "review" ? (
              <>
                Check your
                <br />
                <span className="text-gradient-lime">answers.</span>
              </>
            ) : (
              <>
                What do you
                <br />
                <span className="text-gradient-lime">actually prefer?</span>
              </>
            )}
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-sm leading-6 text-paper/50">
            {phase === "review"
              ? "These answers will be compared with the frozen AI snapshot. They will not update the model."
              : "Answer six quick questions. Both and neither are valid. The AI prediction has already been locked, so nothing you choose can change it."}
          </p>
        </div>

        {phase === "questions" ? (
          <>
            <div className="mx-auto mt-10 flex max-w-2xl items-center gap-3">
              <span className="font-mono text-[10px] tracking-[0.14em] text-paper/35">
                {String(step + 1).padStart(2, "0")} / {String(pairs.length).padStart(2, "0")}
              </span>
              <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-paper/10">
                <div
                  className="h-full rounded-full bg-lime transition-all duration-500"
                  style={{ width: `${Math.max(2, progress * 100)}%` }}
                />
              </div>
              <span className="text-[9px] uppercase tracking-[0.14em] text-paper/30">
                {answeredCount} answered
              </span>
            </div>

            <div className="mx-auto mt-6 max-w-2xl rounded-[2rem] border border-paper/12 bg-[#0d100c]/90 p-6 shadow-stage backdrop-blur-xl sm:p-9">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-[9px] uppercase tracking-[0.2em] text-paper/30">
                    Preference question
                  </p>
                  <h2 className="mt-2 font-display text-3xl font-medium tracking-[-0.045em] sm:text-4xl">
                    {currentPair?.pair_label}
                  </h2>
                </div>
                <span className="grid h-10 w-10 place-items-center rounded-full border border-paper/10 bg-paper/[0.03] text-paper/35">
                  <Fingerprint className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-xs text-paper/38">
                Which side sounds more like you? There is no trick answer.
              </p>

              <div className="mt-7 grid gap-3 sm:grid-cols-2">
                {options.map((option) => {
                  const isCategory = option.key === "left" || option.key === "right";
                  const label = isCategory
                    ? option.key === "left"
                      ? currentPair.left_category
                      : currentPair.right_category
                    : option.label;
                  const Icon = option.icon;
                  const selected = answers[currentPair.pair_key] === option.key;
                  return (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => choose(option.key)}
                      className={clsx(
                        "group flex min-h-[78px] items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition duration-200",
                        selected
                          ? "border-lime bg-lime text-ink shadow-[0_0_30px_rgba(216,255,99,0.12)]"
                          : "border-paper/10 bg-paper/[0.025] text-paper/70 hover:border-paper/25 hover:bg-paper/[0.05]"
                      )}
                    >
                      <span
                        className={clsx(
                          "grid h-9 w-9 shrink-0 place-items-center rounded-full border",
                          selected
                            ? "border-ink/20 bg-ink/10 text-ink"
                            : "border-paper/10 bg-paper/[0.03] text-paper/40"
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[9px] uppercase tracking-[0.16em] opacity-50">
                          {isCategory ? "Choose" : "Or"}
                        </span>
                        <span className="mt-0.5 block font-display text-lg font-medium tracking-[-0.025em]">
                          {label}
                        </span>
                      </span>
                      <span
                        className={clsx(
                          "grid h-5 w-5 place-items-center rounded-full border",
                          selected
                            ? "border-ink/25 bg-ink text-lime"
                            : "border-paper/15 text-transparent"
                        )}
                      >
                        <Check className="h-3 w-3" />
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-7 flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={() => setStep((value) => Math.max(0, value - 1))}
                  disabled={step === 0}
                  className="inline-flex items-center gap-2 text-xs font-medium text-paper/40 transition hover:text-paper disabled:opacity-25"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={next}
                  disabled={!answers[currentPair.pair_key]}
                  className="group inline-flex items-center gap-2 rounded-full bg-paper px-5 py-3 text-xs font-bold text-ink transition hover:bg-lime disabled:cursor-not-allowed disabled:opacity-25"
                >
                  {step === pairs.length - 1 ? "Review answers" : "Next question"}
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                </button>
              </div>
            </div>

            <div className="mx-auto mt-5 flex max-w-2xl flex-wrap items-center justify-between gap-3 text-[9px] uppercase tracking-[0.15em] text-paper/25">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3 w-3" />
                Answers stored only after you submit
              </span>
              <span>Both / neither are valid</span>
            </div>
          </>
        ) : (
          <div className="mx-auto mt-10 max-w-2xl">
            <div className="rounded-[2rem] border border-paper/12 bg-[#0d100c] p-6 sm:p-8">
              <div className="flex items-center justify-between gap-4 border-b border-paper/10 pb-5">
                <div>
                  <p className="text-[9px] uppercase tracking-[0.2em] text-paper/30">
                    Review
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-medium tracking-[-0.04em]">
                    Six answers, ready to freeze.
                  </h2>
                </div>
                <span className="grid h-10 w-10 place-items-center rounded-full border border-lime/20 bg-lime/[0.06] text-lime">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
              </div>

              <div className="mt-3 divide-y divide-paper/[0.07]">
                {pairs.map((pair, index) => {
                  const answer = answers[pair.pair_key];
                  const label =
                    answer === "left"
                      ? pair.left_category
                      : answer === "right"
                        ? pair.right_category
                        : answer === "both"
                          ? "Both equally"
                          : answer === "neither"
                            ? "Neither / no preference"
                            : "Not answered";
                  return (
                    <button
                      key={pair.pair_key}
                      type="button"
                      onClick={() => {
                        setStep(index);
                        setPhase("questions");
                      }}
                      className="flex w-full items-center justify-between gap-4 py-3.5 text-left transition hover:opacity-80"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="font-mono text-[9px] text-paper/25">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <div>
                          <p className="text-xs font-medium text-paper/70">
                            {pair.pair_label}
                          </p>
                          <p className="mt-0.5 text-[10px] text-paper/35">{label}</p>
                        </div>
                      </div>
                      <span className="shrink-0 text-[9px] uppercase tracking-[0.13em] text-lime/60">
                        edit
                      </span>
                    </button>
                  );
                })}
              </div>

              {error ? (
                <div className="mt-4 rounded-xl border border-coral/25 bg-coral/[0.07] px-4 py-3 text-xs text-coral">
                  {error}
                </div>
              ) : null}

              <button
                type="button"
                onClick={submit}
                disabled={submitting || answeredCount !== pairs.length}
                className="mt-6 flex w-full items-center justify-between rounded-2xl bg-lime px-5 py-4 text-left text-sm font-bold text-ink transition hover:bg-paper disabled:opacity-35"
              >
                <span className="flex items-center gap-2">
                  <LockKeyhole className="h-4 w-4" />
                  {submitting ? "Submitting answers…" : "Submit & compare"}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <p className="mt-3 text-center text-[9px] uppercase tracking-[0.14em] text-paper/25">
                Predictions are already frozen · answers cannot change them
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function ComparisonView({ summary, predictions, session, sessionId }) {
  const stats = [
    ["Exact matches", summary.matches, "text-lime"],
    ["Partial", summary.partial, "text-amber"],
    ["Mismatches", summary.mismatches, "text-coral"],
    ["Unresolved", summary.unresolved, "text-sky"],
    ["Neutral", summary.neutral_answers, "text-muted"],
  ];

  return (
    <div className="grain relative min-h-dvh overflow-hidden bg-ink text-paper">
      <div className="pointer-events-none absolute inset-0 grid-lines opacity-25" />
      <div className="ambient-orb left-[-10%] top-[-8%] h-[430px] w-[430px] bg-lime" />
      <div className="ambient-orb bottom-[10%] right-[-10%] h-[460px] w-[460px] bg-sky" />

      <header className="relative z-10 mx-auto flex w-full max-w-[1400px] items-center justify-between px-5 py-6 sm:px-8 lg:px-12">
        <Brand />
        <span className="flex items-center gap-2 rounded-full border border-lime/20 bg-lime/[0.05] px-3.5 py-2 text-[9px] uppercase tracking-[0.16em] text-lime">
          <CheckCircle2 className="h-3 w-3" />
          Verification complete
        </span>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-[1200px] px-5 pb-20 pt-6 sm:px-8 lg:pt-12">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-lime">
            <Scale className="h-3.5 w-3.5" />
            Prediction vs reality
          </div>
          <h1 className="mt-5 font-display text-[clamp(3rem,6vw,6rem)] font-medium leading-[0.88] tracking-[-0.065em]">
            {summary.headline}
          </h1>
          <p className="mt-5 max-w-2xl text-sm leading-6 text-paper/50">
            Your answers were compared with the frozen snapshot. The model did
            not see them before predicting, and they were never used to update
            the prediction.
          </p>
        </div>

        <div className="mt-9 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="col-span-2 rounded-2xl border border-lime/20 bg-lime/[0.05] px-4 py-4 sm:col-span-1">
            <p className="text-[9px] uppercase tracking-[0.16em] text-lime/65">
              Agreement
            </p>
            <p className="mt-2 font-display text-4xl font-medium tracking-[-0.05em] text-lime">
              {formatPct(summary.agreement_rate)}
            </p>
            <p className="mt-1 text-[9px] text-paper/30">
              {summary.matches}/{summary.total} exact
            </p>
          </div>
          {stats.map(([label, value, color]) => (
            <div
              key={label}
              className="rounded-2xl border border-paper/10 bg-paper/[0.025] px-4 py-4"
            >
              <p className="text-[9px] uppercase tracking-[0.14em] text-paper/30">
                {label}
              </p>
              <p className={clsx("mt-2 font-display text-3xl font-medium tracking-[-0.04em]", color)}>
                {value}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky/15 bg-sky/[0.035] px-4 py-3 text-[10px] leading-5 text-paper/42">
          <span className="flex items-start gap-2">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky" />
            {summary.note}
          </span>
          <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-sky/60">
            Decisive accuracy {formatPct(summary.decisive_accuracy)} · {summary.decisive_predictions} calls
          </span>
        </div>

        <section className="mt-12">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-paper/10 pb-4">
            <div>
              <p className="text-[9px] uppercase tracking-[0.2em] text-paper/30">
                Per-pair comparison
              </p>
              <h2 className="mt-2 font-display text-3xl font-medium tracking-[-0.04em]">
                Where the model agreed
              </h2>
            </div>
            <div className="flex items-center gap-3 text-[9px] uppercase tracking-[0.14em] text-paper/30">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-lime" />
                AI prediction
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-paper/50" />
                Your answer
              </span>
            </div>
          </div>

          <div className="mt-5 grid gap-3 lg:grid-cols-2">
            {summary.pairs.map((pair) => {
              const meta =
                verificationStatusMeta[pair.status] || verificationStatusMeta.neutral;
              return (
                <div
                  key={pair.pair_key}
                  className="rounded-2xl border border-paper/10 bg-[#0d100c] p-4 sm:p-5"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-[9px] uppercase tracking-[0.16em] text-paper/30">
                        {pair.pair_label}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="rounded-lg border border-paper/10 bg-paper/[0.03] px-2.5 py-1.5 text-[10px] text-paper/60">
                          <span className="mr-1.5 text-paper/25">AI</span>
                          {pair.predicted_label}
                        </span>
                        <ArrowRight className="h-3 w-3 text-paper/20" />
                        <span className="rounded-lg border border-paper/10 bg-paper/[0.03] px-2.5 py-1.5 text-[10px] text-paper/80">
                          <span className="mr-1.5 text-paper/25">You</span>
                          {pair.actual_label}
                        </span>
                      </div>
                    </div>
                    <StatusBadge status={pair.status} label={pair.status_label} />
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-paper/10">
                      <div
                        className="h-full rounded-full bg-lime/60"
                        style={{
                          width: `${Math.round(
                            (pair.predicted_probabilities?.left || 0) * 100
                          )}%`,
                        }}
                      />
                    </div>
                    <span className="font-mono text-[8px] text-paper/25">
                      AI share {Math.round((pair.predicted_probabilities?.left || 0) * 100)} /{" "}
                      {Math.round((pair.predicted_probabilities?.right || 0) * 100)}
                    </span>
                  </div>
                  <p className={clsx("mt-2 text-[9px]", meta.text)}>{pair.status_label}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="mt-10 grid gap-4 rounded-[1.8rem] border border-paper/10 bg-paper/[0.025] p-6 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="flex items-start gap-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-lime/25 bg-lime/10 text-lime">
              <LockKeyhole className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[10px] uppercase tracking-[0.18em] text-lime/70">
                Integrity note
              </p>
              <h2 className="mt-1 font-display text-2xl font-medium tracking-[-0.04em]">
                Predictions were frozen before answers.
              </h2>
              <p className="mt-1.5 max-w-2xl text-xs leading-5 text-paper/42">
                The snapshot was created before this verification screen. Your
                answers were compared against it, not used to retrain it. The
                agreement rate is a small-sample sanity check, not a measure of
                the model's general accuracy.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/results/${sessionId}`}
              className="inline-flex items-center gap-2 rounded-full bg-lime px-5 py-3 text-xs font-bold text-ink transition hover:bg-paper"
            >
              Full profile
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/"
              className="inline-flex items-center rounded-full border border-paper/15 px-5 py-3 text-xs font-medium text-paper/60 transition hover:border-paper/30 hover:text-paper"
            >
              New session
            </Link>
          </div>
        </section>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-paper/10 pt-5 text-[9px] uppercase tracking-[0.16em] text-paper/25">
          <span>Session {shortSession(session?.id || sessionId)}</span>
          <span>Agreement is not causation · 15-clip prototype</span>
        </div>
      </main>
    </div>
  );
}
