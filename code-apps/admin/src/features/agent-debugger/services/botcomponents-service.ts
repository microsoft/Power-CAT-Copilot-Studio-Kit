import { ensurePowerAppsInitialized } from "../utils/power-apps-init";

import type { IOperationResult } from "@microsoft/power-apps/data";
import { getDataverseClient, escapeODataStringLiteral } from "./dataverse-client";

type ListRecordsWithOrganizationParams = {
  organization: string;
  entityName: string;
  prefer?: string;
  accept?: string;
  $select?: string;
  $filter?: string;
  $top?: number;
};

type GetItemWithOrganizationParams = {
  prefer: string;
  accept: string;
  organization: string;
  entityName: string;
  recordId: string;
  x_ms_odata_metadata_full?: boolean;
  "MSCRM.IncludeMipSensitivityLabel"?: boolean;
  $select?: string;
  $expand?: string;
  partitionId?: string;
};

export type BotComponentEntity = {
  botcomponentid?: string;
  schemaname?: string;
  name?: string;
  description?: string;
  data?: string;
};

/**
 * Parsed data from the botcomponent's data field (YAML-based OBI format).
 */
export type BotComponentParsedData = {
  modelDisplayName?: string;
  modelDescription?: string;
  triggerQueries?: string[];
};

/**
 * Parse the OBI data field (YAML) to extract modelDisplayName, modelDescription, and triggerQueries.
 * Uses simple regex-based parsing to avoid adding a YAML library dependency.
 */
