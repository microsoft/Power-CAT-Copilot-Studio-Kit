/**
 * Dataverse names for the Response Analyzer tables (solution ResponseAnalyzer).
 * Tables are created by the deployment package; until then calls fail with "entity not found".
 * Both tables are elastic: rows get a Time to live (RECORD_TTL_SECONDS) when they're created, and a run's results aren't
 * deleted with it (no cascade), so the app deletes them.
 */

export const TEST_ENTITY_SET = "cat_responseanalyzerruns";
export const RESULT_ENTITY_SET = "cat_responseanalyzerresults";

/** Elastic table Time to live of the rows the app and the flows create: deleted 30 days after their last change. */
export const RECORD_TTL_SECONDS = 30 * 24 * 60 * 60;

/** cat_responseanalyzerrun — one row per Response Analyzer run. */
export const TEST = {
  id: "cat_responseanalyzerrunid",
  name: "cat_name",
  agentConfigLookup: "_cat_agentconfigurationid_value",
  agentConfigBind: "cat_AgentConfigurationId@odata.bind",
  agentName: "cat_agentname",
  agentId: "cat_agentid",
  agentSchemaName: "cat_agentschemaname",
  environmentId: "cat_environmentid",
  environmentUrl: "cat_environmenturl",
  agentHarness: "cat_agentharness",
  dataSource: "cat_datasource",
  promptsJson: "cat_promptsjson",
  status: "cat_runstatus",
  /** The run starts when it's created. */
  startedOn: "createdon",
  /** Last change of the run: the runner flow's progress save, after which it waits before the next run. */
  modifiedOn: "modifiedon",
  completedRuns: "cat_completedruns",
  /** When the runner flow finished sending all the prompts (Run status Completed). */
  completedOn: "cat_completedon",
  /** Why the analysis stopped (failed step, its error, flow run name), written by the runner flow. */
  lastError: "cat_lasterror",
  /** Elastic table Time to live in seconds. */
  ttl: "ttlinseconds",
} as const;

/** Environment variables with the global Response Analyzer settings (Number type, in the ResponseAnalyzer solution). */
export const SETTINGS_ENV_VARS = {
  maxPrompts: "cat_ResponseAnalyzerMaxPrompts",
  /** Also read by the runner flows when a run starts (how many runs they send). */
  runCount: "cat_ResponseAnalyzerRunCount",
} as const;

/** The runner flows by agent harness, by name (cloud flows have no unique name): each starts when a run row is added. */
export const RUNNER_FLOW_NAMES = {
  standard: "Response Analyzer | Execute Runs Standard Harness",
  githubCopilot: "Response Analyzer | Execute Runs Copilot Harness",
} as const;
/** Child flow of the standard harness runner: reads the agent times. */
export const ENRICH_FLOW_NAME = "Response Analyzer | Enrich Agent Time (Child)";

/** cat_responseanalyzerresult — one row per prompt × run, saved by the runner flows when the call ends. */
export const RESULT = {
  id: "cat_responseanalyzerresultid",
  testLookup: "_cat_responseanalyzerrunid_value",
  promptIndex: "cat_promptindex",
  runIndex: "cat_runindex",
  status: "cat_resultstatus",
  /** Response Time (ms): the whole turn, from the agent receiving the prompt until it completes the turn after its last reply. */
  agentMs: "cat_responsetimems",
  agentTimeStatus: "cat_agenttimestatus",
  startedOn: "cat_startedon",
  conversationId: "cat_conversationid",
  /** Why the agent call failed, or why agent time wasn't found. */
  error: "cat_error",
  lastResponse: "cat_lastresponse",
  /** Copilot Credits of the call, reported by Run an agent (Microsoft Copilot Harness agents only). */
  credits: "cat_copilotcredits",
} as const;

/** Start of cat_error when the agent answered with an error (written by the runner and Enrich Agent Time flows). */
export const AGENT_ERROR_PREFIX = "Agent error:";
/** Text of an agent's error reply ("Sorry, something unexpected happened. ... Error code: SystemError"). */
export const AGENT_ERROR_REPLY = "Error code:";
/**
 * The reply of the agent-calling action when it refuses the agent ("This action doesn't support agents built with the
 * GitHub Copilot harness."): the agent wasn't run, so there's no conversation or transcript.
 */
export const AGENT_NOT_CALLED_REPLY = /doesn['’]t support agents built with/i;

/** Global choice cat_conversationdatasource: a run's Data Source (where its agent times are read). */
export const DATA_SOURCE_CODE = { appInsights: 1, transcripts: 2 } as const;
/** Global choice cat_agentharness; selects the runner: 1 = cloud flow, 2 = Copilot Studio workflow. */
export const AGENT_HARNESS_CODE = { standard: 1, githubCopilot: 2 } as const;
/** Global choice cat_jobstatus (the runner flows start when a run is created as Running, and set Completed / Failed). */
export const TEST_STATUS_CODE = { running: 1, completed: 2, cancelled: 3, failed: 4 } as const;
/** Global choice cat_agentcallstatus (the flows save a result when its call ends, so Pending isn't stored). */
export const RESULT_STATUS_CODE = { pending: 1, success: 2, failed: 3, timeout: 4 } as const;
/** Global choice cat_retrievalstatus. */
export const AGENT_TIME_STATUS_CODE = { pending: 1, done: 2, unavailable: 3 } as const;

/** Agent configuration secret location (cat_azureappinsightssecretlocationcode). */
export const SECRET_LOCATION_DATAVERSE = 1;
export const SECRET_LOCATION_KEY_VAULT = 2;
/** cat_configurationtypescodes option "Agent Insights" (Agent Insights Hub; its Application Insights details also serve Response Analyzer). */
export const AGENT_INSIGHTS_TYPE = 4;
/**
 * cat_configurationtypescodes option "Response Analyzer": only the agent and its Application Insights details; the form
 * hides Agent Insights' KPI source and capture settings unless Agent Insights is selected too.
 */
export const RESPONSE_ANALYZER_TYPE = 5;
/** Configuration types whose Application Insights details Response Analyzer reads. */
export const APP_INSIGHTS_CONFIGURATION_TYPES: readonly number[] = [RESPONSE_ANALYZER_TYPE, AGENT_INSIGHTS_TYPE];
