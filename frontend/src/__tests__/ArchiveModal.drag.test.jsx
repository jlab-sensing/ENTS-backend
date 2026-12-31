import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import ArchiveModal from '../pages/dashboard/components/ArchiveModal';

const h = vi.hoisted(() => ({ props: null, mutateAsync: vi.fn(() => Promise.resolve()) }));
vi.mock('../services/cell', () => ({ useSetCellArchive: () => ({ mutateAsync: h.mutateAsync }) }));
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

beforeEach(() => h.mutateAsync.mockReset().mockResolvedValue(undefined));

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};
const flush = () =>
  act(async () => {
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve();
    }
  });
const event = (over) => ({ active: { id: 1 }, over: over === null ? null : { id: over } });
const open = () => {
  render(<ArchiveModal cells={{ data: [{ id: 1, name: 'A', archive: false }] }} />);
  fireEvent.click(screen.getByRole('button'));
};
const column = (name) => within(screen.getByRole('heading', { name }).parentElement.parentElement);
const move = (over) => {
  act(() => h.props.onDragStart(event(over)));
  act(() => h.props.onDragOver(event(over)));
  act(() => h.props.onDragEnd(event(1)));
};
const moveToArchive = () => {
  act(() => h.props.onDragStart(event('archive')));
  act(() => h.props.onDragOver(event('archive')));
  expect(column('Archive').getByText('A')).toBeTruthy();
};
const expectRestored = () => {
  expect(column('Active Cells').getByText('A')).toBeTruthy();
  expect(column('Archive').queryByText('A')).toBeNull();
  expect(h.mutateAsync).not.toHaveBeenCalled();
};

test('saves only when the column changes', async () => {
  open();
  move('unarchive');
  await flush();
  expect(h.mutateAsync).not.toHaveBeenCalled();
  move('archive');
  await flush();
  expect(h.mutateAsync).toHaveBeenCalledWith({ cellId: 1, archive: true });
});

test('dropping outside restores the original column', async () => {
  open();
  moveToArchive();
  act(() => h.props.onDragEnd(event(null)));
  await flush();
  expectRestored();
});

test('cancelling restores the original column', async () => {
  open();
  moveToArchive();
  act(() => h.props.onDragCancel());
  await flush();
  expectRestored();
});

test('saves when all drag events land in one batch', async () => {
  open();
  act(() => {
    h.props.onDragStart(event('archive'));
    h.props.onDragOver(event('archive'));
    h.props.onDragEnd(event(1));
  });
  await flush();
  expect(h.mutateAsync).toHaveBeenCalledWith({ cellId: 1, archive: true });
});

test('failed save reverts the column and allows retrying the drop', async () => {
  const first = deferred();
  const second = deferred();
  h.mutateAsync.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  open();

  move('archive');
  await flush();
  expect(column('Archive').getByText('A')).toBeTruthy();
  expect(h.mutateAsync).toHaveBeenCalledTimes(1);

  first.reject(new Error('save failed'));
  await flush();
  expect(column('Active Cells').getByText('A')).toBeTruthy();
  expect(column('Archive').queryByText('A')).toBeNull();

  move('archive');
  await flush();
  expect(column('Archive').getByText('A')).toBeTruthy();
  expect(h.mutateAsync).toHaveBeenCalledTimes(2);
  expect(h.mutateAsync).toHaveBeenLastCalledWith({ cellId: 1, archive: true });

  second.resolve();
  await flush();
  expect(column('Archive').getByText('A')).toBeTruthy();
});

