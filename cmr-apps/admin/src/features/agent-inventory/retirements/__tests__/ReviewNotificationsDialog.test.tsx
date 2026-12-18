// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ReviewNotificationsDialog } from '../components/ReviewNotificationsDialog';
import type { ImpactRow } from '../contracts/types';

const send = vi.hoisted(() => ({
  mutate: vi.fn(),
  reset: vi.fn(),
  isPending: false,
  isError: false,
}));
vi.mock('../hooks/useModelRetirements', () => ({
  useModelAssessmentBase: () => ({ data: 'https://kit.example/assessment' }),
  useSendRetirementNotifications: () => send,
}));

const rows: ImpactRow[] = ['Finance', 'Travel'].map((owner, index) => ({
  id: `impact-${index}`,
  agentName: `${owner} agent`,
  environment: 'Production',
  environmentId: 'env',
  copilotAgentId: `agent-${index}`,
  owner,
  ownerEmail: `${owner.toLowerCase()}@example.com`,
  ownerUnknown: false,
  currentModel: 'Old model',
  replacementModel: 'New model',
  harness: 'Standard',
  migrationDate: '2026-12-23',
  daysLeft: 5,
  timing: 'urgent',
  notificationStatus: 'New',
  exceptionRequired: false,
  impactStatus: 'Active',
  closed: false,
  exception: false,
  gate: '',
  displayStatus: 'New',
  eligible: true,
}));

let host: HTMLDivElement;
let root: Root;
const onClose = vi.fn();
const onSent = vi.fn();

async function render(open = true, impacts = rows) {
  await act(async () => {
    root.render(<ReviewNotificationsDialog open={open} rows={impacts} onClose={onClose} onSent={onSent} />);
  });
}

function button(text: string): HTMLButtonElement {
  const found = [...document.querySelectorAll('button')].find((element) => element.textContent === text);
  if (!found) throw new Error(`Button not found: ${text}`);
  return found;
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.clearAllMocks();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
});

it('previews formatted emails for each owner without template editing controls', async () => {
  await render();
  expect(document.querySelector('textarea')).toBeNull();
  expect(document.querySelector('[role="dialog"]')?.textContent).not.toContain('Reset template');
  expect(document.querySelector('iframe')?.srcdoc).toContain('Hello Finance,');
  const travelTab = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    .find((tab) => tab.textContent?.includes('Travel'));
  if (!travelTab) throw new Error('Travel tab not found');
  await act(async () => { travelTab.click(); });
  const preview = document.querySelector('iframe')?.srcdoc;
  expect(preview).toContain('Hello Travel,');
  expect(preview).toContain('Test in Model Assessment');
  if (!preview) throw new Error('Email preview not found');
  const email = new DOMParser().parseFromString(preview, 'text/html');
  expect(email.querySelectorAll('tbody tr')).toHaveLength(1);
  expect(email.querySelector('tbody')?.textContent).toContain('Travel agent');
  expect(email.querySelector('tbody')?.textContent).toContain('Production');
  expect(email.querySelector('tbody a')?.getAttribute('href')).toBe('https://kit.example/assessment?environmentId=env&agentId=agent-1');
  await act(async () => { button('Send 2 emails').click(); });
  const groups = send.mutate.mock.calls[0][0];
  expect(groups).toHaveLength(2);
  expect(groups[0].body).toContain('Hello Finance,');
  expect(groups[1].body).toContain('Hello Travel,');
  expect(groups[1].body).toContain('Agent: Travel agent\nEnvironment: Production');
  expect(groups[1].htmlBody).toBe(preview);
});

it('uses the same table and assessment test link for a single affected model', async () => {
  await render(true, [rows[0]]);
  const preview = document.querySelector('iframe')?.srcdoc;
  if (!preview) throw new Error('Email preview not found');
  const email = new DOMParser().parseFromString(preview, 'text/html');
  expect(email.querySelectorAll('tbody tr')).toHaveLength(1);
  expect(email.querySelector('tbody a')?.textContent).toBe('Test in Model Assessment');
  expect(button('Send 1 email').disabled).toBe(false);
  await act(async () => { button('Send 1 email').click(); });
  expect(send.mutate.mock.calls[0][0][0].htmlBody).toBe(preview);
});

it('starts a new review with the first owner selected', async () => {
  await render();
  const travelTab = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    .find((tab) => tab.textContent?.includes('Travel'));
  if (!travelTab) throw new Error('Travel tab not found');
  await act(async () => { travelTab.click(); });
  await render(false);
  await render();
  expect(document.querySelector('iframe')?.srcdoc).toContain('Hello Finance,');
});
