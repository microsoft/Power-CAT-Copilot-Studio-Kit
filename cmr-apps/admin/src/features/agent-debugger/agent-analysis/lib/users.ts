// People metrics for the Users view. A person is a Microsoft Entra object id (digest `user`, never a name).
// Anonymous channels (web chat, Direct Line, voice) carry none and are counted apart; trigger-fired runs aren't people.
// Everything is measured from the first day with a conversation, not the period's start: transcripts are deleted after
// a while (30 days by default), so the start of a long period has no data, and counting it would make averages smaller
// and leave retention's first half empty.
import type { ConversationDigest } from "../models/AgentAnalysis";
import { isAutonomous } from "./analysis";
import { DAY } from "./format";

/** Sessions in 30 days that make someone a power user. */
export const POWER_SESSIONS = 5;

export interface UserStats {
  /** Conversations by people: identified plus anonymous. */
  sessions: number;
  anonymous: number;
  users: number;
  /** The first day measured: the period's first day with a conversation. */
  from: number;
  /** Users first seen in each 7-day week, counted back from the period's last day, oldest first. The oldest may be shorter. */
  newByWeek: { start: number; n: number }[];
  /** The last 5 of `newByWeek`, up to the week of the last conversation. */
  recentWeeks: { start: number; n: number }[];
  /** Users first seen in the period's last 7 days. */
  newRecent: number;
  /**
   * New users in the last week against the week before, %. Null with fewer than three weeks or nobody new the week
   * before: the first week counts everyone who came back, not only new people, so it isn't compared.
   */
  growth: number | null;
  dau: number;
  wau: number;
  mau: number;
  /** DAU / MAU, %. */
  stickiness: number;
  /** User messages in all people's conversations. */
  queries: number;
  queriesPerUser: number;
  queriesPerSession: number;
  sessionsPerUser: number;
  /** Average days a user was active in a week they used the agent. */
  daysPerWeek: number;
  /** Users with more than one session, %. */
  repeat: number;
  /** Users averaging POWER_SESSIONS or more sessions per 30 days, %. */
  power: number;
  /** Users of the first half who came back in the second half, %; null with under two days or nobody in the first half. */
  retention: number | null;
  /** Distinct users per day, oldest first. */
  daily: { day: number; n: number }[];
}

const dayOf = (iso: string) => { const d = new Date(iso); d.setHours(0, 0, 0, 0); return d.getTime(); };
const pct = (part: number, whole: number) => (whole ? (100 * part) / whole : 0);
// Conversations by people: someone sent at least one message, and it isn't an autonomous run.
const isPerson = (c: ConversationDigest) => c.userMsgs > 0 && !isAutonomous(c);

/** Whether any conversation by a person carries a Microsoft Entra ID, so the Users view has someone to count. */
export const hasSignedInUsers = (all: ConversationDigest[]) => all.some((c) => isPerson(c) && !!c.user);

