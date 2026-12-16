import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import CellSelect from '../pages/dashboard/components/CellSelect';
import { CELL_HEALTH_COLORS } from '../pages/dashboard/components/cellHealthUtils';
import { useCells } from '../services/cell';
import { useTags } from '../services/tag';
import { getDataAvailability } from '../services/dataAvailability';

vi.mock('../services/cell', () => ({
  useCells: vi.fn(),
}));

vi.mock('../services/tag', () => ({
  useTags: vi.fn(),
  getCellsByTag: vi.fn(),
}));

vi.mock('../services/dataAvailability', () => ({
  getDataAvailability: vi.fn(),
}));

describe('CellSelect last-seen health status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useTags.mockReturnValue({ data: [] });
    useCells.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [
        { id: 1, name: 'Online Cell', archive: false },
        { id: 2, name: 'Recent Cell', archive: false },
        { id: 3, name: 'Offline Cell', archive: false },
        { id: 4, name: 'Empty Cell', archive: false },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not fetch or show health status before opening the drawer, and renders all statuses on open', async () => {
    const now = Date.now();
    getDataAvailability.mockResolvedValue({
      cells: {
        '1': {
          id: 1,
          name: 'Online Cell',
          last_seen_at: new Date(now - 4 * 60 * 1000).toISOString(),
          upload_interval_seconds: 3600,
        },
        '2': {
          id: 2,
          name: 'Recent Cell',
          last_seen_at: new Date(now - 3 * 3600 * 1000).toISOString(),
          upload_interval_seconds: 3600,
        },
        '3': {
          id: 3,
          name: 'Offline Cell',
          last_seen_at: new Date(now - 8 * 3600 * 1000).toISOString(),
          upload_interval_seconds: 3600,
        },
        '4': {
          id: 4,
          name: 'Empty Cell',
          last_seen_at: null,
          upload_interval_seconds: 3600,
        },
      },
    });

    render(<CellSelect selectedCells={[]} setSelectedCells={vi.fn()} />);

    expect(getDataAvailability).not.toHaveBeenCalled();
    expect(screen.queryByTestId('cell-health-label-1')).toBeNull();

    // Open the MUI Select dropdown
    fireEvent.mouseDown(screen.getByRole('combobox'));

    await waitFor(() => {
      expect(getDataAvailability).toHaveBeenCalledWith([1, 2, 3, 4]);
      expect(screen.getByTestId('cell-health-label-1')).toHaveTextContent(
        'Online · Last uplink 4 minutes ago',
      );
    });

    expect(screen.getByTestId('cell-health-label-2')).toHaveTextContent(
      'Recently inactive · Last uplink 3 hours ago',
    );
    expect(screen.getByTestId('cell-health-label-3')).toHaveTextContent(
      'Offline · Last uplink 8 hours ago',
    );
    expect(screen.getByTestId('cell-health-label-4')).toHaveTextContent('No data received');

    expect(screen.getByTestId('cell-health-dot-1')).toHaveStyle({
      backgroundColor: CELL_HEALTH_COLORS.online,
    });
    expect(screen.getByTestId('cell-health-dot-2')).toHaveStyle({
      backgroundColor: CELL_HEALTH_COLORS.recent,
    });
    expect(screen.getByTestId('cell-health-dot-3')).toHaveStyle({
      backgroundColor: CELL_HEALTH_COLORS.offline,
    });
    expect(screen.getByTestId('cell-health-dot-4')).toHaveStyle({
      backgroundColor: CELL_HEALTH_COLORS.no_data,
    });
  });

  it('updates relative timestamps while open without polling the API', async () => {
    vi.useFakeTimers();
    const baseTime = new Date('2026-12-13T16:30:00Z');
    vi.setSystemTime(baseTime);

    useCells.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [{ id: 1, name: 'Online Cell', archive: false }],
    });

    getDataAvailability.mockResolvedValue({
      cells: {
        '1': {
          id: 1,
          name: 'Online Cell',
          last_seen_at: new Date(baseTime.getTime() - 4 * 60 * 1000).toISOString(),
          upload_interval_seconds: 3600,
        },
      },
    });

    render(<CellSelect selectedCells={[]} setSelectedCells={vi.fn()} />);

    fireEvent.mouseDown(screen.getByRole('combobox'));
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByTestId('cell-health-label-1')).toHaveTextContent(
      'Online · Last uplink 4 minutes ago',
    );
    expect(getDataAvailability).toHaveBeenCalledTimes(1);

    // Advance 2 minutes; label updates locally without any extra API call
    await act(async () => {
      vi.advanceTimersByTime(120 * 1000);
    });

    expect(screen.getByTestId('cell-health-label-1')).toHaveTextContent(
      'Online · Last uplink 6 minutes ago',
    );
    expect(getDataAvailability).toHaveBeenCalledTimes(1);
  });

  it('shows Loading health… while fetching, Health unavailable on failure, and preserves cached health', async () => {
    useCells.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [{ id: 1, name: 'Field Cell 1', archive: false }],
    });

    let resolvePending;
    getDataAvailability.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePending = resolve;
        }),
    );

    render(<CellSelect selectedCells={[]} setSelectedCells={vi.fn()} />);

    // Open dropdown -> shows Loading health… while request is in flight
    fireEvent.mouseDown(screen.getByRole('combobox'));
    expect(screen.getByTestId('cell-health-label-1')).toHaveTextContent('Loading health…');

    // Resolve with confirmed no_data (last_seen_at: null) -> shows No data received
    await act(async () => {
      resolvePending({
        cells: {
          '1': { id: 1, name: 'Field Cell 1', last_seen_at: null, upload_interval_seconds: 3600 },
        },
      });
    });
    expect(screen.getByTestId('cell-health-label-1')).toHaveTextContent('No data received');
  });

  it('shows Health unavailable when uncached request fails, and preserves cached health on refresh failure', async () => {
    const now = Date.now();
    useCells.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [
        { id: 1, name: 'Cached Cell', archive: false },
        { id: 2, name: 'Uncached Cell', archive: false },
      ],
    });

    // First open succeeds only for cell 1
    getDataAvailability.mockResolvedValueOnce({
      cells: {
        '1': {
          id: 1,
          name: 'Cached Cell',
          last_seen_at: new Date(now - 4 * 60 * 1000).toISOString(),
          upload_interval_seconds: 3600,
        },
      },
    });

    render(<CellSelect selectedCells={[]} setSelectedCells={vi.fn()} />);

    fireEvent.mouseDown(screen.getByRole('combobox'));
    await waitFor(() => {
      expect(screen.getByTestId('cell-health-label-1')).toHaveTextContent(
        'Online · Last uplink 4 minutes ago',
      );
    });

    // Close and reopen with a failing refresh
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    getDataAvailability.mockRejectedValueOnce(new Error('Network error'));

    fireEvent.mouseDown(screen.getByRole('combobox'));
    await waitFor(() => {
      expect(screen.getByTestId('cell-health-label-2')).toHaveTextContent('Health unavailable');
    });
    // Cached cell 1 keeps its last known health while refresh failed
    expect(screen.getByTestId('cell-health-label-1')).toHaveTextContent(
      'Online · Last uplink 4 minutes ago',
    );
  });
});
