// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../components/ConfirmDialog';

let host: HTMLDivElement;
let root: Root;

async function render(destructive: boolean) {
  await act(async () => {
    root.render(
      <ConfirmDialog open title="Delete agent" confirmLabel="Delete agent" destructive={destructive} onConfirm={vi.fn()} onDismiss={vi.fn()}>
        This can&apos;t be undone.
      </ConfirmDialog>,
    );
  });
}

function actionLabels(): string[] {
  const actions = document.querySelector('.fui-DialogActions');
  return [...(actions?.querySelectorAll('button') ?? [])].map((button) => button.textContent ?? '');
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
});

it('puts Cancel first and adds a close button for a destructive action', async () => {
  await render(true);
  expect(actionLabels()).toEqual(['Cancel', 'Delete agent']);
  expect(document.querySelector('button[aria-label="Close"]')).not.toBeNull();
});

it('moves the focus to Cancel when a destructive dialog opens', async () => {
  await render(true);
  await act(async () => { await new Promise((resolve) => requestAnimationFrame(resolve)); });
  expect(document.activeElement?.textContent).toBe('Cancel');
});

it('puts the confirm action first for other actions', async () => {
  await render(false);
  expect(actionLabels()).toEqual(['Delete agent', 'Cancel']);
  expect(document.querySelector('button[aria-label="Close"]')).toBeNull();
});
