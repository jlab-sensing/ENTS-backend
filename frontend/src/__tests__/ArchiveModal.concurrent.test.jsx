import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axios from 'axios';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import ArchiveModal from '../pages/dashboard/components/ArchiveModal';

const h = vi.hoisted(() => ({ props: null }));
vi.mock('@dnd-kit/core', async (orig) => {
  const real = await orig();
  return {
    ...real,
    DndContext: (p) => {
      h.props = p;
      return <real.DndContext {...p} />;
    },
  };
});

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const column = (name) => within(screen.getByRole('heading', { name }).parentElement.parentElement);

const move = (id, over) => {
  act(() => h.props.onDragStart({ active: { id }, over: { id: over } }));
  act(() => h.props.onDragOver({ active: { id }, over: { id: over } }));
  act(() => h.props.onDragEnd({ active: { id }, over: { id } }));
};

let queryClient;

beforeEach(() => {
  h.props = null;
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  queryClient.clear();
  vi.restoreAllMocks();
});

test('overlapping Cell A and Cell B saves via real useSetCellArchive isolate rollback and allow retry', async () => {
  const firstA = deferred();
  const firstB = deferred();
  const retryA = deferred();
  const putSpy = vi
    .spyOn(axios, 'put')
    .mockReturnValueOnce(firstA.promise)
    .mockReturnValueOnce(firstB.promise)
    .mockReturnValueOnce(retryA.promise);

  render(
    <QueryClientProvider client={queryClient}>
      <ArchiveModal
        cells={{
          data: [
            { id: 1, name: 'A', archive: false },
            { id: 2, name: 'B', archive: false },
          ],
        }}
      />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button'));

  move(1, 'archive');
  await waitFor(() => expect(putSpy).toHaveBeenCalledTimes(1));
  expect(putSpy).toHaveBeenNthCalledWith(
    1,
    `${process.env.PUBLIC_URL}/api/cell/1`,
    { archive: true },
    { headers: { 'Content-Type': 'application/json' } },
  );

  move(2, 'archive');
  await waitFor(() => expect(putSpy).toHaveBeenCalledTimes(2));
  expect(putSpy).toHaveBeenNthCalledWith(
    2,
    `${process.env.PUBLIC_URL}/api/cell/2`,
    { archive: true },
    { headers: { 'Content-Type': 'application/json' } },
  );
  expect(queryClient.isMutating()).toBe(2);
  expect(column('Archive').getByText('A')).toBeTruthy();
  expect(column('Archive').getByText('B')).toBeTruthy();

  // Reject Cell A while Cell B is still pending
  firstA.reject(new Error('save A failed'));
  await waitFor(() => {
    expect(column('Active Cells').getByText('A')).toBeTruthy();
    expect(column('Archive').queryByText('A')).toBeNull();
  });
  expect(queryClient.isMutating()).toBe(1);
  expect(column('Archive').getByText('B')).toBeTruthy();
  expect(column('Active Cells').queryByText('B')).toBeNull();

  // Settle Cell B and confirm Cell B remains archived and Cell A stays reverted
  firstB.resolve({ data: { id: 2, archive: true } });
  await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  expect(column('Archive').getByText('B')).toBeTruthy();
  expect(column('Active Cells').getByText('A')).toBeTruthy();
  expect(column('Archive').queryByText('A')).toBeNull();

  // Retry moving Cell A to Archive
  move(1, 'archive');
  await waitFor(() => expect(putSpy).toHaveBeenCalledTimes(3));
  expect(putSpy).toHaveBeenNthCalledWith(
    3,
    `${process.env.PUBLIC_URL}/api/cell/1`,
    { archive: true },
    { headers: { 'Content-Type': 'application/json' } },
  );
  expect(column('Archive').getByText('A')).toBeTruthy();
  expect(column('Archive').getByText('B')).toBeTruthy();

  retryA.resolve({ data: { id: 1, archive: true } });
  await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  expect(column('Archive').getByText('A')).toBeTruthy();
  expect(column('Archive').getByText('B')).toBeTruthy();
});
