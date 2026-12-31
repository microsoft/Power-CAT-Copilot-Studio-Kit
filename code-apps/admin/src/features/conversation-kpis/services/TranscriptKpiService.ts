/**
 * TranscriptKpiService - Read-only projection of cat_transcriptmetrics
 * daily aggregates for the Conversation KPIs page.
 *
 * The 9-KPI sidebar + each tab's sparklines derive from these rows.
 */

import { Cat_transcriptmetricsesService } from "../../../generated/services/Cat_transcriptmetricsesService";
import type { Cat_transcriptmetricses } from "../../../generated/models/Cat_transcriptmetricsesModel";
import type { TranscriptMetrics } from "../contracts/types";
import { paginatedFetchAll } from "./paginatedFetchAll";

const SELECT: string[] = [
  "cat_transcriptmetricsid",
  "cat_agentid",
  "cat_agentname",
  "cat_conversationdate",
  "cat_channelid",
  "cat_datasourcecode",
  "cat_totalconversations",
  "cat_sessioncount",
  "cat_engagedcount",
  "cat_unengagedcount",
  "cat_resolvedcount",
  "cat_escalatedcount",
  "cat_abandonedcount",
  "cat_totalturns",
  "cat_csatcount",
  "cat_csatscore",
  "cat_feedbacklikecount",
  "cat_feedbackdislikecount",
  "_cat_agentconfiguration_value",
];

function toTranscriptMetrics(raw: Cat_transcriptmetricses): TranscriptMetrics {
  return raw as unknown as TranscriptMetrics;
}

export class TranscriptKpiService {
  static async getAll(filter?: string): Promise<TranscriptMetrics[]> {
    const rows = await paginatedFetchAll<Cat_transcriptmetricses>(
      (opts) => Cat_transcriptmetricsesService.getAll(opts),
      { select: SELECT, filter, orderBy: ["cat_conversationdate asc"] }
    );
    return rows.map(toTranscriptMetrics);
  }
}
