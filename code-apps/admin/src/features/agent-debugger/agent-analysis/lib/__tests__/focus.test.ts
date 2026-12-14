import { describe, expect, it } from "vitest";
import type { ConversationDigest } from "../../models/AgentAnalysis";
import { bins, toolStats } from "../analysis";
import { gridCounts, gridCountsFromReview } from "../counts";
import { latency, promptStats } from "../focus";
import { buildReview } from "../review";
import { userStats } from "../users";

const conv = (id: string, start: string, noAnswer: boolean) =>
  ({ id, start, turns: [{ text: "Where is the travel policy?", ms: 1000, topic: null, noAnswer }], feedback: [] }) as unknown as ConversationDigest;

const makeDigest = (id: string, start: string, overrides: Partial<ConversationDigest> = {}): ConversationDigest => ({
  agent: "Test",
  id,
  transcriptName: `${id}_bot`,
  start,
  engine: "generative",
  channel: "msteams",
  design: false,
  userMsgs: 1,
  botMsgs: 1,
  toolFailure: false,
  consent: false,
  failures: [],
  consentConnectors: [],
  path: [],
  topics: [],
  replyMs: [1200],
  knowledge: { answered: 0, missed: 0, cited: [], failed: [] },
  turns: [{ text: "Hello", ms: 1200, topic: "Main" }],
  session: null,
  escalated: false,
  feedback: [],
  csat: null,
  ambiguous: [],
  durationSec: 2,
  events: 4,
  noise: 0,
  user: "user-1",
  ...overrides,
});

describe("promptStats", () => {
  it("lists only the conversations where knowledge found nothing as no-answer conversations", () => {
    const [p] = promptStats([
      conv("a", "2026-11-01T10:00:00Z", false),
      conv("b", "2026-11-02T10:00:00Z", true),
      conv("c", "2026-11-03T10:00:00Z", false),
    ]);
    expect(p.convs).toHaveLength(3);
    expect(p.noAnswer).toBe(1);
    expect(p.noAnswerConvs).toEqual(["b"]);
    expect(p.noAnswerLast).toBe("2026-11-02T10:00:00Z");
  });
});

describe("large-dataset safety and single-pass aggregations", () => {
  it("computes bins and userStats on 130,000 conversations without exceeding the argument stack", () => {
    const startMs = Date.parse("2026-11-01T00:00:00Z");
    const count = 130_000;
    const rows = new Array<ConversationDigest>(count);
    for (let i = 0; i < count; i++) {
      // Spread across 10 days, concentrated heavily on one user to exercise the former O(N^2) grouping path.
      const dayOffset = i % 10;
      const iso = new Date(startMs + dayOffset * 86_400_000 + (i % 3600) * 1000).toISOString();
      rows[i] = makeDigest(`c-${i}`, iso, { user: i < 20_000 ? "heavy-user" : `u-${i % 500}` });
    }

    const binned = bins(rows);
    expect(binned.list.reduce((sum, b) => sum + b.n, 0)).toBe(count);

    const stats = userStats(rows, "2026-11-01T00:00:00Z", "2026-11-10T23:59:59Z");
    expect(stats.sessions).toBe(count);
    expect(stats.users).toBe(501);
  });

  it("computes latency buckets and percentiles in a single pass", () => {
    const rows = [
      makeDigest("a", "2026-11-01T10:00:00Z", { replyMs: [500, 3000] }),
      makeDigest("b", "2026-11-02T10:00:00Z", { replyMs: [7000, 35000, 65000] }),
    ];
    const lat = latency(rows);
    expect(lat.replies).toBe(5);
    expect(lat.p50).toBe(7000);
    expect(lat.over).toBe(2);
    expect(lat.buckets.map((b) => b.n)).toEqual([1, 1, 1, 0, 1, 1]);
  });

  it("derives identical grid counts when reusing an already-built review", () => {
    const rows = [
      makeDigest("a", "2026-11-01T10:00:00Z", { toolFailure: true, failures: [{ tool: "Search", error: "HTTP 500" }] }),
      makeDigest("b", "2026-11-02T10:00:00Z", { replyMs: [45_000], turns: [{ text: "Help", ms: 45_000, topic: "Main" }] }),
      makeDigest("c", "2026-11-03T10:00:00Z", { userMsgs: 0, botMsgs: 2, turns: [] }),
    ];
    const visible = rows.filter((c) => c.userMsgs > 0);
    const review = buildReview(rows, visible, toolStats(visible));
    expect(gridCountsFromReview(rows, review)).toEqual(gridCounts(rows));
  });
});
