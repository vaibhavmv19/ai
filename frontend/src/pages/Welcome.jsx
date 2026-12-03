import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  Eye,
  Fingerprint,
  FlaskConical,
  KeyRound,
  LockKeyhole,
  MousePointer2,
  ScanEye,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import Brand from "../components/Brand";
import { api, lastSessionId, forgetSession } from "../services/api";

const signals = [
  "Watch time",
  "Completion",
  "Likes / dislikes",
  "Replays",
  "Pauses",
  "Scroll speed",
];

const protocol = [
  {
    number: "01",
    title: "Scan the organizer's QR",
    body: "The join page creates one anonymous participant slot for this browser.",
    icon: MousePointer2,
  },
  {
    number: "02",
    title: "Watch the reel",
    body: "15 short clips in a randomised order. No category labels on screen.",
    icon: Activity,
  },
  {
    number: "03",
    title: "The model forms a view",
    body: "Independent Bayesian estimates for both sides of six preference pairs.",
    icon: BrainCircuit,
  },
  {
    number: "04",
    title: "See the frozen reveal",
    body: "Results unlock only after your final clip ends or you finish the set.",
    icon: ScanEye,
  },
];

function resumePath(session) {
  if (session.state === "VERIFIED") return `/verify/${session.id}`;
  if (session.state === "COMPLETED") return `/results/${session.id}`;
  if (session.state === "FINALIZING") return `/learning/${session.id}`;
  return `/feed/${session.id}`;
}

function resumeLabel(session) {
  if (session.state === "VERIFIED" || session.state === "COMPLETED") {
    return "Open my completed results";
  }
  if (session.state === "FINALIZING") {
    return "Resume finalisation";
  }
  return "Resume my participant session";
}