test('serializes overlapping failed saves and restores the original settled state', async () => {
  const first = deferred();
  const second = deferred();
  const third = deferred();
  h.mutateAsync
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise)
    .mockReturnValueOnce(third.promise);
  open();

  // Move 1: false -> true, Move 2: true -> false, Move 3: false -> true
  move('archive');
  move('unarchive');
  move('archive');
  await flush();
  expect(h.mutateAsync).toHaveBeenCalledTimes(1);
  expect(h.mutateAsync).toHaveBeenNthCalledWith(1, { cellId: 1, archive: true });
  expect(column('Archive').getByText('A')).toBeTruthy();

  first.reject(new Error('first failed'));
  await flush();
  expect(h.mutateAsync).toHaveBeenCalledTimes(2);
  expect(h.mutateAsync).toHaveBeenNthCalledWith(2, { cellId: 1, archive: false });
  expect(column('Archive').getByText('A')).toBeTruthy();

  second.reject(new Error('second failed'));
  await flush();
  expect(h.mutateAsync).toHaveBeenCalledTimes(3);
  expect(h.mutateAsync).toHaveBeenNthCalledWith(3, { cellId: 1, archive: true });
  expect(column('Archive').getByText('A')).toBeTruthy();

  third.reject(new Error('third failed'));
  await flush();
  expect(column('Active Cells').getByText('A')).toBeTruthy();
  expect(column('Archive').queryByText('A')).toBeNull();
});

test('rolls back to the last succeeded server state when a later queued save fails', async () => {
  const first = deferred();
  const second = deferred();
  h.mutateAsync.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  open();

  move('archive');
  move('unarchive');
  await flush();
  expect(h.mutateAsync).toHaveBeenCalledTimes(1);

  first.resolve();
  await flush();
  expect(h.mutateAsync).toHaveBeenCalledTimes(2);
  expect(h.mutateAsync).toHaveBeenNthCalledWith(2, { cellId: 1, archive: false });

  second.reject(new Error('second failed'));
  await flush();
  expect(column('Archive').getByText('A')).toBeTruthy();
  expect(column('Active Cells').queryByText('A')).toBeNull();
});

test('after save succeeds, an unchanged drop does not call mutateAsync again', async () => {
  open();
  move('archive');
  await flush();
  expect(h.mutateAsync).toHaveBeenCalledTimes(1);
  expect(column('Archive').getByText('A')).toBeTruthy();

  move('archive');
  await flush();
  expect(h.mutateAsync).toHaveBeenCalledTimes(1);
});

test('collisionDetection ignores drops outside columns and scopes to the hovered column', () => {
  open();
  const rect = (left, top, width, height) => ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  });
  const container = (id, columnID) => ({
    id,
    data: { current: columnID ? { columnID } : undefined },
  });
  const makeArgs = (pointerCoordinates) => ({
    pointerCoordinates,
    collisionRect: rect(10, 10, 50, 20),
    droppableRects: new Map([
      ['unarchive', rect(0, 0, 100, 200)],
      ['archive', rect(120, 0, 100, 200)],
      [1, rect(10, 10, 80, 30)],
      [2, rect(130, 10, 80, 30)],
    ]),
    droppableContainers: [
      container('unarchive'),
      container('archive'),
      container(1, 'unarchive'),
      container(2, 'archive'),
    ],
  });

  expect(h.props.collisionDetection(makeArgs({ x: 110, y: 50 }))).toEqual([]);
  const hits = h.props.collisionDetection(makeArgs({ x: 150, y: 50 }));
  expect(hits.length).toBeGreaterThan(0);
  expect(hits.map(({ id }) => id)).toEqual(expect.arrayContaining([2, 'archive']));
  expect(hits.map(({ id }) => id)).not.toContain('unarchive');
  expect(hits.map(({ id }) => id)).not.toContain(1);
});

test('Escape during active drag keeps modal open, does not save, and propagates to document', async () => {
  const onDocumentKeyDown = vi.fn();
  document.addEventListener('keydown', onDocumentKeyDown);
  try {
    open();
    moveToArchive();
    const heading = screen.getByRole('heading', { name: 'Manage Archives' });
    const escapeEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => {
      heading.dispatchEvent(escapeEvent);
    });
    await flush();

    expect(screen.getByRole('heading', { name: 'Manage Archives' })).toBeTruthy();
    expect(h.mutateAsync).not.toHaveBeenCalled();
    expect(onDocumentKeyDown).toHaveBeenCalledTimes(1);
    expect(onDocumentKeyDown.mock.calls[0][0].key).toBe('Escape');
    expect(onDocumentKeyDown.mock.calls[0][0].defaultPrevented).toBe(false);
  } finally {
    document.removeEventListener('keydown', onDocumentKeyDown);
  }
});
