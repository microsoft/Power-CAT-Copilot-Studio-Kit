// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Button } from '@fluentui/react-components';
import { BasicDataGrid, type BasicDataGridColumn } from '../../agent-inventory/components/shared/BasicDataGrid';

type Row = { id: string; name: string };

let host: HTMLDivElement;
let root: Root;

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

it('lets arrow keys reach a control that is the only focusable element in its cell', async () => {
  const columns: BasicDataGridColumn<Row>[] = [
    { key: 'open', label: 'Case ID', width: '120px', focusMode: 'none', render: (row) => <Button>{row.id}</Button> },
    { key: 'name', label: 'Agent', width: '200px' },
  ];
  await act(async () => {
    root.render(
      <BasicDataGrid title="Cases" columns={columns} records={[{ id: 'C-1', name: 'Agent one' }]} getRecordId={(row) => row.id} showSearch={false} showPagination={false} />,
    );
  });
  const [linkCell, nameCell] = [...host.querySelectorAll('[role="gridcell"]')];
  expect(linkCell.hasAttribute('tabindex')).toBe(false);
  expect(nameCell.getAttribute('tabindex')).toBe('0');
});
