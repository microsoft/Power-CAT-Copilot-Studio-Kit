/**
 * Global Response Analyzer settings, kept in two Dataverse environment variables (SETTINGS_ENV_VARS) of the app's
 * environment. Read here; changed on the Response Analyzer Setup page (shared Advanced Testing setup sections).
 */
import type { ResponseTimeSettings } from "../../models/types";
import { DEFAULT_MAX_PROMPTS, DEFAULT_RUN_COUNT, MAX_PROMPTS_LIMITS, RUN_COUNT_LIMITS } from "../../models/types";
import { CURRENT_ORG, listRecords } from "./dataverseGateway";
import { DataverseError } from "./dataverseErrors";
import { SETTINGS_ENV_VARS } from "./schema";

type SettingKey = Exclude<keyof ResponseTimeSettings, "readError">;

interface DefinitionRow {
  environmentvariabledefinitionid: string;
  schemaname?: string;
  defaultvalue?: string | null;
}

interface ValueRow {
  environmentvariablevalueid: string;
  value?: string | null;
  modifiedon?: string;
  _environmentvariabledefinitionid_value?: string;
}

const DEFAULTS: ResponseTimeSettings = { maxPrompts: DEFAULT_MAX_PROMPTS, runCount: DEFAULT_RUN_COUNT };
const LIMITS: Record<SettingKey, { min: number; max: number }> = { maxPrompts: MAX_PROMPTS_LIMITS, runCount: RUN_COUNT_LIMITS };
const KEYS = Object.keys(SETTINGS_ENV_VARS) as SettingKey[];

/** A stored value as a whole number within the allowed range; anything else falls back to the default. */
export function parseSetting(key: SettingKey, raw: string | null | undefined): number {
  const n = Number(String(raw ?? "").trim());
  if (!Number.isFinite(n) || String(raw ?? "").trim() === "") return DEFAULTS[key];
  return Math.min(LIMITS[key].max, Math.max(LIMITS[key].min, Math.round(n)));
}

/** Current settings; defaults for variables that aren't installed, and when they can't be read. */
export async function loadSettings(): Promise<ResponseTimeSettings> {
  try {
    const filter = KEYS.map((k) => `schemaname eq '${SETTINGS_ENV_VARS[k]}'`).join(" or ");
    const definitions = await listRecords<DefinitionRow>(CURRENT_ORG, "environmentvariabledefinitions", {
      select: ["environmentvariabledefinitionid", "schemaname", "defaultvalue"], filter, maxRecords: 10,
    });
    if (definitions.length === 0) return { ...DEFAULTS };
    const values = await listRecords<ValueRow>(CURRENT_ORG, "environmentvariablevalues", {
      select: ["environmentvariablevalueid", "value", "modifiedon", "_environmentvariabledefinitionid_value"],
      filter: definitions.map((d) => `_environmentvariabledefinitionid_value eq ${d.environmentvariabledefinitionid}`).join(" or "),
      orderBy: "modifiedon desc",
      maxRecords: 20,
    });
    const settings = { ...DEFAULTS };
    for (const key of KEYS) {
      const definition = definitions.find((d) => d.schemaname?.toLowerCase() === SETTINGS_ENV_VARS[key].toLowerCase());
      if (!definition) continue;
      // Newest value row wins when there are several (solution layers).
      const value = values.find((v) => v._environmentvariabledefinitionid_value === definition.environmentvariabledefinitionid);
      settings[key] = parseSetting(key, value?.value ?? definition.defaultvalue);
    }
    return settings;
  } catch (error) {
    // The analysis can still be started with the defaults; the setup page says so, with the reason.
    const reason = error instanceof DataverseError && error.reason ? ` ${error.reason}` : "";
    return {
      ...DEFAULTS,
      readError: `The Response Analyzer settings couldn't be loaded, so the defaults are used: up to ${DEFAULTS.maxPrompts} prompts and ${DEFAULTS.runCount} runs.${reason}`,
    };
  }
}
