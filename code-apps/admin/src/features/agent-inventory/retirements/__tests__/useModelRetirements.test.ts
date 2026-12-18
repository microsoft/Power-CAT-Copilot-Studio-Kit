// @vitest-environment jsdom
import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentUsageRecord } from '../../contracts/types';
import type { RetirementImpact } from '../contracts/types';
import { useModelRetirements, useSendRetirementNotifications } from '../hooks/useModelRetirements';
import { planNotifications } from '../services/retirementLogic';

const mocks = vi.hoisted(() => ({
  usage: vi.fn<(startDate: Date) => Promise<AgentUsageRecord[]>>(),
  impacts: vi.fn<() => Promise<RetirementImpact[]>>(),
  recordNotifications: vi.fn().mockResolvedValue(1),
}));

vi.mock('../../services/AgentInventoryUsageService', () => ({
  AgentInventoryUsageService: { listSince: mocks.usage },
}));
vi.mock('../../hooks/useAllAgents', () => ({
  useAllAgents: () => ({ isSuccess: true, data: [{ id: 'details', agentId: 'agent', environmentId: 'env', name: 'Sample agent', aggregateCredits: 0 }] }),
}));
vi.mock('../services/modelAssessmentLinkService', () => ({ resolveModelAssessmentBase: vi.fn() }));
vi.mock('../services/ModelRetirementService', () => ({
  ModelRetirementService: {
    listCatalog: async () => [],
    listImpacts: mocks.impacts,
    listRecentScans: async () => [],
    listAgentsFallback: async () => [],
    recordNotifications: mocks.recordNotifications,
  },
}));

let root: Root;
let host: HTMLDivElement;
let client: QueryClient;
let model: ReturnType<typeof useModelRetirements> | undefined;
let sender: ReturnType<typeof useSendRetirementNotifications> | undefined;

function Probe() {
  const result = useModelRetirements();
  const send = useSendRetirementNotifications();
  useEffect(() => { model = result; sender = send; }, [result, send]);
  return null;
}

async function settled() {
  await vi.waitFor(async () => {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(model?.isLoading).toBe(false);
  });
}

async function mount() {
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Probe))));
  await settled();
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-16T12:00:00Z'));
  mocks.usage.mockReset().mockResolvedValue([
    { id: 'usage', agentId: 'AGENT', environmentId: 'ENV', billedCredits: 40, nonBilledCredits: 2, usageDate: '2026-12-10' },
  ]);
  mocks.impacts.mockReset().mockResolvedValue([{
    id: 'impact', name: 'Sample agent', agentId: 'agent', environmentId: 'env', currentModel: 'Old model',
    migrationDate: '2027-02-01', ownerUnknown: true, notificationStatus: 'New', impactStatus: 'Active',
    exceptionRequired: false, usageCredits180d: 0,
  }]);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  model = undefined;
  sender = undefined;
  mocks.recordNotifications.mockClear();
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  host.remove();
  vi.useRealTimers();
});

describe('retirement usage history', () => {
  it('records the formatted HTML body for delivery rather than the plain-text fallback', async () => {
    await mount();
    if (!model || !sender) throw new Error('Retirement hooks did not initialize');
    const { groups } = planNotifications([{
      ...model.impactRows[0], owner: 'Sample owner', ownerEmail: 'owner@example.com',
      ownerUnknown: false, eligible: true,
    }], 'https://kit.example/assessment');
    const send = sender;
    await act(async () => { await send.mutateAsync(groups); });
    expect(mocks.recordNotifications).toHaveBeenCalledWith([
      expect.objectContaining({ body: groups[0].htmlBody, impactIds: [groups[0].rows[0].id] }),
    ]);
    expect(groups[0].htmlBody).toContain('<table');
  });

  it('fetches the last 180 days from Usage History and includes the totals and date in impacted rows', async () => {
    await mount();
    expect(mocks.usage).toHaveBeenCalledWith(new Date('2026-06-19T00:00:00Z'));
    expect(model?.impactRows[0]).toMatchObject({ usageCredits: 42, lastUsedOn: '2026-12-10' });
    expect(model?.usageError).toBeUndefined();
  });

  it('reloads usage history with retirement data when the user refreshes', async () => {
    await mount();
    mocks.usage.mockResolvedValue([{ id: 'usage', agentId: 'agent', environmentId: 'env', billedCredits: 80, nonBilledCredits: 4, usageDate: '2026-12-15' }]);
    await act(async () => { await model?.refetch(); });
    await settled();
    expect(mocks.usage).toHaveBeenCalledTimes(2);
    expect(model?.impactRows[0]).toMatchObject({ usageCredits: 84, lastUsedOn: '2026-12-15' });
  });

  it('surfaces a usage query failure while retaining retirement data and snapshot usage', async () => {
    const error = new Error('Usage history unavailable');
    mocks.usage.mockRejectedValue(error);
    await mount();
    expect(model?.usageError).toBe(error);
    expect(model?.isError).toBe(false);
    expect(model?.impactRows[0]).toMatchObject({ id: 'impact', usageCredits: 0 });
  });
});