function parseObiData(data: string | undefined): BotComponentParsedData {
  if (!data) return {};

  // Normalize line endings to \n for consistent parsing
  const normalizedData = data.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  const result: BotComponentParsedData = {};

  // Extract modelDisplayName
  const displayNameMatch = normalizedData.match(/^modelDisplayName:\s*(.+)$/m);
  if (displayNameMatch) {
    result.modelDisplayName = displayNameMatch[1].trim().replace(/^["']|["']$/g, '');
  }

  // Extract modelDescription (may be quoted or unquoted)
  const descMatch = normalizedData.match(/^modelDescription:\s*["']?(.+?)["']?\s*$/m);
  if (descMatch) {
    // Handle multi-line or long descriptions enclosed in quotes
    let desc = descMatch[1];
    // If description starts with a quote and the match didn't capture the closing quote properly,
    // try a more comprehensive match
    const fullDescMatch = normalizedData.match(/modelDescription:\s*["']([^"']+)["']/s);
    if (fullDescMatch) {
      desc = fullDescMatch[1];
    }
    result.modelDescription = desc.trim();
  }

  // Extract triggerQueries (YAML array format)
  const triggerQueriesMatch = normalizedData.match(/triggerQueries:\s*\n((?:\s+-\s*.+\n?)+)/m);
  if (triggerQueriesMatch) {
    const lines = triggerQueriesMatch[1].split('\n');
    const queries: string[] = [];
    for (const line of lines) {
      const itemMatch = line.match(/^\s+-\s*(.+)$/);
      if (itemMatch) {
        queries.push(itemMatch[1].trim());
      }
    }
    if (queries.length > 0) {
      result.triggerQueries = queries;
    }
  }

  return result;
}

export type BotComponentListResponse = {
  value?: BotComponentEntity[];
};

function chunk<T>(items: T[], size: number): T[][] {
  if (size <= 0) return [items];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function buildSchemaNameFilter(schemaNames: string[]): string {
  // (schemaname eq 'a' or schemaname eq 'b' ...)
  const terms = schemaNames
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => `schemaname eq '${escapeODataStringLiteral(s)}'`);
  if (terms.length === 0) return "";
  if (terms.length === 1) return terms[0];
  return `(${terms.join(" or ")})`;
}

/**
 * Extended component info including parsed OBI data fields.
 */
export type ComponentInfo = {
  name: string;
  botComponentId?: string;
  description?: string;
  modelDisplayName?: string;
  modelDescription?: string;
  triggerQueries?: string[];
  rawData?: string;
};

const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CONCURRENT_LOOKUPS = 6;

async function runPool<T>(items: T[], concurrency: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      await fn(items[next++]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
}

function buildComponentIdFilter(ids: string[]): string {
  const terms = ids.map((id) => `botcomponentid eq ${id}`);
  return terms.length === 1 ? terms[0] : `(${terms.join(" or ")})`;
}

export async function lookupBotComponentNames(options: {
  organizationUrl: string;
  schemaNames: string[];
}): Promise<IOperationResult<Record<string, ComponentInfo>>> {
  await ensurePowerAppsInitialized();

  const unique = Array.from(new Set(options.schemaNames.map((s) => s.trim()).filter(Boolean)));
  if (unique.length === 0) {
    return { success: true, data: {} };
  }

  const client = getDataverseClient();
  const mapping: Record<string, ComponentInfo> = {};
  let failedResult: IOperationResult<Record<string, ComponentInfo>> | null = null;

  // Keep URL lengths sane (15 per chunk) while running chunks concurrently.
  await runPool(chunk(unique, 15), MAX_CONCURRENT_LOOKUPS, async (group) => {
    if (failedResult) return;
    const params: ListRecordsWithOrganizationParams = {
      organization: options.organizationUrl,
      entityName: "botcomponents",
      accept: "application/json",
      prefer: "odata.maxpagesize=500",
      $select: "botcomponentid,schemaname,name,description,data",
      $filter: buildSchemaNameFilter(group),
      $top: 500,
    };

    const result = await client.executeAsync<ListRecordsWithOrganizationParams, BotComponentListResponse>({
      connectorOperation: {
        tableName: "commondataserviceforapps",
        operationName: "ListRecordsWithOrganization",
        parameters: params,
      },
    });

    if (!result.success) {
      failedResult ??= result as unknown as IOperationResult<Record<string, ComponentInfo>>;
      return;
    }

    for (const entity of result.data?.value ?? []) {
      if (!entity.schemaname || !entity.name) continue;

      const parsed = parseObiData(entity.data);

      mapping[entity.schemaname] = {
        name: entity.name,
        botComponentId: entity.botcomponentid,
        description: entity.description,
        modelDisplayName: parsed.modelDisplayName,
        modelDescription: parsed.modelDescription,
        triggerQueries: parsed.triggerQueries,
        rawData: entity.data,
      };
    }
  });

  if (failedResult) return failedResult;
  return { success: true, data: mapping };
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function normalizeOrganizationUrl(value: string): string {
  return value.trim().replace(/\/+$/g, "");
}

export async function lookupBotComponentNamesById(options: {
  organizationUrl: string;
  botComponentIds: string[];
}): Promise<IOperationResult<Record<string, ComponentInfo>>> {
  await ensurePowerAppsInitialized();

  const organizationUrl = normalizeOrganizationUrl(options.organizationUrl);

  const unique = Array.from(
    new Set(options.botComponentIds.map((id) => id.trim()).filter(Boolean))
  );
  if (unique.length === 0) return { success: true, data: {} };

  // Keep this bounded; we only need a few redirect targets.
  const ids = unique.slice(0, 25);
  const mapping: Record<string, ComponentInfo> = {};
  const client = getDataverseClient();

  const guidByLower = new Map<string, string[]>();
  const normalizedGuids: string[] = [];
  const otherIds: string[] = [];
  for (const rawId of ids) {
    const clean = rawId.replace(/[{}]/g, "");
    if (GUID_PATTERN.test(clean)) {
      const lower = clean.toLowerCase();
      const existing = guidByLower.get(lower);
      if (existing) existing.push(rawId);
      else {
        guidByLower.set(lower, [rawId]);
        normalizedGuids.push(lower);
      }
    } else {
      otherIds.push(rawId);
    }
  }

  let failedResult: IOperationResult<Record<string, ComponentInfo>> | null = null;

  // Batch GUID lookups into ListRecordsWithOrganization queries instead of N sequential GetItem calls.
  if (normalizedGuids.length) {
    await runPool(chunk(normalizedGuids, 15), MAX_CONCURRENT_LOOKUPS, async (group) => {
      if (failedResult) return;
      const params: ListRecordsWithOrganizationParams = {
        organization: organizationUrl,
        entityName: "botcomponents",
        accept: "application/json",
        prefer: "odata.maxpagesize=500",
        $select: "botcomponentid,name,description,data",
        $filter: buildComponentIdFilter(group),
        $top: 500,
      };
      const result = await client.executeAsync<ListRecordsWithOrganizationParams, BotComponentListResponse>({
        connectorOperation: {
          tableName: "commondataserviceforapps",
          operationName: "ListRecordsWithOrganization",
          parameters: params,
        },
      });
      if (!result.success) {
        failedResult ??= result as unknown as IOperationResult<Record<string, ComponentInfo>>;
        return;
      }
      for (const entity of result.data?.value ?? []) {
        if (!entity.botcomponentid || !isNonEmptyString(entity.name)) continue;
        const parsed = parseObiData(entity.data);
        const info: ComponentInfo = {
          name: entity.name,
          description: typeof entity.description === "string" ? entity.description : undefined,
          modelDisplayName: parsed.modelDisplayName,
          modelDescription: parsed.modelDescription,
          triggerQueries: parsed.triggerQueries,
          rawData: entity.data,
        };
        const keys = guidByLower.get(entity.botcomponentid.toLowerCase()) ?? [entity.botcomponentid];
        for (const key of keys) mapping[key] = info;
      }
    });
  }

  if (failedResult) return failedResult;

  if (otherIds.length) {
    await runPool(otherIds, MAX_CONCURRENT_LOOKUPS, async (id) => {
      if (failedResult) return;
      const params: GetItemWithOrganizationParams = {
        prefer: "",
        accept: "application/json",
        organization: organizationUrl,
        entityName: "botcomponents",
        recordId: id,
        x_ms_odata_metadata_full: false,
        "MSCRM.IncludeMipSensitivityLabel": false,
        $select: "name,description,data",
      };

      const result = await client.executeAsync<GetItemWithOrganizationParams, Record<string, unknown>>({
        connectorOperation: {
          tableName: "commondataserviceforapps",
          operationName: "GetItemWithOrganization",
          parameters: params,
        },
      });

      if (!result.success) {
        failedResult ??= result as unknown as IOperationResult<Record<string, ComponentInfo>>;
        return;
      }

      const name = result.data?.["name"];
      if (isNonEmptyString(name)) {
        const dataField = typeof result.data?.["data"] === "string" ? result.data.data : undefined;
        const parsed = parseObiData(dataField);

        mapping[id] = {
          name,
          description: typeof result.data?.["description"] === "string" ? result.data.description : undefined,
          modelDisplayName: parsed.modelDisplayName,
          modelDescription: parsed.modelDescription,
          triggerQueries: parsed.triggerQueries,
          rawData: dataField,
        };
      }
    });
  }

  if (failedResult) return failedResult;
  return { success: true, data: mapping };
}
