import { Link } from "react-router-dom";
import clsx from "clsx";

export default function Brand({ to = "/", compact = false, className }) {
  return (
    <Link
      to={to}
      className={clsx(
        "group inline-flex items-center gap-3 text-paper",
        className
      )}
      aria-label="Behavioral AI home"
    >
      <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full border border-paper/20 bg-paper/[0.03] transition group-hover:border-lime/50">
        <span className="absolute h-[19px] w-[19px] rounded-full border border-lime/55 transition-transform duration-500 group-hover:rotate-45" />
        <span className="absolute h-[9px] w-[9px] rounded-full border border-sky/70" />
        <span className="h-[3px] w-[3px] rounded-full bg-lime shadow-[0_0_10px_#d8ff63]" />
      </span>
      <span className="leading-none">
        <span
          className={clsx(
            "font-display block font-semibold tracking-[0.16em] text-paper",
            compact ? "text-[11px]" : "text-xs"
          )}
        >
          BEHAVIORAL
        </span>
        <span
          className={clsx(
            "mt-1 block font-display font-medium tracking-[0.32em] text-lime",
            compact ? "text-[9px]" : "text-[10px]"
          )}
        >
          AI / LAB
        </span>
      </span>
    </Link>
  );
}
