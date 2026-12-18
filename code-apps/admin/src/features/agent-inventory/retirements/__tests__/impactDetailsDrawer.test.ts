// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImpactDetailsDrawer } from '../components/ImpactDetailsDrawer';
import type { ImpactRow } from '../contracts/types';

vi.mock('../hooks/useModelRetirements', () => ({
  useModelAssessmentBase: () => ({ data: 'https://example.test/assessment', isLoading: false }),
}));

const row: ImpactRow = {
  id: 'impact-one',
  agentName: 'Sample agent',
  environment: 'Test environment',
  environmentId: 'environment-one',
  copilotAgentId: 'agent-one',
  owner: 'Example owner',
  ownerEmail: 'owner@example.test',
  ownerUnknown: false,
  currentModel: 'Current model name',
  replacementModel: 'Replacement model name',
  harness: 'Standard',
  migrationDate: '2027-02-01',
  daysLeft: 30,
  timing: 'upcoming',
  notificationStatus: 'New',
  exceptionRequired: false,
  impactStatus: 'Active',
  closed: false,
  exception: false,
  gate: '',
  displayStatus: 'New',
  eligible: true,
};

let host: HTMLDivElement;
let root: Root;
let review: ReturnType<typeof vi.fn<(impact: ImpactRow) => void>>;
let close: ReturnType<typeof vi.fn<() => void>>;

async function mount(notifyDisabledReason?: string) {
  await act(async () => root.render(createElement(MemoryRouter, null, createElement(ImpactDetailsDrawer, {
    row,
    notifications: [],
    onClose: close,
    onReviewNotification: review,
    notifyDisabledReason,
  }))));
}

function button(name: string) {
  const found = [...document.querySelectorAll('button')].find((item) => item.textContent === name || item.getAttribute('aria-label') === name);
  if (!found) throw new Error(`Missing button: ${name}`);
  return found;
}

async function click(element: HTMLElement) {
  await act(async () => element.click());
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  review = vi.fn();
  close = vi.fn();
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('retirement impact details drawer', () => {
  it('groups owner details and preserves the notification and close actions', async () => {
    await mount();
    const title = document.querySelector('.fui-DrawerHeaderTitle');
    expect(title?.textContent).toContain(row.agentName);
    expect(title?.textContent).toContain(row.displayStatus);
    const details = document.querySelector('section[aria-label="Agent details"]');
    expect(details?.textContent).toContain(row.ownerEmail);
    expect(details?.textContent).toContain(row.environment);
    expect(details?.querySelectorAll('dt')).toHaveLength(7);
    expect(document.querySelector('section[aria-label="Exceptions and extensions"]')).not.toBeNull();
    expect(document.querySelector('section[aria-label="Notification history"]')?.textContent).toContain('No owner notifications');
    await click(button('Notify owner'));
    expect(review).toHaveBeenCalledWith(row);
    await click(button('Close'));
    expect(close).toHaveBeenCalledOnce();
  });

  it('keeps the expanded model transition visible through the assessment handoff', async () => {
    await mount();
    await click(button('Test in Model Assessment'));
    expect(document.body.textContent).toContain('Current model');
    expect(document.body.textContent).toContain(row.currentModel);
    expect(document.body.textContent).toContain('Replacement model');
    expect(document.body.textContent).toContain(row.replacementModel);
    expect(document.body.textContent).toContain('30 days remaining');
    expect(button('Open in Model Assessment').disabled).toBe(false);
    const actions = document.querySelector('[role="group"][aria-label="Model Assessment actions"]');
    expect([...actions!.querySelectorAll('button')].map((action) => action.textContent)).toEqual([
      'Copy link', 'Open in Model Assessment',
    ]);
    expect(actions?.contains(button('Back'))).toBe(false);
    await click(button('Back'));
    expect(document.querySelector('section[aria-label="Agent details"]')).not.toBeNull();
  });

  it('does not enable notifications while a preview date is active', async () => {
    await mount('Notifications are turned off while previewing another date.');
    expect(button('Notify owner').getAttribute('aria-disabled')).toBe('true');
    await click(button('Notify owner'));
    expect(review).not.toHaveBeenCalled();
  });
});
