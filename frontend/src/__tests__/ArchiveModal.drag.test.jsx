import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import ArchiveModal from '../pages/dashboard/components/ArchiveModal';

const h = vi.hoisted(() => ({ props: null, mutate: vi.fn() }));
vi.mock('../services/cell', () => ({ useSetCellArchive: () => ({ mutate: h.mutate }) }));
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

beforeEach(() => h.mutate.mockClear());

const event = (over) => ({ active: { id: 1 }, over: over === null ? null : { id: over } });
const open = () => {
  render(<ArchiveModal cells={{ data: [{ id: 1, name: 'A', archive: false }] }} />);
  fireEvent.click(screen.getByRole('button'));
};
const column = (name) => within(screen.getByRole('heading', { name }).parentElement.parentElement);
const moveToArchive = () => {
  act(() => h.props.onDragStart(event('archive')));
  act(() => h.props.onDragOver(event('archive')));
  expect(column('Archive').getByText('A')).toBeTruthy();
};
const expectRestored = () => {
  expect(column('Active Cells').getByText('A')).toBeTruthy();
  expect(column('Archive').queryByText('A')).toBeNull();
  expect(h.mutate).not.toHaveBeenCalled();
};

test('saves only when the column changes', () => {
  open();
  const drag = (over) => {
    act(() => h.props.onDragStart(event(over)));
    act(() => h.props.onDragOver(event(over)));
    act(() => h.props.onDragEnd(event(1)));
  };
  drag('unarchive');
  expect(h.mutate).not.toHaveBeenCalled();
  drag('archive');
  expect(h.mutate).toHaveBeenCalledWith(
    { cellId: 1, archive: true },
    expect.objectContaining({ onError: expect.any(Function), onSuccess: expect.any(Function) }),
  );
});

test('dropping outside restores the original column', () => {
  open();
  moveToArchive();
  act(() => h.props.onDragEnd(event(null)));
  expectRestored();
});

test('cancelling restores the original column', () => {
  open();
  moveToArchive();
  act(() => h.props.onDragCancel());
  expectRestored();
});

test('saves when all drag events land in one batch', () => {
  open();
  act(() => {
    h.props.onDragStart(event('archive'));
    h.props.onDragOver(event('archive'));
    h.props.onDragEnd(event(1));
  });
  expect(h.mutate).toHaveBeenCalledWith(
    { cellId: 1, archive: true },
    expect.objectContaining({ onError: expect.any(Function), onSuccess: expect.any(Function) }),
  );
});

test('onError reverts the column and allows retrying the drop', () => {
  open();
  const move = (over) => {
    act(() => h.props.onDragStart(event(over)));
    act(() => h.props.onDragOver(event(over)));
    act(() => h.props.onDragEnd(event(1)));
  };

  move('archive');
  expect(column('Archive').getByText('A')).toBeTruthy();
  expect(h.mutate).toHaveBeenCalledTimes(1);

  act(() => h.mutate.mock.calls[0][1].onError());
  expect(column('Active Cells').getByText('A')).toBeTruthy();
  expect(column('Archive').queryByText('A')).toBeNull();

  move('archive');
  expect(column('Archive').getByText('A')).toBeTruthy();
  expect(h.mutate).toHaveBeenCalledTimes(2);
  expect(h.mutate).toHaveBeenLastCalledWith(
    { cellId: 1, archive: true },
    expect.objectContaining({ onError: expect.any(Function), onSuccess: expect.any(Function) }),
  );
});

test('stale onError does not revert a newer move on the same cell', () => {
  open();
  const move = (over) => {
    act(() => h.props.onDragStart(event(over)));
    act(() => h.props.onDragOver(event(over)));
    act(() => h.props.onDragEnd(event(1)));
  };

  // Request 1: false -> true, Request 2: true -> false, Request 3: false -> true
  move('archive');
  move('unarchive');
  move('archive');
  expect(h.mutate).toHaveBeenCalledTimes(3);
  expect(column('Archive').getByText('A')).toBeTruthy();

  // Request 1's previousArchived is false, so a stale rollback would visibly move A back to Active Cells
  act(() => h.mutate.mock.calls[0][1].onError());
  expect(column('Archive').getByText('A')).toBeTruthy();
  expect(column('Active Cells').queryByText('A')).toBeNull();

  // Request 3 is still tracked, so its onError rolls A back
  act(() => h.mutate.mock.calls[2][1].onError());
  expect(column('Active Cells').getByText('A')).toBeTruthy();
  expect(column('Archive').queryByText('A')).toBeNull();
});

test('after onSuccess, an unchanged drop does not call mutate again', () => {
  open();
  const move = (over) => {
    act(() => h.props.onDragStart(event(over)));
    act(() => h.props.onDragOver(event(over)));
    act(() => h.props.onDragEnd(event(1)));
  };

  move('archive');
  expect(h.mutate).toHaveBeenCalledTimes(1);

  act(() => h.mutate.mock.calls[0][1].onSuccess());
  expect(column('Archive').getByText('A')).toBeTruthy();

  move('archive');
  expect(h.mutate).toHaveBeenCalledTimes(1);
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
