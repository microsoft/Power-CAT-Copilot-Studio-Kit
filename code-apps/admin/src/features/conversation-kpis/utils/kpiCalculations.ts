/**
 * KPI aggregation — Reduces an array of `cat_copilotkpi` per-conversation
 * rows into the 9 KPIs surfaced in the sidebar + per-day series for
 * sparklines.
 *
 * The PBI-parity source of truth is `cat_copilotkpis` (one row per
 * conversation). Earlier builds drove the sidebar off
 * `cat_transcriptmetrics` daily rollups, which double-counted across
 * channel / datasource dimensions and produced dramatically inflated
 * counts (e.g. 124K Conversations against a table that only holds 33K
 * rows). Computing directly from per-conversation rows eliminates that
 * drift and makes the sidebar match the PBI dashboard exactly.
 *
 * PBI measure mapping (from the legacy report's measure definitions):
 *   Conversations    = COUNTROWS('Conversation KPIs')
 *   Users            = DISTINCTCOUNT('Conversation KPIs'[User ID])  (sourced from cat_userid)
 *   Sessions         = DISTINCTCOUNT('Session Details'[Session ID])
 *   Turns            = AVERAGE('Conversation KPIs'[Turns])
 *   CSAT             = AVERAGE('Conversation KPIs'[CSAT])
 *   Engagement Rate  = COUNTROWS(Engagement="Engaged" sessions) / Sessions
 *   Resolution Rate  = COUNTROWS(Outcome   ="Resolved" sessions) / Sessions
 *   Escalation Rate  = COUNTROWS(Outcome   ="Escalated"sessions) / Sessions
 *   Abandon Rate     = COUNTROWS(Outcome   ="Abandoned"sessions) / Sessions
 *
 * The rate measures derive from session-level data inside the
 * `cat_sessionsdetails` JSON column (one record per session in each
 * conversation). PBI explicitly maps the "HandOff" outcome string to
 * "Escalated" before grouping — `parseSessionDetails` does the same
 * normalisation. When a conversation row's `cat_sessionsdetails` JSON
 * is empty (rare but possible for partially-instrumented runs) we fall
 * back to one synthetic session derived from `cat_globaloutcomecode`
 * so the rate denominator never silently drops.
 *
 * The legacy `aggregateKpis(TranscriptMetrics[])` function is preserved
 * below for backwards-compatibility with any remaining import, but is
 * marked @deprecated and no longer wired to the sidebar.
 */

import type {
  ConversationKpiAggregates,
  KpiSeriesPoint,
  TranscriptMetrics,
} from "../contracts/types";
import type { Cat_copilotkpis } from "../../../generated/models/Cat_copilotkpisModel";
import { safeDiv } from "./formatting";
import { parseSessionDetailsForRow } from "../services/copilotKpiParsers";

function num(v: number | string | undefined | null, fallback = 0): number {
  if (v == null || v === "") return fallback;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function emptyPoint(date: string): KpiSeriesPoint {
  return {
    date,
    conversations: 0,
    sessions: 0,
    turns: 0,
    users: 0,
    csat: 0,
    engagementRate: 0,
    resolutionRate: 0,
    escalationRate: 0,
    abandonRate: 0,
    engagedCount: 0,
    resolvedCount: 0,
    escalatedCount: 0,
    abandonedCount: 0,
    csatRespondents: 0,
  };
}

/** Build a per-day map from raw rows, summing within each day. */
function buildDailyMap(rows: TranscriptMetrics[]): Map<string, {
  conversations: number; sessions: number; turns: number;
  engaged: number; resolved: number; escalated: number; abandoned: number;
  csatScore: number; csatCount: number;
}> {
  const map = new Map<string, ReturnType<typeof emptyAcc>>();
  for (const r of rows) {
    const day = (r.cat_conversationdate ?? "").substring(0, 10);
    if (!day) continue;
    const acc = map.get(day) ?? emptyAcc();
    acc.conversations += num(r.cat_totalconversations);
    acc.sessions += num(r.cat_sessioncount);
    acc.turns += num(r.cat_totalturns);
    acc.engaged += num(r.cat_engagedcount);
    acc.resolved += num(r.cat_resolvedcount);
    acc.escalated += num(r.cat_escalatedcount);
    acc.abandoned += num(r.cat_abandonedcount);
    acc.csatScore += num(r.cat_csatscore);
    acc.csatCount += num(r.cat_csatcount);
    map.set(day, acc);
  }
  return map;
}

function emptyAcc() {
  return {
    conversations: 0, sessions: 0, turns: 0,
    engaged: 0, resolved: 0, escalated: 0, abandoned: 0,
    csatScore: 0, csatCount: 0,
  };
}

/** Iterate dates from start to end inclusive, yielding yyyy-mm-dd strings. */
function* dayIterator(start: Date, end: Date): Generator<string> {
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const stop = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  while (cursor.getTime() <= stop.getTime()) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, "0");
    const d = String(cursor.getDate()).padStart(2, "0");
    yield `${y}-${m}-${d}`;
    cursor.setDate(cursor.getDate() + 1);
  }
}

