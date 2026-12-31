/**
 * Number / date / rate formatting helpers for the Conversation KPIs page.
 *
 * Intentionally duplicated from agent-insights-hub/utils so the two features
 * stay decoupled. Keep the API in sync if either side changes.
 */

/** Safe division — returns 0 when denominator is 0. */
export function safeDiv(num: number, den: number, fallback: number = 0): number {
  if (!den) return fallback;
  return num / den;
}

/** Format integer with locale grouping, compacted past 100K. */
export function formatCompact(n: number | undefined | null): string {
  const v = Number(n ?? 0);
  if (!isFinite(v)) return "0";
  if (v < 1_000) return v.toLocaleString();
  if (v < 100_000) return Math.round(v).toLocaleString();
  if (v < 1_000_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  if (v < 1_000_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  return `${(v / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
}

/**
 * Format integer with locale grouping and NO compaction (e.g. 162,500
 * instead of 162.5K). Used by the sidebar KPI cards for headline counts
 * (Conversations, Sessions, Users) where the PBI dashboard shows the
 * full grouped number — "complete value" rather than a K/M/B summary.
 */
export function formatNumber(n: number | undefined | null): string {
  const v = Number(n ?? 0);
  if (!isFinite(v)) return "0";
  return Math.round(v).toLocaleString();
}

/** Format 0..1 ratio as "%" (defaults to 2 decimals to match PBI). */
export function formatRate(ratio: number, decimals: number = 2): string {
  if (!isFinite(ratio)) return "—";
  return `${(ratio * 100).toFixed(decimals)}%`;
}

/** Format CSAT 0..5 score with 2 decimals, or em dash if no data. */
export function formatCsat(score: number, hasData: boolean): string {
  if (!hasData) return "—";
  return score.toFixed(2);
}

/** ISO yyyy-mm-dd -> "MMM d" (Apr 18). */
export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Format a Date as yyyy-mm-dd for OData. */
export function formatDateForOData(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Format a duration expressed in seconds as `Nnn sec` to match the live
 * PBI dashboard exactly (e.g. `306 sec`, not `5:06`). PBI's autonomous
 * "Average duration" card renders the raw second count followed by the
 * literal " sec" suffix, regardless of how large the value is, so we
 * mirror that verbatim here. Returns "—" when the input is not a
 * finite, non-negative number so callers can pass `NaN` to indicate
 * "no data".
 */
export function formatDurationSeconds(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return "—";
  return `${Math.round(seconds)} sec`;
}
