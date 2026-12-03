import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  Check,
  CircleDot,
  Clock3,
  Fingerprint,
  FlaskConical,
  LockKeyhole,
  ScanEye,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";
import clsx from "clsx";
import Brand from "../components/Brand";
import { ErrorPanel, PageLoader } from "../components/UIStates";
import {
  api,
  clientToken,
  joinMemory,
  rememberParticipant,
} from "../services/api";

const protocol = [
  {
    title: "15 short clips",
    body: "A randomised reel. Watch, scroll, like, dislike, pause or replay.",
    icon: ScanEye,
  },
  {
    title: "Six preference pairs",
    body: "Engagement is estimated independently for each side.",
    icon: BrainCircuit,
  },
  {
    title: "A cautious reveal",
    body: "Both and inconclusive stay visible. No winner is invented.",
    icon: Sparkles,
  },
];

function routeFor(participant) {
  if (!participant) return null;
  if (participant.state === "VERIFIED") return `/verify/${participant.id}`;
  if (participant.state === "COMPLETED") return `/results/${participant.id}`;
  if (participant.state === "FINALIZING") return `/learning/${participant.id}`;
  if (participant.state === "IN_PROGRESS") return `/feed/${participant.id}`;
  return null;
}

export default function Join() {
  const { code } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Per-participant QR links carry their own slot token.
  const inviteToken = searchParams.get("invite");
  const [info, setInfo] = useState(null);
  const [participant, setParticipant] = useState(null);
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState("");
  const [status, setStatus] = useState("");

  async function register() {
    setLoading(true);
    setError("");
    setBlocked("");
    try {
      const memory = joinMemory(code);
      const token = inviteToken || memory?.token || clientToken();
      const [infoData, joinData] = await Promise.all([
        api.getJoinInfo(code),
        api.joinExperiment(code, token),
      ]);
      setInfo(infoData);
      const next = joinData.participant;
      setParticipant(next);
      setStatus(joinData.experiment?.status || infoData.experiment?.status || "");
      rememberParticipant(next.id, joinData.client_token, code);
      const path = routeFor(next);
      if (path) {
        navigate(path, { replace: true });
      }
    } catch (err) {
      if (err?.status === 409) {
        setBlocked(
          err?.detail?.message ||
            "This experiment is not accepting participants right now."
        );
      } else if (err?.status === 404) {
        setError("This join code does not match an experiment.");
      } else {
        setError(
          err?.message ||
            "Could not reach the experiment. Check that the local server is running."
        );
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    register();
    // The join token is stable, so this is safe to retry. The invite token is a
    // dependency too, so opening a second participant QR in the same tab
    // switches to that participant instead of resuming the previous one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, inviteToken]);

  async function begin() {
    if (!consent || starting || !participant) return;
    setStarting(true);
    setError("");
    try {
      const session = await api.startParticipant(participant.id, true);
      rememberParticipant(session.id, joinMemory(code)?.token, code);
      navigate(`/feed/${session.id}`, { replace: true });
    } catch (err) {
      setError(
        err?.message ||
          "The experiment could not start. Ask the organizer to check the session."
      );
      setStarting(false);
    }
  }

  if (loading) return <PageLoader label="Joining the experiment" />;
  if (error) {
    return (
      <ErrorPanel
        title="This join link could not be opened."
        message={error}
        onRetry={register}
        backTo="/"
        backLabel="Back to project home"
      />
    );
  }
  if (blocked) {
    return (
      <div className="grain grid min-h-dvh place-items-center bg-ink px-5 text-paper">
        <div className="w-full max-w-lg rounded-[2rem] border border-amber/25 bg-amber/[0.045] p-8 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-amber/30 bg-amber/10 text-amber">
            <LockKeyhole className="h-5 w-5" />
          </span>
          <h1 className="mt-6 font-display text-3xl font-medium">
            The experiment is not accepting joins.
          </h1>
          <p className="mt-3 text-sm leading-6 text-paper/55">{blocked}</p>
          <p className="mt-2 text-[10px] uppercase tracking-[0.16em] text-paper/30">
            Ask the organizer to start or resume the round.
          </p>
          <button
            type="button"
            onClick={register}
            className="mt-7 inline-flex items-center gap-2 rounded-full border border-paper/15 px-5 py-2.5 text-xs font-semibold text-paper/70 transition hover:border-paper/35 hover:text-paper"
          >
            Check again
          </button>
        </div>
      </div>
    );
  }

  const experiment = info?.experiment;
  const paused = status === "PAUSED";
  const closed = status === "CLOSED";
  const canStart = status === "ACTIVE" && !paused && !closed;

  return (
    <div className="grain relative min-h-dvh overflow-hidden bg-ink text-paper">
      <div className="pointer-events-none absolute inset-0 grid-lines opacity-25" />
      <div className="ambient-orb left-[-16%] top-[-18%] h-[440px] w-[440px] bg-lime" />
      <div className="ambient-orb bottom-[-22%] right-[-12%] h-[480px] w-[480px] bg-sky" />

      <header className="relative z-10 mx-auto flex w-full max-w-[1100px] items-center justify-between px-5 py-5 sm:px-8">
        <Brand />
        <span className="inline-flex items-center gap-2 rounded-full border border-paper/10 bg-paper/[0.03] px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-paper/45">
          <UserRound className="h-3 w-3 text-lime" />
          {participant?.display_name || "Anonymous participant"}
        </span>
      </header>

      <main className="relative z-10 mx-auto grid w-full max-w-[1100px] items-center gap-8 px-5 pb-14 pt-4 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12 lg:pt-8">
        <section>
          <div className="inline-flex items-center gap-2 rounded-full border border-lime/20 bg-lime/[0.055] px-3.5 py-2 text-[9px] font-semibold uppercase tracking-[0.2em] text-lime">
            <CircleDot className="h-3 w-3" />
            Live behavioural experiment
          </div>
          <h1 className="mt-6 font-display text-[clamp(2.7rem,7vw,5.4rem)] font-medium leading-[0.9] tracking-[-0.06em]">
            You scroll.
            <br />
            <span className="text-paper/35">The model infers.</span>
            <br />
            <span className="text-gradient-lime">You see why.</span>
          </h1>
          <p className="mt-6 max-w-xl text-sm leading-6 text-paper/55 sm:text-base sm:leading-7">
            {info?.purpose ||
              "A short behavioural preference experiment. Fifteen anonymous clips, six independent estimates, and an explicit uncertainty check."}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-2 rounded-full border border-paper/10 bg-paper/[0.025] px-3.5 py-2 text-[10px] uppercase tracking-[0.14em] text-paper/45">
              <FlaskConical className="h-3 w-3 text-lime" />
              {experiment?.code || code}
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-paper/10 bg-paper/[0.025] px-3.5 py-2 text-[10px] uppercase tracking-[0.14em] text-paper/45">
              <ScanEye className="h-3 w-3 text-sky" />
              {info?.total_videos || 15} clips
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-paper/10 bg-paper/[0.025] px-3.5 py-2 text-[10px] uppercase tracking-[0.14em] text-paper/45">
              <Clock3 className="h-3 w-3 text-amber" />
              ~3 minutes
            </span>
          </div>

          <div className="mt-8 space-y-2.5 border-t border-paper/10 pt-6">
            {protocol.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-3">
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full border border-paper/10 bg-paper/[0.025] text-lime/80">
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-paper/80">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-5 text-paper/38">
                      {item.body}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="relative overflow-hidden rounded-[2rem] border border-paper/12 bg-[#10140f]/85 p-1 shadow-stage backdrop-blur-xl">
          <div className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full bg-lime/10 blur-3xl" />
          <div className="relative rounded-[1.75rem] border border-paper/[0.07] bg-[#0c0f0b] p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.2em] text-lime">
                  <Fingerprint className="h-3.5 w-3.5" />
                  Your anonymous slot
                </div>
                <h2 className="mt-2 font-display text-3xl font-medium tracking-[-0.045em]">
                  {participant?.display_name || "Participant"}
                </h2>
                <p className="mt-1.5 text-[11px] leading-5 text-paper/38">
                  No name, account or login. This slot belongs to this browser
                  and resumes automatically after a refresh.
                </p>
              </div>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-lime/20 bg-lime/[0.06] text-lime">
                <ShieldCheck className="h-5 w-5" />
              </span>
            </div>

            {paused || closed ? (
              <div className="mt-5 rounded-2xl border border-amber/20 bg-amber/[0.05] px-4 py-3 text-xs leading-5 text-amber/80">
                {closed
                  ? "This round is closed. Your slot is safe; ask the organizer for the next QR code."
                  : "The organizer has paused this round. Your slot is safe; try again when the experiment resumes."}
              </div>
            ) : null}

            <div className="my-5 h-px bg-paper/10" />

            <div className="rounded-2xl border border-paper/10 bg-paper/[0.025] p-4">
              <div className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.18em] text-paper/60">
                <ShieldCheck className="h-3.5 w-3.5 text-lime" />
                What is recorded
              </div>
              <p className="mt-2.5 text-[11px] leading-5 text-paper/45">
                Visible playback, completion, likes/dislikes, replays, pauses and
                scroll timing. No camera, microphone, name, precise location or
                sensitive-trait inference. Predictions stay hidden until your
                session is frozen.
              </p>
            </div>

            <label className="group mt-4 flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={consent}
                onChange={(event) => setConsent(event.target.checked)}
                className="peer sr-only"
              />
              <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border border-paper/25 bg-ink transition peer-checked:border-lime peer-checked:bg-lime peer-focus-visible:ring-2 peer-focus-visible:ring-lime peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-ink">
                <Check
                  className={clsx(
                    "h-3.5 w-3.5 text-ink transition",
                    consent ? "scale-100 opacity-100" : "scale-75 opacity-0"
                  )}
                />
              </span>
              <span className="text-[11px] leading-5 text-paper/55">
                I understand this is a short experimental estimate, not a
                validated personality assessment, and I consent to behavioural
                interaction tracking in this session.
              </span>
            </label>

            {error ? (
              <div className="mt-4 rounded-xl border border-coral/25 bg-coral/[0.07] px-4 py-3 text-xs leading-5 text-coral">
                {error}
              </div>
            ) : null}

            <button
              type="button"
              onClick={begin}
              disabled={!consent || starting || !canStart}
              className="group mt-5 flex w-full items-center justify-between rounded-2xl bg-lime px-5 py-4 text-left text-sm font-bold text-ink transition hover:bg-paper disabled:cursor-not-allowed disabled:opacity-30"
            >
              <span className="flex items-center gap-3">
                <Activity className="h-4 w-4" />
                {starting
                  ? "Opening your reel…"
                  : paused
                    ? "Paused by organizer"
                    : closed
                      ? "Round closed"
                      : "Start experiment"}
              </span>
              <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
            </button>

            <div className="mt-4 flex items-center justify-between gap-3 text-[9px] uppercase tracking-[0.14em] text-paper/25">
              <span className="inline-flex items-center gap-1.5">
                <LockKeyhole className="h-3 w-3" />
                Local only
              </span>
              <span>Results unlock after completion</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 mx-auto flex w-full max-w-[1100px] flex-col gap-2 border-t border-paper/10 px-5 py-5 text-[9px] uppercase tracking-[0.16em] text-paper/25 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <span>Behavioral AI · {experiment?.title || "Live study"}</span>
        <Link to="/" className="transition hover:text-paper/60">
          Project home
        </Link>
      </footer>
    </div>
  );
}
