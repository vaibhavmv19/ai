export function formatDuration(seconds, { compact = false } = {}) {
  const value = Number(seconds) || 0;
  if (value < 60) {
    return compact ? `${value.toFixed(0)}s` : `${value.toFixed(1)}s`;
  }
  const minutes = Math.floor(value / 60);
  const rest = Math.round(value % 60);
  return `${minutes}m ${rest.toString().padStart(2, "0")}s`;
}

export function formatClock(seconds) {
  const value = Number(seconds) || 0;
  const minutes = Math.floor(value / 60);
  const rest = Math.floor(value % 60);
  return `${minutes}:${rest.toString().padStart(2, "0")}`;
}

export function formatPct(value, digits = 0) {
  const number = Number(value) || 0;
  return `${(number * 100).toFixed(digits)}%`;
}

export function pctNumber(value) {
  return Math.round((Number(value) || 0) * 100);
}

export function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

export function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function shortSession(id) {
  if (!id) return "—";
  return id.slice(0, 8).toUpperCase();
}

export const outcomeMeta = {
  strong: {
    label: "STRONG PREFERENCE",
    short: "STRONG",
    text: "text-lime",
    bg: "bg-lime/10",
    border: "border-lime/30",
    dot: "bg-lime",
    bar: "bg-lime",
  },
  moderate: {
    label: "MODERATE PREFERENCE",
    short: "MODERATE",
    text: "text-amber",
    bg: "bg-amber/10",
    border: "border-amber/30",
    dot: "bg-amber",
    bar: "bg-amber",
  },
  both: {
    label: "BOTH",
    short: "BOTH",
    text: "text-sky",
    bg: "bg-sky/10",
    border: "border-sky/30",
    dot: "bg-sky",
    bar: "bg-sky",
  },
  inconclusive: {
    label: "INCONCLUSIVE",
    short: "INCONCLUSIVE",
    text: "text-muted",
    bg: "bg-white/5",
    border: "border-white/15",
    dot: "bg-muted",
    bar: "bg-muted",
  },
};

export const verificationStatusMeta = {
  match: {
    label: "Match",
    text: "text-lime",
    bg: "bg-lime/10",
    border: "border-lime/30",
  },
  partial: {
    label: "Partial",
    text: "text-amber",
    bg: "bg-amber/10",
    border: "border-amber/30",
  },
  mismatch: {
    label: "Mismatch",
    text: "text-coral",
    bg: "bg-coral/10",
    border: "border-coral/30",
  },
  unresolved: {
    label: "Unresolved",
    text: "text-sky",
    bg: "bg-sky/10",
    border: "border-sky/30",
  },
  neutral: {
    label: "Neutral",
    text: "text-muted",
    bg: "bg-white/5",
    border: "border-white/15",
  },
};

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
