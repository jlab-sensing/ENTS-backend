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
  expect(h.mutate).toHaveBeenCalledWith({ cellId: 1, archive: true });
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
  expect(h.mutate).toHaveBeenCalledWith({ cellId: 1, archive: true });
});