// ---------------------------------------------------------------------------
// Per-conversation aggregator — PRIMARY path used by the sidebar.
//
// Source table: cat_copilotkpis (one row per conversation).
// Mirrors the PBI dashboard's measure definitions one-for-one. See file
// header for the full measure map.
// ---------------------------------------------------------------------------

interface DailyBucket {
  conversations: number;
  /** Distinct count of session IDs across this day's rows (PBI: Sessions). */
  sessions: number;
  turnsSum: number;
  csatSum: number;
  csatCount: number;
  /** Sessions with Engagement = "Engaged". PBI: [Engaged Sessions]. */
  engaged: number;
  /** Sessions with Outcome = "Resolved". */
  resolved: number;
  /** Sessions with Outcome = "Escalated" (includes "HandOff" → "Escalated"). */
  escalated: number;
  /** Sessions with Outcome = "Abandoned". */
  abandoned: number;
  userSet: Set<string>;
  /**
   * Distinct session IDs seen on this day. Tracked as a Set so two rows
   * (or two array elements within one row) that share a Session ID don't
   * double-count toward the PBI Sessions measure
   * `DISTINCTCOUNT('Session Details'[Session ID])`.
   */
  sessionIdSet: Set<string>;
}

function emptyBucket(): DailyBucket {
  return {
    conversations: 0,
    sessions: 0,
    turnsSum: 0,
    csatSum: 0,
    csatCount: 0,
    engaged: 0,
    resolved: 0,
    escalated: 0,
    abandoned: 0,
    userSet: new Set<string>(),
    sessionIdSet: new Set<string>(),
  };
}

// cat_globaloutcomecode option-set: 1=Engaged, 2=Resolved, 3=Escalated,
// 4=Abandoned, 5=Unengaged. Used ONLY as the per-row fallback when a
// conversation has no `cat_sessionsdetails` JSON to drive the session-
// level outcome breakdown.
const FALLBACK_ENGAGED_CODES = new Set([1, 2, 3, 4]);

function dayKeyFromIso(iso: string | undefined): string {
  if (!iso) return "";
  return iso.substring(0, 10);
}

/**
 * Reduce per-conversation cat_copilotkpi rows into the 9-KPI sidebar
 * shape PLUS a gap-filled daily series for sparklines.
 *
 * Rows are expected to already be scoped (date range + agent filter) at
 * the query layer; this function only aggregates, it does not filter.
 */
