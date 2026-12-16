/* eslint-disable react/prop-types */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useOutletContext } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchSensorCatalog } from '../../../services/catalog';
import { useCells } from '../../../services/cell';
import { alertMeasurements } from './alertMeasurements';
import AlertsList from './AlertsList';

vi.mock('react-router-dom', () => ({ useOutletContext: vi.fn() }));
vi.mock('../../../services/cell', () => ({ useCells: vi.fn() }));
vi.mock('../../../services/catalog', () => ({ fetchSensorCatalog: vi.fn() }));

// DataGrid only renders columns that fit, and jsdom has no layout
vi.mock('@mui/x-data-grid', () => ({
  DataGrid: ({ rows, columns, localeText }) => (
    <div>
      {rows.length === 0 && localeText.noRowsLabel}
      {rows.map((row) => (
        <div key={row.id} data-testid='row'>
          {columns.map((column) => {
            const value = column.valueGetter ? column.valueGetter(undefined, row) : row[column.field];
            if (column.renderCell) return <span key={column.field}>{column.renderCell({ row })}</span>;
            return <span key={column.field}>{column.valueFormatter ? column.valueFormatter(value) : value}</span>;
          })}
        </div>
      ))}
    </div>
  ),
}));

const alert = {
  id: 7,
  cell_id: 1,
  cell_name: 'Farm',
  sensor: 'teros12',
  measurement: 'vwc',
  condition: 'below',
  threshold: 20,
  url: 'https://example.com/hook',
  enabled: true,
  triggered: false,
  last_triggered_ts: null,
};

describe('AlertsList', () => {
  let api;

  const renderList = () => {
    useOutletContext.mockReturnValue([null, null, null, null, { email: 'a@b.com' }, null, null, null, null, null, api]);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <AlertsList />
      </QueryClientProvider>,
    );
  };

  const fillForm = async (user) => {
    await user.click(await screen.findByRole('button', { name: 'Add alert' }));
    await user.click(screen.getByLabelText('Cell'));
    await user.click(await screen.findByRole('option', { name: 'Farm' }));
    await user.click(screen.getByLabelText('Measurement'));
    await user.click(await screen.findByRole('option', { name: 'voltage' }));
    await user.type(screen.getByLabelText('Threshold (mV)'), '-1.5');
    await user.type(screen.getByLabelText('Webhook URL'), 'https://example.com/hook');
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    useCells.mockReturnValue({ data: [{ id: 1, name: 'Farm' }] });
    fetchSensorCatalog.mockResolvedValue([{ kind: 'builtin', panel_id: 'power-vi' }]);
    api = Object.assign(vi.fn(), {
      get: vi.fn().mockResolvedValue({ data: [alert] }),
      post: vi.fn().mockResolvedValue({ data: alert }),
      put: vi.fn().mockResolvedValue({ data: { ...alert, enabled: false } }),
      delete: vi.fn().mockResolvedValue({ data: {} }),
    });
  });

  it('lists alerts', async () => {
    renderList();
    const row = await screen.findByTestId('row');
    expect(row).toHaveTextContent('Farm');
    expect(row).toHaveTextContent('teros12 vwc below 20');
    expect(row).toHaveTextContent('Never');
  });

  it('shows when an alert was last sent', async () => {
    const timestamp = 1705176162;
    api.get.mockResolvedValueOnce({ data: [{ ...alert, last_triggered_ts: timestamp }] });
    renderList();
    expect(await screen.findByTestId('row')).toHaveTextContent(new Date(timestamp * 1000).toLocaleString());
  });

  it('shows empty and error states', async () => {
    api.get.mockResolvedValueOnce({ data: [] });
    const { unmount } = renderList();
    expect(await screen.findByText('No alerts yet')).toBeInTheDocument();
    unmount();

    api.get.mockRejectedValueOnce(new Error('offline'));
    renderList();
    expect(await screen.findByText('Error loading alerts.')).toBeInTheDocument();
  });

  it('adds an alert and refreshes the list', async () => {
    const user = userEvent.setup();
    renderList();
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.post).toHaveBeenCalledWith('/alerts/', {
      cell_id: 1,
      sensor: 'power',
      measurement: 'voltage',
      condition: 'above',
      threshold: -1.5,
      url: 'https://example.com/hook',
    });
    expect(api.get).toHaveBeenCalledTimes(2);
  }, 15000);

  it('keeps the form open and shows why an alert was rejected', async () => {
    const message = 'Must be an http(s) URL with a public address.';
    api.post.mockRejectedValueOnce({ response: { data: { message: 'Invalid alert', errors: { url: [message] } } } });
    const user = userEvent.setup();
    renderList();
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText('Webhook URL')).toHaveValue('https://example.com/hook');
  }, 15000);

  it('cannot save an incomplete form and says when a cell has no data', async () => {
    fetchSensorCatalog.mockResolvedValue([]);
    const user = userEvent.setup();
    renderList();
    await user.click(await screen.findByRole('button', { name: 'Add alert' }));
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.click(screen.getByLabelText('Cell'));
    await user.click(await screen.findByRole('option', { name: 'Farm' }));
    expect(await screen.findByText('This cell has no data yet.')).toBeInTheDocument();
  });

  it('shows when measurements could not be loaded and retries', async () => {
    fetchSensorCatalog.mockRejectedValueOnce(new Error('offline'));
    const user = userEvent.setup();
    renderList();
    await user.click(await screen.findByRole('button', { name: 'Add alert' }));
    await user.click(screen.getByLabelText('Cell'));
    await user.click(await screen.findByRole('option', { name: 'Farm' }));
    expect(await screen.findByText('Could not load the measurements of this cell.')).toBeInTheDocument();
    expect(screen.queryByText('This cell has no data yet.')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await user.click(screen.getByLabelText('Measurement'));
    expect(await screen.findByRole('option', { name: 'voltage' })).toBeInTheDocument();
  });

  it('stays open while saving, so the request cannot close a newer form', async () => {
    let finish;
    api.post.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    renderList();
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled());
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    finish({ data: alert });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  }, 15000);

  it('disables an alert', async () => {
    const user = userEvent.setup();
    renderList();
    await user.click(await screen.findByLabelText('Enable alert on Farm'));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/alerts/7', { enabled: false }));
  });

  it('deletes an alert only after confirming, and shows a failure', async () => {
    api.delete.mockRejectedValueOnce({ response: { data: { message: 'Alert not found' } } });
    const user = userEvent.setup();
    renderList();
    await user.click(await screen.findByRole('button', { name: 'Delete alert on Farm' }));
    expect(api.delete).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Alert not found')).toBeInTheDocument();
    expect(api.delete).toHaveBeenCalledWith('/alerts/7');
  });
});

describe('alertMeasurements', () => {
  it('maps catalog panels to stored measurements', () => {
    const entries = [
      { kind: 'builtin', panel_id: 'power-vi' },
      { kind: 'builtin', panel_id: 'power-p' },
      { kind: 'sensor', panel_id: 's:3', sensor_name: 'bme280', measurement: 'humidity', unit: '%' },
    ];
    expect(alertMeasurements(entries)).toEqual([
      { sensor: 'power', measurement: 'voltage', unit: 'mV' },
      { sensor: 'power', measurement: 'current', unit: 'µA' },
      { sensor: 'bme280', measurement: 'humidity', unit: '%' },
    ]);
  });
});
