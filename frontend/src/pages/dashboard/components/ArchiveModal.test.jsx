/* eslint-disable react/prop-types */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ArchiveModal from './ArchiveModal';

let capturedDndHandlers = {};
const mutateAsyncMock = vi.fn();
const axiosPrivateMock = { put: vi.fn() };

vi.mock('../../../auth/hooks/useAxiosPrivate', () => ({
  default: () => axiosPrivateMock,
}));

vi.mock('../../../services/cell', () => ({
  useSetCellArchive: vi.fn(() => ({
    mutateAsync: mutateAsyncMock,
  })),
}));

vi.mock('@dnd-kit/core', async () => {
  const actual = await vi.importActual('@dnd-kit/core');
  return {
    ...actual,
    DndContext: ({ children, onDragStart, onDragOver, onDragEnd, onDragCancel }) => {
      capturedDndHandlers = { onDragStart, onDragOver, onDragEnd, onDragCancel };
      return <div data-testid='dnd-context'>{children}</div>;
    },
    DragOverlay: ({ children }) => <div data-testid='drag-overlay'>{children}</div>,
  };
});

vi.mock('./DropList/DropList', () => ({
  DropList: ({ id, dragItems }) => (
    <div data-testid={`column-${id}`}>
      {dragItems.map((item) => (
        <div key={item.id} data-testid={`item-${id}-${item.id}`}>
          {item.title}
        </div>
      ))}
    </div>
  ),
}));

vi.mock('./DragItem/DragItem', () => ({
  DragItem: ({ title }) => <div>{title}</div>,
}));

const sampleCells = {
  data: [
    { id: 1, name: 'Cell A', archive: false },
    { id: 2, name: 'Cell B', archive: false },
    { id: 3, name: 'Cell C', archive: true },
  ],
};

const openModal = () => {
  render(<ArchiveModal cells={sampleCells} />);
  fireEvent.click(screen.getByRole('button'));
};

describe('ArchiveModal', () => {
  beforeEach(() => {
    capturedDndHandlers = {};
    mutateAsyncMock.mockReset();
  });

  it('archives a cell when dropped onto the archive column', async () => {
    mutateAsyncMock.mockResolvedValueOnce({ message: 'Successfully updated cell' });
    openModal();

    act(() => {
      capturedDndHandlers.onDragStart({
        active: { id: 1, data: { current: { columnID: 'unarchive' } } },
      });
    });
    act(() => {
      capturedDndHandlers.onDragOver({
        active: { id: 1 },
        over: { id: 'archive' },
      });
    });
    await act(async () => {
      capturedDndHandlers.onDragEnd({
        over: { id: 'archive' },
      });
    });

    expect(mutateAsyncMock).toHaveBeenCalledWith({ cellId: 1, archive: true });
    expect(screen.getByTestId('item-archive-1')).toBeInTheDocument();
  });

  it('rolls back only the failed cell when overlapping requests settle', async () => {
    let rejectA;
    let resolveB;
    mutateAsyncMock
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectA = reject;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveB = resolve;
          }),
      );

    openModal();

    // Drag and drop Cell A to archive (pending)
    act(() => {
      capturedDndHandlers.onDragStart({
        active: { id: 1, data: { current: { columnID: 'unarchive' } } },
      });
    });
    act(() => {
      capturedDndHandlers.onDragOver({
        active: { id: 1 },
        over: { id: 'archive' },
      });
    });
    act(() => {
      capturedDndHandlers.onDragEnd({
        over: { id: 'archive' },
      });
    });

    // Drag and drop Cell B onto archived Cell C before Cell A settles
    act(() => {
      capturedDndHandlers.onDragStart({
        active: { id: 2, data: { current: { columnID: 'unarchive' } } },
      });
    });
    act(() => {
      capturedDndHandlers.onDragOver({
        active: { id: 2 },
        over: { id: 3 },
      });
    });
    act(() => {
      capturedDndHandlers.onDragEnd({
        over: { id: 3, data: { current: { columnID: 'archive' } } },
      });
    });

    // Resolve B, fail A -> only A rolls back, B stays archived
    await act(async () => {
      resolveB({ message: 'ok' });
      rejectA(new Error('403 Forbidden'));
    });

    expect(mutateAsyncMock).toHaveBeenNthCalledWith(1, { cellId: 1, archive: true });
    expect(mutateAsyncMock).toHaveBeenNthCalledWith(2, { cellId: 2, archive: true });
    expect(screen.getByTestId('item-unarchive-1')).toBeInTheDocument();
    expect(screen.getByTestId('item-archive-2')).toBeInTheDocument();
  });

  it('restores the dragged cell on drag cancel without sending a request', () => {
    openModal();

    act(() => {
      capturedDndHandlers.onDragStart({
        active: { id: 1, data: { current: { columnID: 'unarchive' } } },
      });
    });
    act(() => {
      capturedDndHandlers.onDragOver({
        active: { id: 1 },
        over: { id: 'archive' },
      });
    });
    expect(screen.getByTestId('item-archive-1')).toBeInTheDocument();

    act(() => {
      capturedDndHandlers.onDragCancel();
    });

    expect(mutateAsyncMock).not.toHaveBeenCalled();
    expect(screen.getByTestId('item-unarchive-1')).toBeInTheDocument();
  });

  it('restores the dragged cell when dropped outside any target', () => {
    openModal();

    act(() => {
      capturedDndHandlers.onDragStart({
        active: { id: 1, data: { current: { columnID: 'unarchive' } } },
      });
    });
    act(() => {
      capturedDndHandlers.onDragOver({
        active: { id: 1 },
        over: { id: 'archive' },
      });
    });
    act(() => {
      capturedDndHandlers.onDragEnd({ over: null });
    });

    expect(mutateAsyncMock).not.toHaveBeenCalled();
    expect(screen.getByTestId('item-unarchive-1')).toBeInTheDocument();
  });
});