export function userStats(all: ConversationDigest[], since: string, until: string): UserStats {
  const cs = all.filter(isPerson);
  const last = dayOf(until);
  let earliest = last;
  if (all.length) {
    earliest = Infinity;
    for (const c of all) {
      const d = dayOf(c.start);
      if (d < earliest) earliest = d;
    }
  }
  const first = Math.min(last, Math.max(dayOf(since), earliest));
  const days = Math.max(1, Math.round((last - first) / DAY) + 1);
  // Days as indexes from the first day, rounded, so a daylight saving change (a 23- or 25-hour day) doesn't shift them.
  const ixOf = (iso: string) => Math.min(days - 1, Math.max(0, Math.round((dayOf(iso) - first) / DAY)));
  const dayAt = (i: number) => { const d = new Date(first); d.setDate(d.getDate() + i); return d.getTime(); };

  // Compute each known user's day index once and group in O(N) without copying arrays.
  const known: { user: string; dayIx: number; userMsgs: number }[] = [];
  const byUser = new Map<string, number[]>();
  let knownQueries = 0;
  let queries = 0;
  let lastDay = -1;
  for (const c of cs) {
    queries += c.userMsgs;
    if (!c.user) continue;
    const dayIx = ixOf(c.start);
    known.push({ user: c.user, dayIx, userMsgs: c.userMsgs });
    knownQueries += c.userMsgs;
    if (dayIx > lastDay) lastDay = dayIx;
    const list = byUser.get(c.user);
    if (list) list.push(dayIx);
    else byUser.set(c.user, [dayIx]);
  }
  const users = byUser.size;

  // Distinct users per day, per 7-day week and per 30-day month, averaged over the days measured.
  const window = (size: number) => {
    const sets: Set<string>[] = [];
    for (const k of known) (sets[Math.floor(k.dayIx / size)] ??= new Set()).add(k.user);
    const count = Math.max(1, Math.ceil(days / size));
    return Array.from({ length: count }, (_, i) => sets[i]?.size ?? 0);
  };
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const perDay = window(1);
  const daily = perDay.map((n, i) => ({ day: dayAt(i), n }));
  const dau = avg(perDay), wau = avg(window(7)), mau = avg(window(30));

  // New users: the week of each person's first conversation, weeks counted back from the last day, so the last week is
  // the same 7 days as "New users".
  const weeks = Math.max(1, Math.ceil(days / 7));
  const newCounts = new Array<number>(weeks).fill(0);
  const months = Math.max(1, days / 30);
  let daysPerWeekSum = 0;
  let repeatUsers = 0;
  let powerUsers = 0;
  for (const list of byUser.values()) {
    let firstDay = list[0];
    const activeDays = new Set<number>();
    for (const d of list) {
      if (d < firstDay) firstDay = d;
      activeDays.add(d);
    }
    newCounts[weeks - 1 - Math.floor((days - 1 - firstDay) / 7)]++;
    const activeWeeks = new Set<number>();
    for (const d of activeDays) activeWeeks.add(Math.floor(d / 7));
    daysPerWeekSum += activeDays.size / activeWeeks.size;
    if (list.length > 1) repeatUsers++;
    if (list.length / months >= POWER_SESSIONS) powerUsers++;
  }
  const newRecent = newCounts[weeks - 1];
  const before = newCounts[weeks - 2];
  const growth = weeks >= 3 && before ? pct(newRecent - before, before) : null;
  const daysPerWeek = users ? daysPerWeekSum / users : 0;

  // Halves by whole days; with an odd number of days the middle day goes to the second half.
  const halves = days >= 2;
  const mid = Math.floor(days / 2);
  const early = new Set<string>();
  const late = new Set<string>();
  for (const k of known) {
    if (k.dayIx < mid) early.add(k.user);
    else late.add(k.user);
  }
  let returned = 0;
  for (const u of early) if (late.has(u)) returned++;

  const newByWeek = newCounts.map((n, i) => ({ start: dayAt(Math.max(0, days - (weeks - i) * 7)), n }));
  const effectiveLastDay = known.length ? lastDay : days - 1;
  const lastWeek = weeks - 1 - Math.floor((days - 1 - effectiveLastDay) / 7);

  return {
    sessions: cs.length,
    anonymous: cs.length - known.length,
    users,
    from: first,
    newByWeek,
    recentWeeks: newByWeek.slice(Math.max(0, lastWeek - 4), lastWeek + 1),
    newRecent,
    growth,
    dau, wau, mau,
    stickiness: pct(dau, mau),
    queries,
    queriesPerUser: users ? knownQueries / users : 0,
    queriesPerSession: cs.length ? queries / cs.length : 0,
    sessionsPerUser: users ? known.length / users : 0,
    daysPerWeek,
    repeat: pct(repeatUsers, users),
    power: pct(powerUsers, users),
    retention: halves && early.size ? pct(returned, early.size) : null,
    daily,
  };
}
