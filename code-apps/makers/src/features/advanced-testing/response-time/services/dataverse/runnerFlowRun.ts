/**
 * Link to the run of the runner flow that sent an analysis's prompts, in Power Automate. The runner and its runs are read
 * in the Kit environment (where the flows run): the flow by name, its runs from the cloud flow run history in Dataverse
 * (flowrun). When the run can't be identified, or the run history can't be read, the link opens the flow's run history.
 */
import { getConfiguredPowerAutomateBaseUrl } from "../../../../../shared/services/copilotStudioUrl";
import type { RunnerFlowRun } from "../../models/types";
import { flowRunHistoryUrl, flowRunUrl, matchRunnerRun, runNameFromLastError, runnerOf, runnerRunWindow } from "../../utils/runnerFlowRun";
import type { AnalysisStart, Runner } from "../../utils/runnerFlowRun";
import { CURRENT_ORG, listRecords } from "./dataverseGateway";
import { RUNNER_FLOW_NAMES } from "./schema";

/** Runs read from one window: more can't be told apart. */
const MAX_RUNS = 50;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIVATED = 1;

interface WorkflowRow { workflowid?: string; statecode?: number }
interface FlowRunRow { name?: string; starttime?: string }

/** The runner flow (workflow id) in the Kit environment; with several of that name, the one turned on; else null. */
async function runnerFlowId(runner: Runner): Promise<string | null> {
  const name = RUNNER_FLOW_NAMES[runner].replace(/'/g, "''");
  const rows = (await listRecords<WorkflowRow>(CURRENT_ORG, "workflows", {
    select: ["workflowid", "statecode"], filter: `type eq 1 and category eq 5 and name eq '${name}'`, top: 10, maxRecords: 10,
  })).filter((r): r is WorkflowRow & { workflowid: string } => typeof r.workflowid === "string" && GUID.test(r.workflowid));
  const candidates = rows.length > 1 ? rows.filter((r) => r.statecode === ACTIVATED) : rows;
  return candidates.length === 1 ? candidates[0].workflowid.toLowerCase() : null;
}

/** Names of the runner runs started in `window`, oldest first; null when there are too many or they can't be read. */
async function runnerRuns(flowId: string, window: { from: string; to: string }): Promise<{ name: string; startTime: string }[] | null> {
  let rows: FlowRunRow[];
  try {
    rows = await listRecords<FlowRunRow>(CURRENT_ORG, "flowruns", {
      select: ["name", "starttime"],
      filter: `workflowid eq '${flowId}' and starttime ge ${window.from} and starttime le ${window.to}`,
      orderBy: "starttime asc", top: MAX_RUNS + 1, maxRecords: MAX_RUNS + 1,
    });
  } catch {
    // The run history in Dataverse can be turned off or not readable; Power Automate still has the flow's run history.
    return null;
  }
  if (rows.length > MAX_RUNS) return null;
  return rows.flatMap((r) => (typeof r.name === "string" && r.name && typeof r.starttime === "string" ? [{ name: r.name, startTime: r.starttime }] : []));
}

/**
 * The analysis's runner run in Power Automate (see utils/runnerFlowRun for how it's identified); the flow's run history
 * when it isn't identified; null when the runner flow isn't found.
 */
export async function loadRunnerFlowRun(environmentId: string, analysis: AnalysisStart, others: AnalysisStart[]): Promise<RunnerFlowRun | null> {
  const [baseUrl, flowId] = await Promise.all([getConfiguredPowerAutomateBaseUrl(), runnerFlowId(runnerOf(analysis.harness))]);
  if (!flowId) return null;
  const named = runNameFromLastError(analysis.lastError);
  if (named) return { url: flowRunUrl(baseUrl, environmentId, flowId, named), matched: true };
  const window = runnerRunWindow(analysis, others);
  const runs = window ? await runnerRuns(flowId, window) : null;
  const runName = runs ? matchRunnerRun(analysis, others, runs) : null;
  return runName
    ? { url: flowRunUrl(baseUrl, environmentId, flowId, runName), matched: true }
    : { url: flowRunHistoryUrl(baseUrl, environmentId, flowId), matched: false };
}