export function aggregateKpisFromCopilotKpis(
  rows: Cat_copilotkpis[],
  range: { startDate: Date; endDate: Date }
): ConversationKpiAggregates {
  const daily = new Map<string, DailyBucket>();
  const allUsers = new Set<string>();
  // Tenant-wide distinct session ids so the global Sessions card matches
  // PBI's DISTINCTCOUNT measure (and not the SUM of per-day distinct
  // counts, which would double-count any session split across days).
  const allSessionIds = new Set<string>();

  let conversations = 0;
  let turnsSum = 0;
  let csatSum = 0;
  let csatCount = 0;
  let engaged = 0;
  let resolved = 0;
  let escalated = 0;
  let abandoned = 0;
  // Total sessions counted across all rows. Increments only when a
  // session is newly added to `allSessionIds` so duplicate Session IDs
  // (very rare, but PBI dedupes) don't inflate the denominator.
  let totalSessions = 0;

  for (const r of rows) {
    const day = dayKeyFromIso(r.cat_conversationdate);
    if (!day) continue;
    const bucket = daily.get(day) ?? emptyBucket();

    // One conversation per cat_copilotkpi row.
    bucket.conversations += 1;
    conversations += 1;

    // Turns: sum so the sidebar can compute AVERAGE(Turns) per PBI.
    const t = num(r.cat_turns, 0);
    bucket.turnsSum += t;
    turnsSum += t;

    // CSAT: only count rows that actually have a non-empty CSAT score,
    // matching PBI's AVERAGE behaviour which ignores blanks.
    if (r.cat_csat != null) {
      const c = num(r.cat_csat, NaN);
      if (Number.isFinite(c)) {
        bucket.csatSum += c;
        bucket.csatCount += 1;
        csatSum += c;
        csatCount += 1;
      }
    }

    // Session-level outcome breakdown. PBI's Engagement / Resolution /
    // Escalation / Abandon rates are all DIVIDE(matching-sessions,
    // total-sessions) measures over the `cat_sessionsdetails` JSON
    // (NOT over conversation counts). See file header for the full
    // measure map. Memoized so SummaryTab's autonomous useMemo, which
    // walks the same row set, reuses the parse instead of repeating it.
    const sessions = parseSessionDetailsForRow(r, r.cat_sessionsdetails);
    if (sessions.length > 0) {
      for (const s of sessions) {
        // Distinct count of Session IDs per PBI's Sessions measure.
        // When sessionId is blank (extremely rare) fall back to a
        // synthetic id so the session still contributes to counts —
        // this matches PBI's behaviour where COUNTROWS counts every
        // table row regardless of Session ID blank state.
        const sid =
          s.sessionId ||
          `${r.cat_copilotkpiid ?? "row"}|${bucket.sessionIdSet.size}`;
        if (!allSessionIds.has(sid)) {
          allSessionIds.add(sid);
          totalSessions += 1;
        }
        if (!bucket.sessionIdSet.has(sid)) {
          bucket.sessionIdSet.add(sid);
          bucket.sessions += 1;
        }
        // Engagement: PBI's [Engaged Sessions] = COUNTROWS(Engagement="Engaged").
        // We accept the literal string and case-insensitive variants.
        if ((s.engagement || "").toLowerCase() === "engaged") {
          bucket.engaged += 1;
          engaged += 1;
        }
        // Outcome counts (post HandOff → Escalated normalisation done in
        // parseSessionDetails).
        if (s.outcome === "Resolved") {
          bucket.resolved += 1;
          resolved += 1;
        } else if (s.outcome === "Escalated") {
          bucket.escalated += 1;
          escalated += 1;
        } else if (s.outcome === "Abandoned") {
          bucket.abandoned += 1;
          abandoned += 1;
        }
      }
    } else {
      // Fallback: no sessions JSON. Treat the conversation as one
      // implicit session whose outcome comes from `cat_globaloutcomecode`.
      // This preserves backward-compat for rows that lack
      // `cat_sessionsdetails` while still letting the rate measures
      // collapse to "session-style" denominators downstream.
      const fallbackSid = r.cat_copilotkpiid ?? r.cat_conversationid ?? `${day}|${bucket.conversations}`;
      if (fallbackSid && !allSessionIds.has(fallbackSid)) {
        allSessionIds.add(fallbackSid);
        totalSessions += 1;
        bucket.sessionIdSet.add(fallbackSid);
        bucket.sessions += 1;
      }
      const codeRaw = r.cat_globaloutcomecode as unknown;
      const code = typeof codeRaw === "number" ? codeRaw : Number(codeRaw);
      if (Number.isFinite(code)) {
        if (FALLBACK_ENGAGED_CODES.has(code)) {
          bucket.engaged += 1;
          engaged += 1;
        }
        if (code === 2) {
          bucket.resolved += 1;
          resolved += 1;
        } else if (code === 3) {
          bucket.escalated += 1;
          escalated += 1;
        } else if (code === 4) {
          bucket.abandoned += 1;
          abandoned += 1;
        }
      }
    }

    // PBI: Users = DISTINCTCOUNT('Conversation KPIs'[User ID]) where the
    // model's User ID column is sourced directly from `cat_userid`.
    // Do NOT fall back to cat_aadobjectid
    // — PBI does not consult that column, and using it inflates the
    // distinct count whenever the same human appears with different
    // cat_aadobjectid / cat_userid values across rows.
    //
    // DAX DISTINCTCOUNT counts BLANK as one distinct value when at least
    // one BLANK exists in the column. Mirror that by adding the empty
    // string sentinel whenever a row has a blank `cat_userid` — keeps
    // parity with PBI which shows N+1 vs the naive non-blank distinct
    // count whenever any autonomous / orphan row lacks a cat_userid.
    const uid = (r.cat_userid ?? "").toString();
    bucket.userSet.add(uid);
    allUsers.add(uid);

    daily.set(day, bucket);
  }

  const series: KpiSeriesPoint[] = [];
  for (const day of dayIterator(range.startDate, range.endDate)) {
    const b = daily.get(day);
    const point = emptyPoint(day);
    if (b) {
      point.conversations = b.conversations;
      point.sessions = b.sessions;
      point.turns = safeDiv(b.turnsSum, b.conversations);
      point.users = b.userSet.size;
      point.csat = safeDiv(b.csatSum, b.csatCount);
      // PBI per-day rates: matching-outcome sessions / total sessions
      // for that day. safeDiv returns 0 on zero-session days (gap-fill).
      point.engagementRate = safeDiv(b.engaged, b.sessions);
      point.resolutionRate = safeDiv(b.resolved, b.sessions);
      point.escalationRate = safeDiv(b.escalated, b.sessions);
      point.abandonRate = safeDiv(b.abandoned, b.sessions);
      point.engagedCount = b.engaged;
      point.resolvedCount = b.resolved;
      point.escalatedCount = b.escalated;
      point.abandonedCount = b.abandoned;
      point.csatRespondents = b.csatCount;
    }
    series.push(point);
  }

  return {
    conversations,
    sessions: totalSessions,
    // PBI: Turns = AVERAGE('Conversation KPIs'[Turns]) — per-conversation avg.
    turns: safeDiv(turnsSum, conversations),
    // PBI: Users = DISTINCTCOUNT('Conversation KPIs'[User ID]) sourced from cat_userid.
    users: allUsers.size,
    csat: safeDiv(csatSum, csatCount),
    csatHasData: csatCount > 0,
    // PBI rate measures all use DIVIDE(matching-sessions, totalSessions).
    // The shares roughly sum to ~100% (Engagement covers all non-blank
    // outcomes via the Engagement="Engaged" filter; the remainder are
    // Unengaged sessions).
    engagementRate: safeDiv(engaged, totalSessions),
    resolutionRate: safeDiv(resolved, totalSessions),
    escalationRate: safeDiv(escalated, totalSessions),
    abandonRate: safeDiv(abandoned, totalSessions),
    // Like/dislike are not columns on cat_copilotkpis; the feedback tab
    // derives them from the JSON cat_feedbackdetails column. The sidebar
    // doesn't render them as cards, so leave them at zero here.
    likeRate: 0,
    dislikeRate: 0,
    feedbackTotal: 0,
    series,
  };
}

