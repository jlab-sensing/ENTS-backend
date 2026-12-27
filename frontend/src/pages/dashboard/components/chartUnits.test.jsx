import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Chart as ChartJS } from 'chart.js';
import { DateTime } from 'luxon';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import UnitToggle from '../../../components/UnitToggle';
import { getSensorData } from '../../../services/sensor';
import { getTerosData } from '../../../services/teros';
import UnitSystemProvider from '../../../units/UnitSystemProvider';
import TerosCharts from './TerosCharts';
import UnifiedChart from './UnifiedChart';

vi.mock('../../../services/sensor', () => ({ getSensorData: vi.fn() }));
vi.mock('../../../services/teros', () => ({ getTerosData: vi.fn() }));

const timestamp = ['Thu, 01 Jan 2026 00:00:00 GMT', 'Thu, 01 Jan 2026 01:00:00 GMT'];
const range = {
  startDate: DateTime.fromISO('2026-01-01T00:00:00Z'),
  endDate: DateTime.fromISO('2026-01-02T00:00:00Z'),
};
const cells = [{ id: 1, name: 'Cell A' }];

const renderWithToggle = (chart) =>
  render(
    <UnitSystemProvider>
      <UnitToggle />
      {chart}
    </UnitSystemProvider>,
  );
const switchTo = (name) => fireEvent.click(screen.getByRole('button', { name }));

/** Asserts the label, axis title, values and tooltip text of the first dataset */
async function expectChart({ label, axis = 'y', title, values }) {
  await screen.findByTestId('chart-container');
  await waitFor(() => {
    const chart = ChartJS.getChart(screen.getByTestId('chart-container'));
    const [dataset] = chart.data.datasets;
    expect(dataset.label).toBe(label);
    expect(chart.options.scales[axis].title.text).toBe(title);
    expect(dataset.data.map(({ y }) => (y === null ? null : Number(y.toFixed(2))))).toEqual(values);

    const shown = Math.max(...values);
    const { min, max } = chart.scales[axis];
    expect(min).toBeLessThanOrEqual(shown);
    expect(max).toBeGreaterThanOrEqual(shown);

    const item = { dataset, formattedValue: 'value' };
    expect(chart.options.plugins.tooltip.callbacks.label.call(chart.tooltip, item)).toBe(`${label}: value`);
  });
}

