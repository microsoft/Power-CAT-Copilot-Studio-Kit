import { describe, expect, it, vi } from 'vitest';

vi.mock('@microsoft/power-apps/app', () => ({ getContext: vi.fn() }));

const { appendModelAssessmentParams } = await import('../../../../shared/utils/mda-navigation');
const { readAgentLink } = await import('../agent-link');

describe('Model Assessment link on the Power Apps play URL', () => {
  it('copies top-level play parameters into the route, matching names in any case', () => {
    const route = appendModelAssessmentParams('/advanced-testing/model-assessment', {
      deeplink: '/advanced-testing/model-assessment',
      AgentId: ' 93496F66-97E8-F111-84E9-7CED8D1D0774 ',
      environmentUrl: 'https://orgfa02d9d2.crm.dynamics.com/',
      tenantId: 'not copied',
    });

    const [pathname, query] = route.split('?');
    expect(pathname).toBe('/advanced-testing/model-assessment');
    expect(readAgentLink(new URLSearchParams(query))).toEqual({
      agentId: '93496F66-97E8-F111-84E9-7CED8D1D0774',
      environmentUrl: 'https://orgfa02d9d2.crm.dynamics.com/',
    });
    expect(query).not.toContain('tenantId');
  });

  it('keeps parameters already in the deeplink and leaves other routes alone', () => {
    expect(appendModelAssessmentParams('/advanced-testing/model-assessment?agentId=a', { agentId: 'b' }))
      .toBe('/advanced-testing/model-assessment?agentId=a');
    expect(appendModelAssessmentParams('/agent-review-tool', { agentId: 'b' })).toBe('/agent-review-tool');
  });
});
