import clsx from "clsx";
import { outcomeMeta } from "../utils/format";

export default function OutcomeBadge({ outcome, label, className }) {
  const meta = outcomeMeta[outcome] || outcomeMeta.inconclusive;
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em]",
        meta.bg,
        meta.border,
        meta.text,
        className
      )}
    >
      <span className={clsx("h-1.5 w-1.5 rounded-full", meta.dot)} />
      {label || meta.label}
    </span>
  );
}
