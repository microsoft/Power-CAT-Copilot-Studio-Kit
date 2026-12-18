/**
 * Parses the Agent Details component columns (cat_knowledgesources, cat_skills, cat_mcp, ...) into display sections.
 * Pure functions: no React and no Dataverse.
 */
import { load as yamlLoad } from 'js-yaml';
import type { AgentInventoryRecord } from '../contracts/types';

type ComponentParseOptions = {
  badge: string;
  nameKeys: readonly string[];
  detectionKeys: readonly string[];
  descriptionKeys?: readonly string[];
  urlKeys?: readonly string[];
  detailKeys?: readonly string[];
  detailLabels?: Readonly<Record<string, string>>;
  kinds?: readonly string[];
  cleanConnectionName?: boolean;
};

function normalizeComponentKey(key: string) {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseComponentValue(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return yamlLoad(raw);
  }
}

function findComponentString(value: unknown, keys: readonly string[], depth = 0): string | undefined {
  if (!value || typeof value !== 'object' || depth > 5) return undefined;
  const entries = Object.entries(value as Record<string, unknown>);
  for (const key of keys) {
    const normalizedKey = normalizeComponentKey(key);
    const candidate = entries.find(([entryKey]) => normalizeComponentKey(entryKey) === normalizedKey)?.[1];
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  for (const [, child] of entries) {
    if (Array.isArray(child)) {
      for (const item of child) {
        const match = findComponentString(item, keys, depth + 1);
        if (match) return match;
      }
    } else {
      const match = findComponentString(child, keys, depth + 1);
      if (match) return match;
    }
  }
  return undefined;
}

function findComponentValue(value: unknown, key: string, depth = 0): unknown {
  if (!value || typeof value !== 'object' || depth > 5) return undefined;
  const entries = Object.entries(value as Record<string, unknown>);
  const normalizedKey = normalizeComponentKey(key);
  const direct = entries.find(([entryKey]) => normalizeComponentKey(entryKey) === normalizedKey)?.[1];
  if (direct !== undefined && direct !== null && direct !== '') return direct;
  for (const [, child] of entries) {
    if (!child || typeof child !== 'object') continue;
    const match = findComponentValue(child, key, depth + 1);
    if (match !== undefined) return match;
  }
  return undefined;
}

function formatComponentDetail(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const text = value.trim().replace(/^(['"])(.*)\1$/, '$2');
    return text || undefined;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    const values = value.map(formatComponentDetail).filter((item): item is string => Boolean(item));
    return values.length > 0 ? values.join(', ') : undefined;
  }
  return undefined;
}

function findComponentUrl(value: unknown, keys: readonly string[]): string | undefined {
  const raw = findComponentString(value, keys);
  const match = raw?.match(/https?:\/\/[^\s'"]+/i)?.[0];
  return match?.replace(/[),.;]+$/, '');
}

function parseNestedComponentValue(value: string): unknown | undefined {
  try {
    const parsed = parseComponentValue(value);
    return parsed && typeof parsed === 'object' ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function collectComponentRecords(value: unknown, options: ComponentParseOptions): unknown[] {
  if (Array.isArray(value)) return value.flatMap((item) => collectComponentRecords(item, options));
  if (!value || typeof value !== 'object') return [value];

  const record = value as Record<string, unknown>;
  const entries = Object.entries(record);
  const normalizedKeys = new Set(entries.map(([key]) => normalizeComponentKey(key)));
  const kindValue = entries.find(([key]) => normalizeComponentKey(key) === 'kind')?.[1];
  const directKind = typeof kindValue === 'string' ? kindValue.toLowerCase() : undefined;
  const matchesKind = options.kinds?.some((kind) => directKind?.includes(kind.toLowerCase()));
  const matchesKey = options.detectionKeys.some((key) => normalizedKeys.has(normalizeComponentKey(key)));
  if (matchesKind || matchesKey) return [record];

  const nested = Object.values(record).flatMap((child) => {
    if (child && typeof child === 'object') return collectComponentRecords(child, options);
    if (typeof child !== 'string') return [];
    const parsed = parseNestedComponentValue(child);
    return parsed === undefined ? [] : collectComponentRecords(parsed, options);
  });
  return nested.length > 0 ? nested : [record];
}

function parseComponentPayload(raw: string | undefined, options: ComponentParseOptions) {
  if (!raw?.trim()) return { state: 'empty' as const, items: [] };
  const source = raw.trim();
  let parsed: unknown;
  try {
    parsed = parseComponentValue(source);
  } catch {
    return {
      state: 'malformed' as const,
      items: [],
      rawJson: JSON.stringify(source, null, 2),
    };
  }
  let rawJson: string;
  try {
    rawJson = JSON.stringify(parsed, null, 2) ?? JSON.stringify(source, null, 2);
  } catch {
    rawJson = JSON.stringify(source, null, 2);
  }
  const values = collectComponentRecords(parsed, options);
  const items = values.flatMap((value, index) => {
    if (typeof value === 'string') {
      const text = value.trim();
      if (!text) return [];
      try {
        const nested = parseComponentValue(text);
        if (nested && typeof nested === 'object') {
          return collectComponentRecords(nested, options).flatMap((record, nestedIndex) =>
            buildComponentItem(record, index + nestedIndex, options)
          );
        }
      } catch {
        // Plain names, paths, and URLs are valid component values.
      }
      return [{
        id: `${options.badge}-${index}`,
        name: text,
        badge: options.badge,
        url: text.startsWith('http://') || text.startsWith('https://') ? text : undefined,
      }];
    }
    return buildComponentItem(value, index, options);
  });
  return {
    state: items.length > 0 ? 'available' as const : 'empty' as const,
    items,
    rawJson,
  };
}

function buildComponentItem(value: unknown, index: number, options: ComponentParseOptions) {
  if (!value || typeof value !== 'object') return [];
  const genericNameKeys = ['name', 'displayName', 'title', 'label', 'modelDisplayName'];
  const rawName = findComponentString(value, [...options.nameKeys, ...genericNameKeys]);
  const name = rawName
    ? (options.cleanConnectionName ? rawName.split('.').at(-1)?.trim() || rawName : rawName)
    : `${options.badge} ${index + 1}`;
  const url = findComponentUrl(value, options.urlKeys ?? ['url', 'uri', 'link']);
  const detailEntries: Array<{ key: string; value: string }> = [];
  for (const key of options.detailKeys ?? []) {
    const detailValue = formatComponentDetail(findComponentValue(value, key));
    if (!detailValue || detailValue === name || detailEntries.some((entry) => entry.value === detailValue)) continue;
    detailEntries.push({ key, value: detailValue });
  }
  const detail = detailEntries
    .map(({ key, value: detailValue }) => {
      const label = options.detailLabels?.[key];
      return label ? `${label}: ${detailValue}` : detailValue;
    })
    .join(' · ') || undefined;
  const properties = Object.fromEntries(
    detailEntries.flatMap(({ key, value: detailValue }) => {
      const label = options.detailLabels?.[key];
      return label ? [[label, detailValue]] : [];
    }),
  );
  const badge = findComponentString(value, ['sourceType', 'actionKind', 'type', 'kind']) ?? options.badge;
  return [{
    id: `${options.badge}-${index}-${name}`,
    name,
    description: findComponentString(value, options.descriptionKeys ?? ['description', 'summary', 'subtitle', 'purpose', 'modelDescription']),
    detail,
    badge,
    url: url?.startsWith('http://') || url?.startsWith('https://') ? url : undefined,
    properties: Object.keys(properties).length > 0 ? properties : undefined,
  }];
}

/** The agent's components (knowledge, tools, skills, ...) parsed from the Agent Details JSON columns. */
export function componentSections(agent: AgentInventoryRecord) {
  const definitions = [
    ['knowledge', 'Knowledge sources', 'Grounding sources configured for this agent', 'source', agent.components.knowledgeSources, {
      badge: 'Source',
      nameKeys: ['displayName', 'fileDataName', 'fileName', 'knowledgeSourceName', 'knowledgeSource', 'sourceName'],
      detectionKeys: ['displayName', 'knowledgeType', 'knowledgeSourceConfiguration', 'fileDataName', 'fileName', 'sourceUrl', 'siteUrl'],
      urlKeys: ['sourceUrl', 'siteUrl', 'url', 'uri', 'link', 'value'],
      detailKeys: ['knowledgeType', 'filePath', 'path', 'sourceUrl', 'siteUrl'],
    }],
    ['prompts', 'Prompts', 'Prompt components used by this agent', 'prompt', agent.components.prompts, {
      badge: 'Prompt',
      nameKeys: ['promptName', 'modelDisplayName', 'actionName', 'operationName'],
      detectionKeys: ['promptName', 'toolName', 'modelId', 'aibuildermodelid'],
      detailKeys: ['toolName', 'value', 'modelId', 'operationId'],
      kinds: ['InvokeAIBuilderModelAction', 'InvokeAIBuilderModelTaskAction', 'PromptTool'],
    }],
    ['triggers', 'Agent triggers', 'Events that can start the agent automatically', 'trigger', agent.components.triggers, {
      badge: 'Trigger',
      nameKeys: ['triggers', 'triggerName', 'triggerConnectionType', 'eventName', 'topicName'],
      detectionKeys: ['triggers', 'triggerConnectionType', 'triggerName', 'eventName'],
      detailKeys: ['triggerType', 'connectionReference', 'topicName'],
    }],
    ['classic', 'Classic data sources', 'Legacy data sources referenced by topics', 'source', agent.components.classicDataSources, {
      badge: 'Classic',
      nameKeys: ['topicName', 'dataSourceName', 'sourceName', 'tableName', 'entityName', 'siteName'],
      detectionKeys: ['topicName', 'publicDataSource', 'sharePointSearchDataSource', 'customDataSource', 'azureOpenAIOnYourDataSource'],
      urlKeys: ['siteUrl', 'sourceUrl', 'url', 'publicDataSource'],
      detailKeys: ['publicDataSource', 'tableName', 'entityName', 'siteUrl', 'sourceUrl', 'connectionReference'],
      kinds: ['publicdatasource', 'sharepointsearchdatasource', 'customdatasource', 'azureopenaionyourdatasource'],
    }],
    ['http', 'HTTP request actions', 'External endpoints called directly by topics', 'action', agent.components.httpRequestActions, {
      badge: 'HTTP',
      nameKeys: ['displayName', 'topicName', 'actionName', 'operationName'],
      detectionKeys: ['topicName', 'value', 'httpRequestAction', 'httpMethod', 'method', 'url'],
      urlKeys: ['value', 'url', 'uri', 'endpoint'],
      detailKeys: ['topicName', 'method', 'httpMethod', 'value', 'url', 'uri', 'endpoint'],
      kinds: ['HttpRequestAction'],
    }],
    ['connections', 'Connections', 'Connector, agent, and flow authentication context', 'connection', agent.components.connections, {
      badge: 'Connector',
      nameKeys: ['name', 'connectorName', 'apiName', 'connectionReference', 'connection'],
      detectionKeys: ['name', 'connection', 'connectionMode', 'connectorName', 'apiName', 'connectionReference'],
      detailKeys: ['connectionMode', 'type', 'authenticationMode', 'runtimeSource', 'impersonation'],
      cleanConnectionName: true,
    }],
    ['skills', 'Skills', 'Reusable capabilities available to this agent', 'skill', agent.components.skills, {
      badge: 'Skill',
      nameKeys: ['name', 'skillName', 'modelDisplayName', 'operationName'],
      detectionKeys: ['name', 'description', 'skillName', 'inlineAgentSkill', 'invokeSkillAction'],
      detailKeys: ['operationName', 'skillId'],
      kinds: ['InlineAgentSkill', 'InvokeSkillAction'],
    }],
    ['evaluations', 'Evaluations', 'Evaluation configurations associated with this agent', 'evaluation', agent.components.evaluations, {
      badge: 'Evaluation',
      nameKeys: ['evaluationSetName', 'evaluationName', 'displayName', 'name', 'title'],
      detectionKeys: ['evaluationSetName', 'numberOfTestCases', 'evaluationName', 'evaluationId', 'testSetName', 'testCaseName', 'resultName'],
      detailKeys: ['numberOfTestCases', 'evaluationId', 'testSetName', 'testCaseName', 'status', 'score'],
      detailLabels: {
        numberOfTestCases: 'Test cases',
      },
    }],
    ['mcp', 'MCP servers and tools', 'Model Context Protocol servers and tools available to this agent', 'MCP component', agent.components.mcp, {
      badge: 'MCP',
      nameKeys: ['toolName', 'serverName', 'displayName', 'name', 'operationName'],
      detectionKeys: ['toolName', 'serverName', 'serverUrl', 'operationName', 'command'],
      urlKeys: ['serverUrl', 'url', 'uri', 'endpoint'],
      detailKeys: ['serverName', 'serverUrl', 'operationName', 'command', 'transport', 'protocol'],
    }],
    ['connectedAgents', 'Connected agents', 'Other agents available to this agent', 'agent', agent.components.connectedAgents, {
      badge: 'Agent',
      nameKeys: ['agentName', 'displayName', 'botName', 'name', 'schemaName'],
      detectionKeys: ['agentName', 'agentId', 'botName', 'botId', 'schemaName'],
      detailKeys: ['agentId', 'botId', 'schemaName', 'environmentId'],
    }],
  ] as const;
  return definitions.map(([key, title, description, itemLabel, raw, options]) => ({
    key,
    title,
    description,
    itemLabel,
    ...parseComponentPayload(raw, options),
  }));
}

/**
 * Names of everything the agent can call (tools, skills, connected agents, knowledge sources), which the
 * skill checks compare skill bodies against (SKL-15). Undefined when an inventory section could not be read.
 */
export function agentCapabilityNames(agent: AgentInventoryRecord): string[] | undefined {
  const callable = componentSections(agent).filter((section) => section.key !== 'triggers' && section.key !== 'evaluations');
  if (callable.some((section) => section.state === 'malformed')) return undefined;
  return callable.flatMap((section) => section.items.map((item) => item.name));
}
