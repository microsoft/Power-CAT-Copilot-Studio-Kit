/**
 * Thin wrapper over the Microsoft Dataverse connector "*WithOrganization" operations.
 * `organization` is "current" for the Kit environment or an agent's environment URL
 * (cat_dataverseurl) for transcripts and evaluation test sets in other environments.
 */
import type { IOperationResult } from "@microsoft/power-apps/data";
import { MicrosoftDataverseService } from "../../../../../generated/services/MicrosoftDataverseService";
import { DataverseError, describeServiceFailure } from "./dataverseErrors";

export { DataverseError, describeServiceFailure, inContext, rawErrorText } from "./dataverseErrors";

export const CURRENT_ORG = "current";

export interface ListOptions {
  select?: string[];
  filter?: string;
  orderBy?: string;
  top?: number;
  /** Stop paging after this many records. */
  maxRecords?: number;
}

/** What the feature's tables and custom APIs are, in error messages: [several records, one record]. */
const SUBJECTS: Record<string, [string, string]> = {
  cat_responseanalyzerruns: ["The Response Analyzer runs", "The run"],
  cat_responseanalyzerresults: ["The run results", "The run result"],
  cat_copilotconfigurations: ["The agent configurations", "The agent configuration"],
  cat_copilottestsets: ["The Kit test sets", "The Kit test set"],
  cat_copilottests: ["The Kit test cases", "The Kit test case"],
  bots: ["The agents", "The agent"],
  botcomponents: ["The agent's components", "The agent's component"],
  conversationtranscripts: ["The conversation transcripts", "The conversation transcript"],
  canvasapps: ["The Copilot Studio Kit apps", "The Copilot Studio Kit app"],
  environmentvariabledefinitions: ["The Response Analyzer settings", "The Response Analyzer setting"],
  environmentvariablevalues: ["The Response Analyzer settings", "The Response Analyzer setting"],
};
const DEFAULT_SUBJECT: [string, string] = ["The data", "The record"];
type Operation = "read" | "create" | "update" | "delete" | "action";
const VERB: Record<Operation, string> = { read: "couldn't be loaded", create: "couldn't be saved", update: "couldn't be updated", delete: "couldn't be deleted", action: "couldn't be completed" };

function failure(operation: Operation, target: string, raw: string): DataverseError {
  const appInsights = operation === "action" && /AppInsights/i.test(target);
  const [several, one] = operation === "action" ? [appInsights ? "Application Insights" : "The request", ""] : SUBJECTS[target] ?? DEFAULT_SUBJECT;
  const subject = operation === "read" || operation === "action" ? several : one;
  const verb = appInsights ? "couldn't be queried" : VERB[operation];
  // Application Insights failures are explained by their callers (describeAppInsightsFailure); here only a neutral reason.
  const { reason, retryable } = appInsights
    ? { reason: "Check the agent configuration's Application Insights details, then try again.", retryable: true }
    : describeServiceFailure(raw);
  return new DataverseError(`${subject} ${verb}. ${reason}`, { details: raw || undefined, retryable, reason });
}

function serviceText(result: IOperationResult<unknown>): string {
  const err = result.error as unknown as { message?: string } | string | undefined;
  return (typeof err === "string" ? err : err?.message) ?? "";
}

/** Runs a connector call; a call that throws (e.g. no network) is reported like a failed one. */
async function call<T>(operation: Operation, target: string, run: () => Promise<IOperationResult<T>>): Promise<T | undefined> {
  let result: IOperationResult<T>;
  try {
    result = await run();
  } catch (error) {
    throw failure(operation, target, error instanceof Error ? error.message : String(error));
  }
  if (!result.success) throw failure(operation, target, serviceText(result));
  return result.data;
}

function skiptokenFrom(nextLink: unknown): string | undefined {
  if (typeof nextLink !== "string") return undefined;
  const match = /[?&]\$skiptoken=([^&]+)/.exec(nextLink);
  return match ? decodeURIComponent(match[1]) : undefined;
}

/** Normalises "https://org.crm.dynamics.com/" to "https://org.crm.dynamics.com". */
export function normalizeOrgUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

/** Lists records, following @odata.nextLink pages until `maxRecords` (default 5000). */
export async function listRecords<T>(organization: string, entitySet: string, options: ListOptions = {}): Promise<T[]> {
  const maxRecords = options.maxRecords ?? 5000;
  const records: T[] = [];
  let skiptoken: string | undefined;
  for (let page = 0; page < 50; page += 1) {
    const token = skiptoken;
    const data = await call("read", entitySet, () => MicrosoftDataverseService.ListRecordsWithOrganization(
      organization, entitySet, 'odata.include-annotations="*"', undefined, undefined, undefined,
      options.select?.join(","), options.filter, options.orderBy, undefined, undefined, options.top, token,
    )) as { value?: T[]; "@odata.nextLink"?: string } | undefined;
    records.push(...(data?.value ?? []));
    skiptoken = skiptokenFrom(data?.["@odata.nextLink"]);
    if (!skiptoken || records.length >= maxRecords) break;
  }
  return records.slice(0, maxRecords);
}

export async function createRecord(organization: string, entitySet: string, item: Record<string, unknown>): Promise<void> {
  await call("create", entitySet, () => MicrosoftDataverseService.CreateRecordWithOrganization("return=minimal", "application/json", organization, entitySet, item));
}

/**
 * Updates an existing row ("Update a row", PATCH with If-Match *). Not the connector's upsert (UpdateRecordWithOrganization):
 * on the elastic Response Analyzer tables an upsert replaces the whole row with the columns it sends.
 */
export async function updateRecord(organization: string, entitySet: string, id: string, item: Record<string, unknown>): Promise<void> {
  await call("update", entitySet, () => MicrosoftDataverseService.UpdateOnlyRecordWithOrganization("return=minimal", "application/json", "*", organization, entitySet, id, item));
}

export async function deleteRecord(organization: string, entitySet: string, id: string): Promise<void> {
  await call("delete", entitySet, () => MicrosoftDataverseService.DeleteRecordWithOrganization(organization, entitySet, id));
}

/** Calls an unbound Dataverse action (custom API) and returns its response properties. */
export async function performUnboundAction(organization: string, actionName: string, item: Record<string, unknown>): Promise<Record<string, unknown>> {
  return (await call("action", actionName, () => MicrosoftDataverseService.PerformUnboundActionWithOrganization(organization, actionName, item))) ?? {};
}