describe('chart units', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('switches BME280 pressure between hPa and inHg without refetching or changing the cache', async () => {
    const cache = {
      '1:bme280:pressure': { timestamp, data: [1013, null], unit: 'hPa' },
      '1:bme280:humidity': { timestamp, data: [40, 41], unit: '%' },
    };
    const snapshot = structuredClone(cache);
    renderWithToggle(
      <UnifiedChart type='presHum' cells={cells} {...range} centralHistoricalActive historicalSensorByKey={cache} />,
    );
    const metric = {
      label: 'Cell A pressure (hPa)',
      axis: 'pressureAxis',
      title: 'Pressure (hPa)',
      values: [1013, null],
    };
    const imperial = {
      label: 'Cell A pressure (inHg)',
      axis: 'pressureAxis',
      title: 'Pressure (inHg)',
      values: [29.91, null],
    };

    await expectChart(metric);
    switchTo('Imperial');
    await expectChart(imperial);
    const chart = ChartJS.getChart(screen.getByTestId('chart-container'));
    expect(chart.data.datasets[1].label).toBe('Cell A humidity (%)');
    expect(chart.data.datasets[1].data.map(({ y }) => y)).toEqual([40, 41]);

    switchTo('Metric');
    await expectChart(metric);
    switchTo('Imperial');
    await expectChart(imperial);
    expect(cache).toEqual(snapshot);
    expect(getSensorData).not.toHaveBeenCalled();
  });

  it('uses the unit in the API response over the configured one', async () => {
    getSensorData.mockResolvedValue({ timestamp, data: [101.3, 101.4], unit: 'kPa' });
    renderWithToggle(<UnifiedChart type='bme280Pressure' cells={cells} {...range} />);

    await expectChart({ label: 'Cell A pressure (kPa)', title: 'Pressure (kPa)', values: [101.3, 101.4] });
    switchTo('Imperial');
    await expectChart({ label: 'Cell A pressure (inHg)', title: 'Pressure (inHg)', values: [29.91, 29.94] });
    expect(getSensorData).toHaveBeenCalledTimes(1);
  });

  it('leaves soil water potential in kPa', async () => {
    getSensorData.mockResolvedValue({ timestamp, data: [20, 30], unit: 'kPa' });
    renderWithToggle(<UnifiedChart type='soilPot' cells={cells} {...range} />);
    switchTo('Imperial');
    await expectChart({
      label: 'Cell A soil_water_potential (kPa)',
      title: 'Soil_water_potential (kPa)',
      values: [20, 30],
    });
  });

  it('converts live sensor data', async () => {
    const liveData = [{ type: 'bme280', cellId: 1, timestamp: 1767225600, data: { pressure: 1013, temperature: 20 } }];
    const props = { cells, stream: true, liveData };
    // The chart only leaves its loading state after a historical load
    getSensorData.mockResolvedValue({ timestamp, data: [1000, 1001], unit: 'hPa' });
    const chart = (extra) => (
      <UnitSystemProvider>
        <UnitToggle />
        <UnifiedChart type='bme280Pressure' cells={cells} {...range} {...extra} />
      </UnitSystemProvider>
    );
    const { rerender } = render(chart());
    await screen.findByTestId('chart-container');
    rerender(chart(props));

    await expectChart({ label: 'Cell A pressure (hPa)', title: 'Pressure (hPa)', values: [1013] });
    switchTo('Imperial');
    await expectChart({ label: 'Cell A pressure (inHg)', title: 'Pressure (inHg)', values: [29.91] });
  });

  it('switches TEROS temperature between °C and °F without refetching', async () => {
    getTerosData.mockResolvedValue({ timestamp, temp: [20, null], vwc: [40, 41], ec: [100, 110] });
    renderWithToggle(<TerosCharts variant='temp' cells={cells} {...range} />);

    await expectChart({ label: 'Cell A Temperature (°C)', title: 'Temperature (°C)', values: [20, null] });
    switchTo('Imperial');
    await expectChart({ label: 'Cell A Temperature (°F)', title: 'Temperature (°F)', values: [68, null] });
    expect(getTerosData).toHaveBeenCalledTimes(1);
  });

  it('converts live TEROS temperature', async () => {
    const liveData = [{ type: 'teros12', cellId: 1, timestamp: 1767225600, data: { temp: 20, vwcAdj: 0.4, ec: 100 } }];
    renderWithToggle(<TerosCharts variant='temp' cells={cells} stream liveData={liveData} />);
    switchTo('Imperial');
    await expectChart({ label: 'Cell A Temperature (°F)', title: 'Temperature (°F)', values: [68] });
  });

  it.each([
    {
      name: 'TEROS temperature',
      chart: <TerosCharts variant='temp' cells={cells} {...range} />,
      pannedRange: { min: 19, max: 22 },
      metric: { label: 'Cell A Temperature (°C)', title: 'Temperature (°C)', values: [20, 21] },
      imperial: { label: 'Cell A Temperature (°F)', title: 'Temperature (°F)', values: [68, 69.8] },
    },
    {
      name: 'BME280 pressure',
      chart: <UnifiedChart type='bme280Pressure' cells={cells} {...range} />,
      pannedRange: { min: 1000, max: 1020 },
      metric: { label: 'Cell A pressure (hPa)', title: 'Pressure (hPa)', values: [1013, 1014] },
      imperial: { label: 'Cell A pressure (inHg)', title: 'Pressure (inHg)', values: [29.91, 29.94] },
    },
  ])(
    'drops a panned $name range in the old unit when switching',
    async ({ chart: panel, pannedRange, metric, imperial }) => {
      getTerosData.mockResolvedValue({ timestamp, temp: [20, 21], vwc: [40, 41], ec: [100, 110] });
      getSensorData.mockResolvedValue({ timestamp, data: [1013, 1014], unit: 'hPa' });
      renderWithToggle(panel);
      await expectChart(metric);

      const chart = ChartJS.getChart(screen.getByTestId('chart-container'));
      act(() => {
        chart.zoomScale('y', pannedRange, 'none');
        chart.options.plugins.zoom.pan.onPanComplete({ chart });
      });
      expect(chart.scales.y.max).toBe(pannedRange.max);
      switchTo('Imperial');
      // Using a chart tool applies the remembered range again
      fireEvent.click(screen.getByRole('button', { name: 'Zoom' }));
      await expectChart(imperial);
    },
  );
});
