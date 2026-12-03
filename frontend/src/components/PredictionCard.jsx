import { useId, useState } from "react";
import clsx from "clsx";
import {
  ChevronDown,
  Eye,
  Info,
  Minus,
  Plus,
  RotateCcw,
  ThumbsDown,
  ThumbsUp,
  Timer,
} from "lucide-react";
import OutcomeBadge from "./OutcomeBadge";
import { formatPct, outcomeMeta } from "../utils/format";

function FactorIcon({ impact }) {
  if (impact === "positive") {
    return (
      <span className="grid h-6 w-6 place-items-center rounded-full border border-lime/25 bg-lime/10 text-lime">
        <Plus className="h-3 w-3" />
      </span>
    );
  }
  if (impact === "negative") {
    return (
      <span className="grid h-6 w-6 place-items-center rounded-full border border-coral/25 bg-coral/10 text-coral">
        <Minus className="h-3 w-3" />
      </span>
    );
  }
  return (
    <span className="grid h-6 w-6 place-items-center rounded-full border border-paper/12 bg-paper/[0.04] text-paper/40">
      <Info className="h-3 w-3" />
    </span>
  );
}

function ReactionIcon({ reaction }) {
  if (reaction === "like") return <ThumbsUp className="h-3 w-3 text-lime" />;
  if (reaction === "dislike") return <ThumbsDown className="h-3 w-3 text-coral" />;
  return <span className="h-1 w-1 rounded-full bg-paper/25" />;
}

