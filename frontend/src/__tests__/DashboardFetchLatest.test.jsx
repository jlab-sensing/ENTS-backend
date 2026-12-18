import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import Dashboard from '../pages/dashboard/Dashboard';
import * as DataAvailabilityService from '../services/dataAvailability';

const mocks = vi.hoisted(() => ({ searchParams: new URLSearchParams(), setSearchParams: vi.fn() }));

vi.mock('react-router-dom', () => ({
  useSearchParams: () => [mocks.searchParams, mocks.setSearchParams],
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: '/dashboard' }),
}));
vi.mock('../components/TopNav', () => ({ default: () => <div>TopNav</div> }));
vi.mock('../auth/hooks/useAxiosPrivate', () => ({ default: () => ({ get: vi.fn(), post: vi.fn() }) }));
vi.mock('../auth/hooks/useAuth', () => ({ default: () => ({ loggedIn: true }) }));
vi.mock('../pages/dashboard/components/UnifiedChart', () => ({ default: () => <div>UnifiedChart</div> }));
vi.mock('../services/cell', () => ({
  useCells: () => ({ data: [{ id: 1, name: 'Cell 1' }], isLoading: false, isError: false }),
  useSetCellArchive: () => ({ mutate: vi.fn() }),
  getCellSensors: vi.fn().mockResolvedValue([]),
}));
vi.mock('../services/dataAvailability', () => ({ getDataAvailability: vi.fn() }));

const renderDashboard = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Dashboard />
    </QueryClientProvider>,
  );

const lastParams = () => mocks.setSearchParams.mock.calls.at(-1)?.[0];

describe('Dashboard fetch latest button', () => {
  afterEach(() => {
    vi.clearAllMocks();
    mocks.searchParams = new URLSearchParams();
  });

  it('is disabled until a cell is selected', () => {
    renderDashboard();

    expect(screen.getByRole('button', { name: 'Fetch latest data' })).toBeDisabled();
  });

  it('moves the end date to now and keeps the start date', async () => {
    const start = DateTime.now().minus({ days: 30 }).startOf('minute');
    const end = DateTime.now().minus({ days: 16 }).startOf('minute');
    mocks.searchParams = new URLSearchParams({ cell_id: '1', startDate: start.toISO(), endDate: end.toISO() });
    DataAvailabilityService.getDataAvailability.mockResolvedValue({
      latest_timestamp: end.toISO(),
      earliest_timestamp: start.toISO(),
      has_recent_data: false,
    });
    renderDashboard();
    const button = screen.getByRole('button', { name: 'Fetch latest data' });
    await waitFor(() => expect(button).toBeEnabled());

    const clickedAt = DateTime.now();
    fireEvent.click(button);

    await waitFor(() => expect(DateTime.fromISO(lastParams().get('endDate')) >= clickedAt).toBe(true));
    expect(DateTime.fromISO(lastParams().get('startDate')).toMillis()).toBe(start.toMillis());
  });

  it('resets start date when start date is in the future so end date is never earlier than start date', async () => {
    const futureStart = DateTime.now().plus({ days: 2 }).startOf('minute');
    const futureEnd = DateTime.now().plus({ days: 3 }).startOf('minute');
    mocks.searchParams = new URLSearchParams({
      cell_id: '1',
      startDate: futureStart.toISO(),
      endDate: futureEnd.toISO(),
    });
    DataAvailabilityService.getDataAvailability.mockResolvedValue({
      latest_timestamp: futureEnd.toISO(),
      earliest_timestamp: futureStart.toISO(),
      has_recent_data: true,
    });
    renderDashboard();
    const button = screen.getByRole('button', { name: 'Fetch latest data' });
    await waitFor(() => expect(button).toBeEnabled());

    const clickedAt = DateTime.now();
    fireEvent.click(button);

    await waitFor(() => expect(DateTime.fromISO(lastParams().get('endDate')) >= clickedAt).toBe(true));
    const updatedStart = DateTime.fromISO(lastParams().get('startDate'));
    const updatedEnd = DateTime.fromISO(lastParams().get('endDate'));
    expect(updatedStart <= updatedEnd).toBe(true);
  });
});