export default function Welcome() {
  const navigate = useNavigate();
  const [resume, setResume] = useState(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");

  useEffect(() => {
    const id = lastSessionId();
    if (!id) return undefined;
    let cancelled = false;
    api
      .getSession(id)
      .then((session) => {
        if (!cancelled) setResume(session);
      })
      .catch(() => {
        forgetSession();
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function openCode(event) {
    event.preventDefault();
    const cleaned = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (cleaned.length < 4) {
      setCodeError("Enter the short code shown under the QR.");
      return;
    }
    setCodeError("");
    navigate(`/join/${cleaned}`);
  }

  return (
    <div className="grain relative min-h-dvh overflow-hidden bg-ink text-paper">
      <div className="pointer-events-none absolute inset-0 grid-lines opacity-35" />
      <div className="ambient-orb left-[-14%] top-[-16%] h-[460px] w-[460px] bg-lime" />
      <div className="ambient-orb bottom-[-24%] right-[-10%] h-[520px] w-[520px] bg-sky" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-lime/30 to-transparent" />

      <header className="relative z-10 mx-auto flex w-full max-w-[1500px] items-center justify-between px-5 py-6 sm:px-8 lg:px-12">
        <Brand />
        <div className="flex items-center gap-3 sm:gap-5">
          <span className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-muted">
            <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-lime" />
            Local-first
          </span>
          <Link
            to="/admin"
            className="inline-flex items-center gap-2 rounded-full border border-paper/12 px-4 py-2 text-[10px] uppercase tracking-[0.16em] text-paper/50 transition hover:border-paper/30 hover:text-paper"
          >
            <Users className="h-3.5 w-3.5" />
            Organizer console
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto grid w-full max-w-[1500px] gap-14 px-5 pb-16 pt-10 sm:px-8 lg:grid-cols-[1.08fr_0.92fr] lg:gap-16 lg:px-12 lg:pb-24 lg:pt-16">
        <section className="flex flex-col justify-between">
          <div>
            <div className="animate-rise inline-flex items-center gap-3 rounded-full border border-lime/20 bg-lime/[0.055] px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-lime">
              <Sparkles className="h-3.5 w-3.5" />
              Multi-participant behavioural study · MVP 1.0
            </div>

            <h1 className="mt-8 font-display text-[clamp(3.6rem,8.3vw,8.6rem)] font-medium leading-[0.85] tracking-[-0.065em]">
              <span className="block animate-rise text-paper">You scroll.</span>
              <span
                className="block animate-rise text-paper/40"
                style={{ animationDelay: "90ms" }}
              >
                We observe.
              </span>
              <span
                className="block animate-rise text-gradient-lime"
                style={{ animationDelay: "180ms" }}
              >
                AI predicts.
              </span>
            </h1>

            <p
              className="mt-8 max-w-xl animate-rise text-base leading-7 text-paper/60 sm:text-lg sm:leading-8"
              style={{ animationDelay: "260ms" }}
            >
              A live behavioural preference experiment for a room full of
              participants. Fifteen short clips, six independent estimates, and
              a transparent reveal — including when the model cannot decide.
            </p>

            <div
              className="mt-9 flex flex-wrap items-center gap-3 animate-rise"
              style={{ animationDelay: "330ms" }}
            >
              {[
                ["15", "clips"],
                ["6", "preference pairs"],
                ["~3", "minutes"],
                ["0", "cloud calls"],
              ].map(([value, label]) => (
                <div
                  key={label}
                  className="flex items-baseline gap-2 rounded-full border border-paper/10 bg-paper/[0.025] px-4 py-2"
                >
                  <span className="font-display text-lg font-medium text-paper">
                    {value}
                  </span>
                  <span className="text-[10px] uppercase tracking-[0.15em] text-muted">
                    {label}
                  </span>
                </div>
              ))}
            </div>

            <div
              className="mt-8 flex flex-col gap-3 animate-rise sm:flex-row sm:items-center"
              style={{ animationDelay: "380ms" }}
            >
              {resume ? (
                <Link
                  to={resumePath(resume)}
                  className="group inline-flex items-center justify-center gap-3 rounded-full bg-lime px-5 py-3.5 text-sm font-bold text-ink transition hover:bg-paper"
                >
                  <Fingerprint className="h-4 w-4" />
                  {resumeLabel(resume)}
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                </Link>
              ) : (
                <span className="inline-flex items-center gap-2 rounded-full border border-paper/10 bg-paper/[0.025] px-4 py-3 text-[11px] leading-5 text-paper/45">
                  <ScanEye className="h-4 w-4 text-lime" />
                  Scan the QR code shown by the organizer to begin.
                </span>
              )}
              <Link
                to="/admin"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-paper/15 px-5 py-3.5 text-xs font-medium text-paper/65 transition hover:border-paper/35 hover:text-paper"
              >
                <Users className="h-3.5 w-3.5" />
                Open dashboard
              </Link>
            </div>
          </div>

          <div
            className="mt-14 animate-rise border-t border-paper/10 pt-6"
            style={{ animationDelay: "420ms" }}
          >
            <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
              <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">
                <Eye className="h-3.5 w-3.5 text-lime" />
                Signals the model reads
              </div>
              {signals.map((signal) => (
                <span
                  key={signal}
                  className="text-[11px] font-medium text-paper/55"
                >
                  {signal}
                </span>
              ))}
            </div>
          </div>
        </section>

        <section
          className="animate-rise lg:pt-4"
          style={{ animationDelay: "180ms" }}
        >
          <div className="relative overflow-hidden rounded-[2rem] border border-paper/12 bg-[#10140f]/80 p-1 shadow-stage backdrop-blur-xl">
            <div className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full bg-lime/10 blur-3xl" />
            <div className="relative rounded-[1.75rem] border border-paper/[0.07] bg-[#0c0f0b] p-6 sm:p-8">
              <div className="flex items-start justify-between gap-5">
                <div>
                  <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-lime">
                    <FlaskConical className="h-3.5 w-3.5" />
                    How the room works
                  </div>
                  <h2 className="mt-3 font-display text-2xl font-medium tracking-[-0.035em] sm:text-3xl">
                    One QR code.
                    <br />
                    Independent sessions.
                  </h2>
                </div>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-paper/10 bg-paper/[0.03]">
                  <BrainCircuit className="h-5 w-5 text-sky" />
                </span>
              </div>

              <div className="mt-6 space-y-1">
                {protocol.map((item, index) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.number}
                      className="group flex gap-4 rounded-2xl px-2 py-3 transition hover:bg-paper/[0.025]"
                    >
                      <div className="relative flex flex-col items-center">
                        <span className="grid h-8 w-8 place-items-center rounded-full border border-paper/12 bg-paper/[0.03] text-paper/60 transition group-hover:border-lime/35 group-hover:text-lime">
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        {index < protocol.length - 1 ? (
                          <span className="mt-1 h-full w-px bg-paper/10" />
                        ) : null}
                      </div>
                      <div className="min-w-0 pb-1">
                        <div className="flex items-baseline gap-2.5">
                          <span className="font-mono text-[9px] tracking-[0.18em] text-muted/70">
                            {item.number}
                          </span>
                          <h3 className="text-sm font-semibold text-paper">
                            {item.title}
                          </h3>
                        </div>
                        <p className="mt-1 text-xs leading-5 text-paper/48">
                          {item.body}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="my-5 h-px bg-paper/10" />

              <form onSubmit={openCode} className="rounded-2xl border border-paper/10 bg-paper/[0.025] p-4">
                <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-paper/60">
                  <KeyRound className="h-3.5 w-3.5 text-lime" />
                  Join with a code
                </div>
                <p className="mt-2 text-[11px] leading-5 text-paper/38">
                  If you cannot scan the board, type the experiment code shown
                  beside the QR.
                </p>
                <div className="mt-3 flex gap-2">
                  <input
                    value={code}
                    onChange={(event) => setCode(event.target.value.toUpperCase())}
                    placeholder="ABC123"
                    maxLength={12}
                    className="min-w-0 flex-1 rounded-xl border border-paper/12 bg-ink px-3.5 py-2.5 font-mono text-sm uppercase tracking-[0.22em] text-paper outline-none transition placeholder:text-paper/20 focus:border-lime/50"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 rounded-xl bg-paper px-4 py-2.5 text-xs font-bold text-ink transition hover:bg-lime"
                  >
                    Join
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                {codeError ? (
                  <p className="mt-2 text-[10px] text-coral">{codeError}</p>
                ) : null}
              </form>

              <div className="mt-4 flex items-center justify-between gap-4 text-[9px] uppercase tracking-[0.14em] text-paper/25">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3 w-3 text-lime/60" />
                  Anonymous slots
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <LockKeyhole className="h-3 w-3" />
                  No account · no cloud
                </span>
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between gap-4 px-2 text-[10px] uppercase tracking-[0.16em] text-muted/55">
            <span>An inference prototype — not a personality test</span>
            <span>Results unlock after completion</span>
          </div>
        </section>
      </main>

      <footer className="relative z-10 mx-auto flex w-full max-w-[1500px] flex-col gap-3 border-t border-paper/10 px-5 py-6 text-[10px] uppercase tracking-[0.18em] text-muted/50 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
        <span>Behavioral AI · Multi-participant classroom study</span>
        <span className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-lime/70" />
          Engagement estimates, not real-world probabilities
        </span>
      </footer>
    </div>
  );
}