export default function PredictionCard({ pair, index = 0 }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const meta = outcomeMeta[pair.outcome] || outcomeMeta.inconclusive;
  const leftPct = Math.round((pair.probabilities?.left || 0) * 100);
  const rightPct = 100 - leftPct;
  const left = pair.engagement?.left;
  const right = pair.engagement?.right;
  const explanation = pair.explanation || {};
  const factors = explanation.factors || [];
  const relevantVideos = explanation.relevant_videos || [];
  const certainty =
    pair.outcome === "inconclusive"
      ? "Not enough signal"
      : `${Math.round((pair.confidence || 0) * 100)}% model certainty`;

  return (
    <article
      className={clsx(
        "group relative overflow-hidden rounded-[1.6rem] border bg-[#0d100c] p-5 transition duration-300 hover:border-paper/20 sm:p-6",
        meta.border
      )}
    >
      <div
        className={clsx(
          "pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full opacity-[0.09] blur-3xl",
          meta.bar
        )}
      />
      <div className="relative">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[9px] tracking-[0.18em] text-paper/25">
                PAIR {String(index + 1).padStart(2, "0")}
              </span>
              <span className="h-px w-5 bg-paper/15" />
              <span className="text-[9px] uppercase tracking-[0.14em] text-paper/35">
                frozen snapshot
              </span>
            </div>
            <h3 className="mt-2 font-display text-xl font-medium tracking-[-0.035em] text-paper sm:text-2xl">
              {pair.pair_label}
            </h3>
          </div>
          <OutcomeBadge outcome={pair.outcome} />
        </div>

        <div className="mt-6 flex items-end justify-between gap-4">
          <div>
            <p className="text-[10px] uppercase tracking-[0.18em] text-paper/35">
              Model call
            </p>
            <p className={clsx("mt-1 font-display text-3xl font-medium tracking-[-0.05em]", meta.text)}>
              {pair.headline}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-[0.16em] text-paper/30">
              evidence weight
            </p>
            <p className="mt-1 font-mono text-sm text-paper/65">
              {Math.round(explanation.effective_evidence || 0)}
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-3">
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-paper/80">{pair.left_category}</span>
              <span className="font-mono text-[11px] text-paper/55">{leftPct}%</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-paper/[0.08]">
              <div
                className="h-full rounded-full bg-lime/85 transition-all duration-700"
                style={{ width: `${Math.max(2, leftPct)}%` }}
              />
            </div>
            {left ? (
              <p className="mt-1.5 font-mono text-[9px] tracking-[0.06em] text-paper/28">
                90% interval {formatPct(left.ci_low)}–{formatPct(left.ci_high)}
              </p>
            ) : null}
          </div>
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-paper/80">{pair.right_category}</span>
              <span className="font-mono text-[11px] text-paper/55">{rightPct}%</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-paper/[0.08]">
              <div
                className="h-full rounded-full bg-sky/80 transition-all duration-700"
                style={{ width: `${Math.max(2, rightPct)}%` }}
              />
            </div>
            {right ? (
              <p className="mt-1.5 font-mono text-[9px] tracking-[0.06em] text-paper/28">
                90% interval {formatPct(right.ci_low)}–{formatPct(right.ci_high)}
              </p>
            ) : null}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-paper/[0.07] bg-paper/[0.02] px-3 py-2">
          <span className="text-[9px] uppercase tracking-[0.14em] text-paper/30">
            Estimated engagement
          </span>
          <span className="flex flex-wrap items-center gap-3 font-mono text-[9px] text-paper/50">
            <span>
              {pair.left_category}{" "}
              <span className="text-paper/80">{formatPct(left?.mean || 0)}</span>
            </span>
            <span className="h-2.5 w-px bg-paper/15" />
            <span>
              {pair.right_category}{" "}
              <span className="text-paper/80">{formatPct(right?.mean || 0)}</span>
            </span>
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-paper/10 pt-4 text-[10px] text-paper/38">
          <span className="inline-flex items-center gap-1.5">
            <span className={clsx("h-1.5 w-1.5 rounded-full", meta.dot)} />
            {certainty}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Eye className="h-3 w-3" />
            {explanation.observed_categories || 0}/2 sides observed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Timer className="h-3 w-3" />
            {Math.round(explanation.effective_evidence || 0)} evidence weight
          </span>
        </div>

        <div
          className={clsx(
            "mt-3 flex items-start gap-2 rounded-lg border px-3 py-2.5",
            pair.outcome === "inconclusive"
              ? "border-amber/20 bg-amber/[0.04]"
              : pair.outcome === "both"
                ? "border-sky/20 bg-sky/[0.04]"
                : "border-sky/15 bg-sky/[0.03]"
          )}
        >
          <Info className="mt-0.5 h-3 w-3 shrink-0 text-sky/70" />
          <p className="text-[10px] leading-4 text-paper/42">
            {explanation.uncertainty_note ||
              (pair.outcome === "inconclusive"
                ? "Insufficient evidence to choose a side. The model does not force a winner."
                : "Short-session estimate. Treat this as a tentative signal, not a fixed preference.")}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={panelId}
          className="mt-4 flex w-full items-center justify-between rounded-xl border border-paper/10 bg-paper/[0.025] px-3.5 py-2.5 text-left text-[10px] font-semibold uppercase tracking-[0.14em] text-paper/55 transition hover:border-paper/20 hover:text-paper"
        >
          Why this prediction
          <ChevronDown
            className={clsx("h-4 w-4 transition-transform", open && "rotate-180")}
          />
        </button>

        <div
          id={panelId}
          className={clsx(
            "grid transition-all duration-500 ease-out",
            open ? "mt-4 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="space-y-4 rounded-xl border border-paper/[0.08] bg-black/20 p-4">
              <p className="text-xs leading-5 text-paper/55">{explanation.summary}</p>

              <div className="space-y-2">
                {factors.map((factor, factorIndex) => (
                  <div
                    key={`${factor.label}-${factorIndex}`}
                    className="flex items-start gap-2.5"
                  >
                    <FactorIcon impact={factor.impact} />
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-paper/75">
                        {factor.label}
                      </p>
                      <p className="mt-0.5 text-[10px] leading-4 text-paper/38">
                        {factor.detail}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[9px] uppercase tracking-[0.18em] text-paper/30">
                    Relevant clips
                  </p>
                  <p className="text-[9px] text-paper/25">observed signals</p>
                </div>
                <div className="space-y-1.5">
                  {relevantVideos.map((video) => (
                    <div
                      key={`${video.category}-${video.clip}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-paper/[0.06] bg-paper/[0.02] px-2.5 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="font-mono text-[9px] text-paper/30">
                          {video.clip}
                        </span>
                        <span className="truncate text-[10px] font-medium text-paper/65">
                          {video.category}
                        </span>
                        {!video.available ? (
                          <span className="text-[8px] uppercase tracking-[0.12em] text-coral/70">
                            missing
                          </span>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-3 text-[9px] text-paper/35">
                        <span className="inline-flex items-center gap-1">
                          <ReactionIcon reaction={video.reaction} />
                          {video.reaction !== "none" ? video.reaction : "—"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <RotateCcw className="h-2.5 w-2.5" />
                          {video.replays}
                        </span>
                        <span className="w-9 text-right font-mono">
                          {Math.round(video.watched_seconds * 10) / 10}s
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-sky/15 bg-sky/[0.035] px-3 py-2.5">
                <p className="text-[9px] font-semibold uppercase tracking-[0.15em] text-sky/70">
                  Uncertainty
                </p>
                <p className="mt-1 text-[10px] leading-4 text-paper/42">
                  {explanation.uncertainty_note}
                </p>
              </div>

              <p className="text-[9px] leading-4 text-paper/25">
                {explanation.method_note}
              </p>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
