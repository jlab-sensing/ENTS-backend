import { fetchDashboardSensorData } from '../catalog/historicalDataLoader';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { DateTime } from 'luxon';
import {
  buildDerivedSeries,
  buildDerivedSeriesFromLiveData,
  derivedSeriesToChartData,
  liveValueForEquationRef,
  streamSeriesFromHistoricalCache,
} from './equationData';

vi.mock('../../../services/power', () => ({
  getPowerData: vi.fn(),
}));

vi.mock('../../../services/teros', () => ({
  getTerosData: vi.fn(),
}));

vi.mock('../../../services/sensor', () => ({
  getSensorData: vi.fn(),
}));

import { getPowerData } from '../../../services/power';
import { getSensorData } from '../../../services/sensor';
import { getTerosData } from '../../../services/teros';

describe('equationData', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['temp', 'TEROS12_TEMP', 'Temperature', 12, 12],
    ['ec', 'TEROS12_EC', 'Electrical Conductivity', 100, 100],
    ['vwc', 'TEROS12_VWC_ADJ', 'Volumetric Water Content', 0.24, 24],
    ['vwc', 'TEROS12_VWC_ADJ', 'Volumetric Water Content', 24, 24],
  ])('uses generic %s history (%s, %s = %s)', async (key, name, measurement, raw, expected) => {
    const start = DateTime.utc(2026, 3, 1, 9);
    const end = start.plus({ hours: 1 });
    const expression = `7:${key} * 2`;
    const payload = { timestamp: [start.toHTTP()], data: [raw] };
    getSensorData.mockResolvedValueOnce(payload).mockResolvedValueOnce(payload);
    getTerosData.mockResolvedValueOnce({ timestamp: [] });

    const cache = await fetchDashboardSensorData({
      cells: [{ id: 7, name: 'Soil' }],
      panelOrder: [expression, `7:${key} + 1`],
      startDate: start,
      endDate: end,
      cellSensorsById: {},
      resample: 'day',
    });
    expect(getSensorData).toHaveBeenCalledTimes(1);
    expect(getSensorData).toHaveBeenCalledWith(name, 7, measurement, start.toHTTP(), end.toHTTP(), 'day');
    const cached = await buildDerivedSeries(expression, start, end, 'day', {
      useCentralCache: true,
      historicalCache: cache,
    });
    expect(cached).toEqual({ timestamps: [start.toMillis()], values: [expected * 2] });
    expect(getSensorData).toHaveBeenCalledTimes(1);
    expect(await buildDerivedSeries(expression, start, end, 'day')).toEqual(cached);
    expect(getSensorData).toHaveBeenCalledTimes(2);
    expect(getSensorData).toHaveBeenLastCalledWith(name, 7, measurement, start.toHTTP(), end.toHTTP(), 'day');
    expect(payload.data).toEqual([raw]);
  });

  it('prefers legacy TEROS percentages and leaves missing generic readings out', async () => {
    const start = DateTime.utc(2026, 3, 1);
    const end = start.plus({ days: 1 });
    const timestamp = [start.toHTTP(), start.plus({ hours: 1 }).toHTTP()];
    const terosData = { timestamp, vwc: [0.8, 14] };
    const cache = {
      historicalSensorByKey: {
        '7:teros12_vwc_adj:volumetric water content': { timestamp, data: [null, 0] },
      },
    };
    expect(streamSeriesFromHistoricalCache(7, 'vwc', cache)?.values).toEqual([null, 0]);
    cache.historicalTerosByCell = { 7: { terosData } };
    expect(streamSeriesFromHistoricalCache(7, 'vwc', cache)?.values).toEqual([0.8, 14]);
    getTerosData.mockResolvedValueOnce(terosData);
    expect((await buildDerivedSeries('7:vwc * 2', start, end)).values).toEqual([1.6, 28]);
    expect(getSensorData).not.toHaveBeenCalled();
  });

  it('reads teros stream values from central historical cache', () => {
    const series = streamSeriesFromHistoricalCache(1, 'vwc', {
      historicalTerosByCell: {
        1: {
          terosData: {
            timestamp: ['Thu, 18 Jun 2026 00:00:00 GMT'],
            vwc: [42],
            temp: [20],
          },
        },
      },
    });

    expect(series).toEqual({
      timestamps: [new Date('Thu, 18 Jun 2026 00:00:00 GMT').getTime()],
      values: [42],
    });
  });

  it('reads power stream values from central historical cache', () => {
    const series = streamSeriesFromHistoricalCache(1, 'voltage', {
      historicalPowerByCell: {
        1: {
          powerData: {
            timestamp: ['Thu, 18 Jun 2026 00:00:00 GMT'],
            v: [12],
          },
        },
      },
    });

    expect(series?.values).toEqual([12]);
  });

  it('falls back to generic POWER_VOLTAGE sensor rows when power_data is empty (cache)', () => {
    const series = streamSeriesFromHistoricalCache(2538, 'voltage', {
      historicalPowerByCell: {
        2538: {
          powerData: { timestamp: [], v: [], i: [], p: [] },
        },
      },
      historicalSensorByKey: {
        '2538:power_voltage:voltage': {
          timestamp: ['Thu, 18 Jun 2026 00:00:00 GMT'],
          data: [12],
        },
      },
    });

    expect(series?.values).toEqual([12]);
  });

  it('computes power from generic sensor voltage times current when power_data is empty (cache)', () => {
    const series = streamSeriesFromHistoricalCache(2538, 'power', {
      historicalPowerByCell: {
        2538: {
          powerData: { timestamp: [], v: [], i: [], p: [] },
        },
      },
      historicalSensorByKey: {
        '2538:power_voltage:voltage': {
          timestamp: ['Thu, 18 Jun 2026 00:00:00 GMT'],
          data: [12],
        },
        '2538:power_current:current': {
          timestamp: ['Thu, 18 Jun 2026 00:00:00 GMT'],
          data: [2],
        },
      },
    });

    expect(series?.values).toEqual([24]);
  });

  it('skips missing voltage/current operands when computing power from generic sensor rows (cache)', () => {
    const t1 = 'Thu, 18 Jun 2026 00:00:00 GMT';
    const t2 = 'Thu, 18 Jun 2026 01:00:00 GMT';
    const t3 = 'Thu, 18 Jun 2026 02:00:00 GMT';
    const series = streamSeriesFromHistoricalCache(2538, 'power', {
      historicalPowerByCell: {
        2538: {
          powerData: { timestamp: [], v: [], i: [], p: [] },
        },
      },
      historicalSensorByKey: {
        '2538:power_voltage:voltage': {
          timestamp: [t1, t2, t3],
          data: [12, null, 0],
        },
        '2538:power_current:current': {
          timestamp: [t1, t2, t3],
          data: [2, 3, 5],
        },
      },
    });

    // t2 is skipped (voltage is null, not a 0 W reading); numeric zero at t3 stays valid.
    expect(series?.timestamps).toEqual([new Date(t1).getTime(), new Date(t3).getTime()]);
    expect(series?.values).toEqual([24, 0]);
  });

  it('returns null for power when the current operand is missing at every shared timestamp (cache)', () => {
    const series = streamSeriesFromHistoricalCache(2538, 'power', {
      historicalPowerByCell: {
        2538: {
          powerData: { timestamp: [], v: [], i: [], p: [] },
        },
      },
      historicalSensorByKey: {
        '2538:power_voltage:voltage': {
          timestamp: ['Thu, 18 Jun 2026 00:00:00 GMT'],
          data: [12],
        },
        '2538:power_current:current': {
          timestamp: ['Thu, 18 Jun 2026 00:00:00 GMT'],
          data: [''],
        },
      },
    });

    expect(series).toBeNull();
  });

  it('returns null for power streams when both power_data and generic sensor rows are empty (cache)', () => {
    const series = streamSeriesFromHistoricalCache(2538, 'voltage', {
      historicalPowerByCell: {
        2538: {
          powerData: { timestamp: [], v: [], i: [], p: [] },
        },
      },
      historicalSensorByKey: {},
    });

    expect(series).toBeNull();
  });

  it('buildDerivedSeries falls back to generic sensor rows for voltage times current', async () => {
    const start = DateTime.fromISO('2026-06-01T00:00:00');
    const end = DateTime.fromISO('2026-06-02T00:00:00');

    getPowerData.mockResolvedValue({ timestamp: [], v: [], i: [], p: [] });
    getSensorData.mockImplementation((name) =>
      Promise.resolve({
        timestamp: ['Thu, 18 Jun 2026 00:00:00 GMT'],
        data: name === 'POWER_VOLTAGE' ? [12] : [2],
      }),
    );

    const result = await buildDerivedSeries('2538:voltage * 2538:current', start, end, 'hour', {
      useCentralCache: false,
    });

    expect(getSensorData).toHaveBeenCalled();
    expect(result?.values).toEqual([24]);
  });

  it('buildDerivedSeries keeps using legacy power_data when present and does not fetch sensors', async () => {
    const start = DateTime.fromISO('2026-06-01T00:00:00');
    const end = DateTime.fromISO('2026-06-02T00:00:00');

    getPowerData.mockResolvedValue({
      timestamp: ['Thu, 18 Jun 2026 00:00:00 GMT'],
      v: [12],
      i: [2],
      p: [24],
    });

    const result = await buildDerivedSeries('2538:voltage * 2538:current', start, end, 'hour', {
      useCentralCache: false,
    });

    expect(getSensorData).not.toHaveBeenCalled();
    expect(result?.values).toEqual([24]);
  });

  it('reads sensor stream values from central historical cache', () => {
    const series = streamSeriesFromHistoricalCache(1, 'co2', {
      historicalSensorByKey: {
        '1:co2:co2': {
          timestamp: ['Thu, 18 Jun 2026 00:00:00 GMT'],
          data: [400],
        },
      },
    });

    expect(series?.values).toEqual([400]);
  });

  it('buildDerivedSeries uses cache instead of fetching when available', async () => {
    const start = DateTime.fromISO('2026-06-01T00:00:00');
    const end = DateTime.fromISO('2026-06-02T00:00:00');
    const ts = new Date('Thu, 18 Jun 2026 00:00:00 GMT').getTime();

    const result = await buildDerivedSeries('1:vwc / 1:temp', start, end, 'hour', {
      useCentralCache: true,
      historicalCache: {
        historicalTerosByCell: {
          1: {
            terosData: {
              timestamp: ['Thu, 18 Jun 2026 00:00:00 GMT'],
              vwc: [20],
              temp: [2],
            },
          },
        },
      },
    });

    expect(getTerosData).not.toHaveBeenCalled();
    expect(result?.values).toEqual([10]);
    expect(result?.timestamps).toEqual([ts]);
  });

  it('buildDerivedSeries uses cache for none resample when central cache is active', async () => {
    const start = DateTime.fromISO('2026-06-01T00:00:00');
    const end = DateTime.fromISO('2026-06-02T00:00:00');

    const result = await buildDerivedSeries('1:vwc / 1:temp', start, end, 'none', {
      useCentralCache: true,
      historicalCache: {
        historicalTerosByCell: {
          1: {
            terosData: {
              timestamp: ['Thu, 18 Jun 2026 00:00:00 GMT'],
              vwc: [20],
              temp: [2],
            },
          },
        },
      },
    });

    expect(getTerosData).not.toHaveBeenCalled();
    expect(result?.values).toEqual([10]);
  });

  it('buildDerivedSeries does not network-fetch when central cache is active but empty', async () => {
    const start = DateTime.fromISO('2026-06-01T00:00:00');
    const end = DateTime.fromISO('2026-06-02T00:00:00');

    const result = await buildDerivedSeries('1:vwc / 1:temp', start, end, 'none', {
      useCentralCache: true,
      historicalCache: {},
    });

    expect(getTerosData).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });

  it('buildDerivedSeries fetches when cache is disabled', async () => {
    const start = DateTime.fromISO('2026-06-01T00:00:00');
    const end = DateTime.fromISO('2026-06-02T00:00:00');

    getTerosData.mockResolvedValue({
      timestamp: ['Thu, 18 Jun 2026 00:00:00 GMT'],
      vwc: [6],
      temp: [3],
      ec: [],
    });

    const result = await buildDerivedSeries('1:vwc / 1:temp', start, end, 'hour', {
      useCentralCache: false,
    });

    expect(getTerosData).toHaveBeenCalled();
    expect(result?.values).toEqual([2]);
  });

  it('derivedSeriesToChartData builds chart.js datasets', () => {
    const chart = derivedSeriesToChartData('1:vwc / 1:temp', [1, 2], [10, 20]);
    expect(chart.datasets[0].label).toBe('1:vwc / 1:temp');
    expect(chart.datasets[0].data).toEqual([
      { x: 1, y: 10 },
      { x: 2, y: 20 },
    ]);
  });

  it('liveValueForEquationRef reads teros and power fields from websocket packets', () => {
    expect(
      liveValueForEquationRef('3:vwc', {
        type: 'teros12',
        cellId: 3,
        data: { vwcAdj: 0.4, temp: 20 },
      }),
    ).toBe(40);
    expect(
      liveValueForEquationRef('3:temp', {
        type: 'teros12',
        cellId: 3,
        data: { vwcAdj: 0.4, temp: 20 },
      }),
    ).toBe(20);
    expect(
      liveValueForEquationRef('3:voltage', {
        type: 'power',
        cellId: 3,
        data: { voltage: 12, current: 2 },
      }),
    ).toBe(12);
    expect(
      liveValueForEquationRef('3:vwc', {
        type: 'power',
        cellId: 3,
        data: { voltage: 12, current: 2 },
      }),
    ).toBeUndefined();
  });

  it('liveValueForEquationRef reads generic ents packets (SensorType + display-name key)', () => {
    expect(
      liveValueForEquationRef('2:voltage', {
        type: 'POWER_VOLTAGE',
        cellId: 2,
        data: { Voltage: 3300 },
      }),
    ).toBe(3300);
    expect(
      liveValueForEquationRef('2:temperature', {
        type: 'BME280_TEMP',
        cellId: 2,
        data: { Temperature: 21.5 },
      }),
    ).toBe(21.5);
    expect(
      liveValueForEquationRef('2:vwc', {
        type: 'TEROS12_VWC_ADJ',
        cellId: 2,
        data: { 'Volumetric Water Content': 0.4 },
      }),
    ).toBe(40);
  });

  it('liveValueForEquationRef ignores generic packets that cannot satisfy the ref', () => {
    // Wrong measurement within the same sensor family.
    expect(
      liveValueForEquationRef('2:pressure', {
        type: 'BME280_TEMP',
        cellId: 2,
        data: { Temperature: 21.5 },
      }),
    ).toBeUndefined();
    // Power needs voltage and current, which never share one generic packet.
    expect(
      liveValueForEquationRef('2:power', {
        type: 'POWER_VOLTAGE',
        cellId: 2,
        data: { Voltage: 3300 },
      }),
    ).toBeUndefined();
  });

  it('buildDerivedSeriesFromLiveData evaluates once both operands arrive (same packet)', () => {
    const series = buildDerivedSeriesFromLiveData('3:vwc / 3:temp', [
      {
        type: 'teros12',
        cellId: 3,
        timestamp: 1_700_000_000,
        data: { vwcAdj: 0.4, temp: 20, ec: 100 },
      },
    ]);
    expect(series).toEqual({
      timestamps: [1_700_000_000_000],
      values: [2],
    });
  });

  it('buildDerivedSeriesFromLiveData uses latest values across separate packets', () => {
    const series = buildDerivedSeriesFromLiveData('3:voltage / 3:temp', [
      {
        type: 'power',
        cellId: 3,
        timestamp: 100,
        data: { voltage: 12, current: 1 },
      },
      {
        type: 'teros12',
        cellId: 3,
        timestamp: 101,
        data: { vwcAdj: 0.3, temp: 3, ec: 1 },
      },
    ]);
    // First packet alone is incomplete; second packet completes and evaluates 12/3=4
    expect(series).toEqual({
      timestamps: [101_000],
      values: [4],
    });
  });
});