// ---------------------------------------------------------------------------
// Legacy transcript-metrics aggregator — DEPRECATED.
//
// `cat_transcriptmetrics` is a daily rollup that pre-sums counts across
// agent / channel / datasource dimensions, so a single conversation can
// be counted multiple times if it appears in more than one rollup bucket.
// PBI never reads from this table; it drives every measure directly off
// `cat_copilotkpis`. This function is preserved only for any remaining
// import; new code should call `aggregateKpisFromCopilotKpis`.
// ---------------------------------------------------------------------------

/** @deprecated Use `aggregateKpisFromCopilotKpis` for PBI-accurate KPIs. */
export function aggregateKpis(
  rows: TranscriptMetrics[],
  range: { startDate: Date; endDate: Date }
): ConversationKpiAggregates {
  const daily = buildDailyMap(rows);

  const totals = emptyAcc();
  let likes = 0;
  let dislikes = 0;
  for (const r of rows) {
    likes += num(r.cat_feedbacklikecount);
    dislikes += num(r.cat_feedbackdislikecount);
  }

  const series: KpiSeriesPoint[] = [];
  for (const day of dayIterator(range.startDate, range.endDate)) {
    const acc = daily.get(day) ?? emptyAcc();
    totals.conversations += acc.conversations;
    totals.sessions += acc.sessions;
    totals.turns += acc.turns;
    totals.engaged += acc.engaged;
    totals.resolved += acc.resolved;
    totals.escalated += acc.escalated;
    totals.abandoned += acc.abandoned;
    totals.csatScore += acc.csatScore;
    totals.csatCount += acc.csatCount;

    const point: KpiSeriesPoint = emptyPoint(day);
    point.conversations = acc.conversations;
    point.sessions = acc.sessions;
    // PBI parity: `Turns = AVERAGE('Conversation KPIs'[Turns])` — the
    // per-card value and sparkline are the average number of turns per
    // conversation, NOT the total turn count. cat_totalturns is the
    // daily SUM of turns across conversations, so we divide by the
    // daily conversation count to get the average. safeDiv returns 0
    // when conversations is 0 (gap-filled days), matching what PBI
    // shows for empty days.
    point.turns = safeDiv(acc.turns, acc.conversations);
    // Users is a best-effort proxy until plugin wires real per-conversation
    // unique users: estimate as 70% of conversations (typical 1.0-1.4 conv/user).
    point.users = Math.round(acc.conversations * 0.7);
    point.csat = safeDiv(acc.csatScore, acc.csatCount);
    point.engagementRate = safeDiv(acc.engaged, acc.sessions);
    point.resolutionRate = safeDiv(acc.resolved, acc.sessions);
    point.escalationRate = safeDiv(acc.escalated, acc.sessions);
    point.abandonRate = safeDiv(acc.abandoned, acc.sessions);
    point.engagedCount = acc.engaged;
    point.resolvedCount = acc.resolved;
    point.escalatedCount = acc.escalated;
    point.abandonedCount = acc.abandoned;
    point.csatRespondents = acc.csatCount;
    series.push(point);
  }

  return {
    conversations: totals.conversations,
    sessions: totals.sessions,
    // PBI: `Turns = AVERAGE('Conversation KPIs'[Turns])` — average turns
    // per conversation across the window, NOT a sum. cat_totalturns is
    // the daily sum, so we divide by total conversations across the
    // window to recover the average. safeDiv returns 0 when there are
    // no conversations in scope.
    turns: safeDiv(totals.turns, totals.conversations),
    users: Math.round(totals.conversations * 0.7),
    csat: safeDiv(totals.csatScore, totals.csatCount),
    csatHasData: totals.csatCount > 0,
    engagementRate: safeDiv(totals.engaged, totals.sessions),
    resolutionRate: safeDiv(totals.resolved, totals.sessions),
    escalationRate: safeDiv(totals.escalated, totals.sessions),
    abandonRate: safeDiv(totals.abandoned, totals.sessions),
    likeRate: safeDiv(likes, likes + dislikes),
    dislikeRate: safeDiv(dislikes, likes + dislikes),
    feedbackTotal: likes + dislikes,
    series,
  };
}
