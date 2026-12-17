// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImpactedAgentsTab } from '../components/ImpactedAgentsTab';
import type { ImpactRow } from '../contracts/types';

vi.mock('../../components/shared/ExportButton', () => ({ default: () => null }));

const masterLabel = 'Select all eligible agents matching filters and search';
let host: HTMLDivElement;
let root: Root;
let review: ReturnType<typeof vi.fn<(rows: ImpactRow[]) => void>>;

function impact(id: string, overrides: Partial<ImpactRow> = {}): ImpactRow {
  return {
    id,
    agentName: `Agent ${id}`,
    environment: 'Test environment',
    ownerUnknown: false,
    currentModel: 'Old model',
    replacementModel: 'New model',
    harness: 'Standard',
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
    ...overrides,
  };
}

async function mount(rows: ImpactRow[]) {
  await act(async () => root.render(createElement(ImpactedAgentsTab, {
    rows,
    filter: 'active',
    onFilterChange: vi.fn(),
    onOpen: vi.fn(),
    onReviewNotifications: review,
  })));
}

function checkbox(label: string): HTMLInputElement {
  const input = host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (!input) throw new Error(`Missing checkbox: ${label}`);
  return input;
}

async function click(element: HTMLElement) {
  await act(async () => element.click());
}

async function search(value: string) {
  const input = host.querySelector<HTMLInputElement>('input[placeholder]');
  if (!input) throw new Error('Missing search input');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  review = vi.fn();
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('impacted agent master selection', () => {
  it('shows prominent guidance and labels the search and filter controls', async () => {
    await mount([impact('one')]);
    expect(host.querySelector('[role="note"]')?.textContent).toContain('Notify agent owners');
    const labels = [...host.querySelectorAll('label')];
    for (const name of ['Search impacted agents', 'Impact status', 'Harness', 'Environment']) {
      const label = labels.find((item) => item.textContent === name);
      expect(label).toBeDefined();
      expect(document.getElementById(label?.htmlFor ?? '')).not.toBeNull();
    }
  });

  it('renders agent state chips separately from the environment, without inventing missing states', async () => {
    const states = ['Available', 'Blocked', 'Draft', 'Unknown'];
    await mount([
      ...states.map((agentState) => impact(agentState, { agentState })),
      impact('no-state'),
    ]);
    for (const state of states) {
      const link = [...host.querySelectorAll('button')].find((item) => item.textContent === `Agent ${state}`);
      const metadata = link?.nextElementSibling;
      expect(metadata?.firstElementChild?.textContent).toBe('Test environment');
      expect(metadata?.lastElementChild?.textContent).toBe(state);
      expect(metadata?.lastElementChild?.querySelector('[aria-hidden="true"]')).not.toBeNull();
    }
    const link = [...host.querySelectorAll('button')].find((item) => item.textContent === 'Agent no-state');
    expect(link?.nextElementSibling?.children).toHaveLength(1);
    expect(link?.nextElementSibling?.textContent).toBe('Test environment');
  });

  it('shows known usage while distinguishing missing usage dates from inactivity', async () => {
    await mount([
      impact('used', { usageCredits: 42, lastUsedOn: '2026-12-10' }),
      impact('unknown'),
    ]);
    expect(host.textContent).toContain('42 credits');
    expect(host.textContent).toContain('Last used');
    expect(host.textContent).toContain('No usage data');
    expect(host.textContent).toContain('Last used unavailable');
    expect(host.textContent).not.toContain('Not used recently');
  });

  it('selects eligible matches across pages without selecting blocked rows', async () => {
    const eligible = Array.from({ length: 26 }, (_, index) => impact(String(index)));
    const blocked = impact('blocked', { ownerUnknown: true, eligible: false });
    await mount([blocked, ...eligible]);
    expect(host.textContent).not.toContain('Select ready to notify');
    expect(checkbox('Agent blocked: No owner email: assign an owner in the inventory first').disabled).toBe(true);
    await click(checkbox(masterLabel));
    expect(checkbox(masterLabel).checked).toBe(true);
    expect(host.textContent).toContain('26 agent impacts selected');
    expect(host.textContent).not.toContain('0 excluded from sending');
    const button = [...host.querySelectorAll('button')].find((item) => item.textContent === 'Review notifications');
    if (!button) throw new Error('Missing review button');
    await click(button);
    expect(review).toHaveBeenCalledWith(eligible);
    await click(checkbox(masterLabel));
    expect(host.textContent).not.toContain('agent impacts selected');
  });

  it('shows partial selection and completes it from the header', async () => {
    await mount([impact('one'), impact('two')]);
    await click(checkbox('Select Agent one'));
    expect(checkbox(masterLabel).indeterminate).toBe(true);
    await click(checkbox(masterLabel));
    expect(checkbox(masterLabel).checked).toBe(true);
    expect(checkbox(masterLabel).indeterminate).toBe(false);
    expect(checkbox('Select Agent two').checked).toBe(true);
  });

  it('clears selection from the Fluent notification banner', async () => {
    await mount([impact('one'), impact('two')]);
    await click(checkbox(masterLabel));
    const banner = host.querySelector('.fui-MessageBar[role="status"]');
    expect(banner?.textContent).toContain('2 agent impacts selected');
    expect(banner?.textContent).toContain('2 eligible to notify');
    expect(host.querySelector('[role="note"]')).toBeNull();
    const clear = [...(banner?.querySelectorAll('button') ?? [])].find((item) => item.textContent === 'Clear selection');
    if (!clear) throw new Error('Missing clear selection action');
    await click(clear);
    expect(host.querySelector('.fui-MessageBar[role="status"]')).toBeNull();
    expect(checkbox(masterLabel).checked).toBe(false);
    expect(checkbox('Select Agent one').checked).toBe(false);
    expect(checkbox('Select Agent two').checked).toBe(false);
    expect(host.querySelector('[role="note"]')?.textContent).toContain('use the header checkbox');
  });

  it('distinguishes selected impacts that become ineligible before review', async () => {
    await mount([impact('one'), impact('two')]);
    await click(checkbox(masterLabel));
    await mount([impact('one'), impact('two', { eligible: false, displayStatus: 'Queued' })]);
    const banner = host.querySelector('.fui-MessageBar[role="status"]');
    expect(banner?.textContent).toContain('2 agent impacts selected');
    expect(banner?.textContent).toContain('1 eligible to notify');
    expect(banner?.querySelector('.fui-Badge')?.textContent).toBe('1 excluded from sending');
  });

  it('limits bulk changes to search matches and preserves other selections', async () => {
    await mount([impact('one'), impact('two')]);
    await click(checkbox(masterLabel));
    await search('Agent one');
    expect(host.querySelector('input[aria-label="Select Agent two"]')).toBeNull();
    await click(checkbox(masterLabel));
    expect(host.textContent).toContain('1 agent impacts selected');
    await search('');
    expect(checkbox('Select Agent one').checked).toBe(false);
    expect(checkbox('Select Agent two').checked).toBe(true);
    expect(checkbox(masterLabel).indeterminate).toBe(true);
  });

  it('disables the header when no matching rows are eligible', async () => {
    await mount([impact('blocked', { ownerUnknown: true, eligible: false }), impact('resolved', { impactStatus: 'Resolved' })]);
    expect(checkbox(masterLabel).disabled).toBe(true);
    await mount([impact('one')]);
    await search('no matching agent');
    expect(checkbox(masterLabel).disabled).toBe(true);
  });
});
