export const DAY = 864e5;

export const ms = (v: number | null | undefined): string =>
  v == null ? "–" : v >= 90_000 ? `${Math.round(v / 60_000)} min` : v >= 1000 ? `${(v / 1000).toFixed(v >= 10_000 ? 0 : 1)} s` : `${Math.round(v)} ms`;

export const n0 = (v: number | null | undefined): string => (v ?? 0).toLocaleString();

export const plural = (n: number, word: string, many?: string): string =>
  `${n0(n)} ${n === 1 ? word : many ?? (/(s|sh|ch|x)$/.test(word) ? word + "es" : word + "s")}`;

export const pctOf = (part: number, whole: number): number => (whole ? Math.round((100 * part) / whole) : 0);

/** The p-th percentile from an already-sorted ascending array (as Excel's PERCENTILE.INC). */
export function percentileSorted(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  const i = (p / 100) * (sorted.length - 1), lo = Math.floor(i), hi = Math.ceil(i);
  return Math.round(sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo));
}

/** The p-th percentile, interpolated between the two nearest values (as Excel's PERCENTILE.INC), so the median of an even count is the middle two's mean. */
export function percentile(vals: number[], p: number): number | null {
  if (!vals.length) return null;
  return percentileSorted([...vals].sort((a, b) => a - b), p);
}

/** The year only when it isn't this year, so a period spanning New Year still reads unambiguously. */
const yearIfNeeded = (d: Date) => (d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" as const } : {});

export const dateTime = (v: string | number): string => {
  const d = new Date(v);
  return d.toLocaleString(undefined, { ...yearIfNeeded(d), month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
};

export const shortDate = (v: string | number): string => {
  const d = new Date(v);
  return d.toLocaleDateString(undefined, { ...yearIfNeeded(d), month: "short", day: "numeric" });
};

const CHANNELS: Record<string, string> = {
  "pva-published-engine-direct": "Agent SDK",
  "pva-autonomous": "Autonomous",
  "pva-studio": "Test pane",
  msteams: "Teams",
  m365copilot: "Microsoft 365 Copilot",
  "m365copilot-agentchat": "Microsoft 365 Copilot",
  directline: "Direct Line",
  webchat: "Web chat",
};

export const channelName = (channel: string | null, design: boolean): string =>
  design ? "Test pane" : CHANNELS[channel ?? ""] ?? (channel ?? "Unknown").replace(/^pva-/, "").replace(/^\w/, (c) => c.toUpperCase());

export function ago(iso: string | null): string {
  if (!iso) return "never";
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / DAY);
  if (d < 1) return "today";
  if (d === 1) return "yesterday";
  if (d < 30) return `${d} days ago`;
  if (d < 365) { const m = Math.floor(d / 30); return `${m} ${m === 1 ? "month" : "months"} ago`; }
  const y = Math.floor(d / 365);
  return `${y} ${y === 1 ? "year" : "years"} ago`;
}

/** "today, 11:47" or "Sep 14". */
export function analyzedWhen(iso: string) {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? `today, ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`
    : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
