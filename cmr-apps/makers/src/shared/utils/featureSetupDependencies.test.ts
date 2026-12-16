import { describe, expect, it } from 'vitest';
import { mergeDependencyNames, orderForActivation, parseFlowDependencies } from './featureSetupDependencies';

function clientdata(properties: unknown): string {
  return JSON.stringify({ properties });
}

describe('parseFlowDependencies', () => {
  it('reads both connection reference shapes and de-duplicates them case-insensitively', () => {
    const result = parseFlowDependencies(
      clientdata({
        connectionReferences: {
          shared_commondataserviceforapps: {
            connection: { connectionReferenceLogicalName: 'cat_CopilotStudioAcceleratorDataverse' },
          },
          shared_commondataserviceforapps_1: {
            connection: { connectionReferenceLogicalName: 'CAT_COPILOTSTUDIOACCELERATORDATAVERSE' },
          },
          shared_microsoftcopilotstudio: { connectionReferenceLogicalName: 'cat_CopilotStudioKitAutomatedTests' },
          shared_office365: { connection: { connectionReferenceLogicalName: '' } },
        },
      }),
    );

    expect(result.connectionReferences).toEqual([
      'cat_CopilotStudioAcceleratorDataverse',
      'cat_CopilotStudioKitAutomatedTests',
    ]);
  });

  it('reads environment variables from metadata or a "(schema)" suffix and skips $ parameters', () => {
    const result = parseFlowDependencies(
      clientdata({
        definition: {
          parameters: {
            $connections: { defaultValue: {}, type: 'Object' },
            $authentication: { defaultValue: {}, type: 'SecureObject' },
            'Power Automate Region (cat_PowerAutomateEndpoint)': { type: 'String' },
            'Base URL': { type: 'String', metadata: { schemaName: 'cat_AgentChangeTrackerBaseEnvironmentURL' } },
            'Duplicate (CAT_POWERAUTOMATEENDPOINT)': { type: 'String' },
            'Plain parameter': { type: 'String' },
          },
        },
      }),
    );

    expect(result.environmentVariables).toEqual([
      'cat_PowerAutomateEndpoint',
      'cat_AgentChangeTrackerBaseEnvironmentURL',
    ]);
  });

  it('returns empty lists for invalid or missing clientdata', () => {
    const empty = { connectionReferences: [], environmentVariables: [] };
    expect(parseFlowDependencies(undefined)).toEqual(empty);
    expect(parseFlowDependencies('')).toEqual(empty);
    expect(parseFlowDependencies('{not json')).toEqual(empty);
    expect(parseFlowDependencies('[]')).toEqual(empty);
    expect(parseFlowDependencies(JSON.stringify({ schemaVersion: '1.0.0.0' }))).toEqual(empty);
  });
});

describe('mergeDependencyNames', () => {
  it('lists known names first in order, then discovered names sorted, each with the flows using it', () => {
    const result = mergeDependencyNames(
      ['cat_Second', 'cat_First'],
      [
        { name: 'Flow A', names: ['cat_zeta', 'CAT_FIRST'] },
        { name: 'Flow B', names: ['cat_Alpha', 'cat_First', 'cat_zeta'] },
      ],
    );

    expect(result).toEqual([
      { name: 'cat_Second', usedBy: [] },
      { name: 'cat_First', usedBy: ['Flow A', 'Flow B'] },
      { name: 'cat_Alpha', usedBy: ['Flow B'] },
      { name: 'cat_zeta', usedBy: ['Flow A', 'Flow B'] },
    ]);
  });
});

describe('orderForActivation', () => {
  it('turns on the deepest child flows first and keeps the given order otherwise', () => {
    const names = [
      'Agent Insights | On Demand',
      'Agent Insights | Pull Agent Metrics (Child)',
      'Agent Insights | Pull Transcript Metrics Per Date (Great-Grandchild)',
      'Agent Insights | Scheduler',
      'Agent Insights | Transcript Metrics Date Range (Grandchild)',
    ];

    expect(orderForActivation(names.map((name) => ({ name }))).map((flow) => flow.name)).toEqual([
      'Agent Insights | Pull Transcript Metrics Per Date (Great-Grandchild)',
      'Agent Insights | Transcript Metrics Date Range (Grandchild)',
      'Agent Insights | Pull Agent Metrics (Child)',
      'Agent Insights | On Demand',
      'Agent Insights | Scheduler',
    ]);
  });
});
