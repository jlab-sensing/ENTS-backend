import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import UnifiedChart from './UnifiedChart';

vi.mock('../../../charts/UniversalChart', () => ({
  default: ({ data }) => (
    <div data-testid='universal-chart'>{data.datasets.map((ds) => ds.label).join(', ')}</div>
  ),
}));

vi.mock('../../../services/sensor', () => ({
  getSensorData: vi.fn(),
}));

const bme280Spec = {
  sensor_name: 'BME280',
  measurements: ['Temperature'],
  units: ['°C'],
  axisIds: ['y'],
  chartId: 'db-sensor-BME280',
};

describe('UnifiedChart live mode', () => {
  it('does not stay stuck loading when mounted in live mode without live data', () => {
    render(
      <UnifiedChart
        sensorSpec={bme280Spec}
        cells={[{ id: 1, name: 'ALIA_BME_280' }]}
        stream={true}
        liveData={[]}
      />,
    );

    expect(screen.queryByText('Loading chart...')).not.toBeInTheDocument();
    expect(screen.getByText('No data for the selected cells or date range.')).toBeInTheDocument();
  });

  it('renders live data immediately and clears stale data when switching to a cell without live data', () => {
    const liveData = [
      {
        type: 'bme280',
        cellId: 1,
        timestamp: 1700000000,
        data: { temp: 22.5 },
      },
    ];

    const { rerender } = render(
      <UnifiedChart
        sensorSpec={bme280Spec}
        cells={[{ id: 1, name: 'CELL_A' }]}
        stream={true}
        liveData={liveData}
      />,
    );

    expect(screen.queryByText('Loading chart...')).not.toBeInTheDocument();
    expect(screen.getByTestId('universal-chart')).toHaveTextContent('CELL_A Temperature (°C)');

    rerender(
      <UnifiedChart
        sensorSpec={bme280Spec}
        cells={[{ id: 2, name: 'ALIA_BME_280' }]}
        stream={true}
        liveData={liveData}
      />,
    );

    expect(screen.queryByText('Loading chart...')).not.toBeInTheDocument();
    expect(screen.queryByTestId('universal-chart')).not.toBeInTheDocument();
    expect(screen.getByText('No data for the selected cells or date range.')).toBeInTheDocument();
  });

  it('handles sensorSpec without axisIds and units without re-render loops and resets on cell switch', () => {
    const specWithoutAxisIds = {
      sensor_name: 'BME280',
      measurements: ['Temperature'],
      chartId: 'db-sensor-BME280',
    };
    const liveData = [
      {
        type: 'bme280',
        cellId: 1,
        timestamp: 1700000000,
        data: { temp: 22.5 },
      },
    ];

    const { rerender } = render(
      <UnifiedChart
        sensorSpec={specWithoutAxisIds}
        cells={[{ id: 2, name: 'ALIA_BME_280' }]}
        stream={true}
        liveData={[]}
      />,
    );

    expect(screen.queryByText('Loading chart...')).not.toBeInTheDocument();
    expect(screen.getByText('No data for the selected cells or date range.')).toBeInTheDocument();

    rerender(
      <UnifiedChart
        sensorSpec={specWithoutAxisIds}
        cells={[{ id: 1, name: 'CELL_A' }]}
        stream={true}
        liveData={liveData}
      />,
    );

    expect(screen.getByTestId('universal-chart')).toHaveTextContent('CELL_A Temperature ()');

    rerender(
      <UnifiedChart
        sensorSpec={specWithoutAxisIds}
        cells={[{ id: 2, name: 'ALIA_BME_280' }]}
        stream={true}
        liveData={liveData}
      />,
    );

    expect(screen.queryByText('Loading chart...')).not.toBeInTheDocument();
    expect(screen.queryByTestId('universal-chart')).not.toBeInTheDocument();
    expect(screen.getByText('No data for the selected cells or date range.')).toBeInTheDocument();
  });
});
