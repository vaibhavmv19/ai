import { LoaderCircle, RotateCcw, TriangleAlert } from "lucide-react";
import { Link } from "react-router-dom";

export function PageLoader({ label = "Loading experiment", dark = true }) {
  return (
    <div
      className={
        dark
          ? "grid min-h-dvh place-items-center bg-ink text-paper"
          : "grid min-h-dvh place-items-center bg-paper text-ink"
      }
    >
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="relative grid h-14 w-14 place-items-center">
          <span className="absolute inset-0 animate-spin-slow rounded-full border border-dashed border-lime/40" />
          <span className="absolute inset-2 rounded-full border border-sky/30" />
          <LoaderCircle className="h-5 w-5 animate-spin text-lime" />
        </span>
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-muted">
          {label}
        </p>
      </div>
    </div>
  );
}

export function InlineLoader({ label = "Working" }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-muted">
      <LoaderCircle className="h-4 w-4 animate-spin" />
      {label}
    </span>
  );
}

export function ErrorPanel({
  title = "Something interrupted the experiment.",
  message,
  onRetry,
  backTo = "/",
  backLabel = "Back to welcome",
}) {
  return (
    <div className="grid min-h-dvh place-items-center bg-ink px-6 text-paper">
      <div className="w-full max-w-lg rounded-3xl border border-coral/25 bg-coral/[0.045] p-8 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-coral/30 bg-coral/10 text-coral">
          <TriangleAlert className="h-5 w-5" />
        </span>
        <h1 className="mt-6 font-display text-3xl font-medium">{title}</h1>
        {message ? (
          <p className="mt-3 text-sm leading-6 text-paper/65">{message}</p>
        ) : null}
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-2 rounded-full bg-lime px-5 py-2.5 text-sm font-semibold text-ink transition hover:bg-paper"
            >
              <RotateCcw className="h-4 w-4" />
              Try again
            </button>
          ) : null}
          <Link
            to={backTo}
            className="inline-flex items-center rounded-full border border-paper/15 px-5 py-2.5 text-sm font-medium text-paper/75 transition hover:border-paper/35 hover:text-paper"
          >
            {backLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
