import { describe, expect, it } from 'vitest';
import { IMPERIAL, METRIC, displayUnit, resolveSourceUnit, toDisplayChartData, toDisplayValue } from './units';

describe('toDisplayValue', () => {
  it.each(['C', '°C'])('converts temperature stored in %s to °F', (unit) => {
    expect(displayUnit(unit, IMPERIAL)).toBe('°F');
    expect(toDisplayValue(0, unit, IMPERIAL)).toBe(32);
    expect(toDisplayValue(-40, unit, IMPERIAL)).toBe(-40);
    expect(toDisplayValue(21.3, unit, IMPERIAL)).toBe(70.34);
  });

  it('converts barometric pressure from the unit it is stored in', () => {
    expect(displayUnit('hPa', IMPERIAL, 'bme280')).toBe('inHg');
    expect(displayUnit('kPa', IMPERIAL, 'BME280_PRESSURE')).toBe('inHg');
    expect(toDisplayValue(1013, 'hPa', IMPERIAL, 'bme280')).toBeCloseTo(29.91, 2);
    expect(toDisplayValue(101.3, 'kPa', IMPERIAL, 'BME280_PRESSURE')).toBeCloseTo(29.91, 2);
    expect(toDisplayValue(1013, 'hPa', IMPERIAL, 'EDU0157_PRESSURE')).toBeCloseTo(29.91, 2);
  });

  it.each(['teros21', 'WATERMARK200SS_SOIL_TENSION', 'sen0257', undefined])(
    'leaves kPa from %s unchanged',
    (sensorName) => {
      expect(displayUnit('kPa', IMPERIAL, sensorName)).toBe('kPa');
      expect(toDisplayValue(50, 'kPa', IMPERIAL, sensorName)).toBe(50);
    },
  );

  it.each(['ppm', '%', '', undefined, 'constructor'])('passes unknown unit %s through', (unit) => {
    expect(displayUnit(unit, IMPERIAL)).toBe(unit);
    expect(toDisplayValue(12, unit, IMPERIAL)).toBe(12);
  });

  it.each([null, undefined, NaN, '', 'n/a'])('never turns %s into a number', (value) => {
    expect(toDisplayValue(value, 'C', IMPERIAL)).toBe(value);
  });

  it('converts numeric strings', () => {
    expect(toDisplayValue('20.0', 'C', IMPERIAL)).toBe(68);
  });

  it('changes nothing in metric', () => {
    expect(displayUnit('C', METRIC)).toBe('C');
    expect(toDisplayValue(21.3, 'C', METRIC)).toBe(21.3);
    expect(toDisplayValue('20.0', 'C', METRIC)).toBe('20.0');
  });
});

describe('resolveSourceUnit', () => {
  it('prefers the reported unit when it converts differently', () => {
    expect(resolveSourceUnit('kPa', 'hPa')).toBe('hPa');
    expect(resolveSourceUnit('hPa', 'kPa')).toBe('kPa');
    expect(resolveSourceUnit('', 'C')).toBe('C');
  });

  it('keeps the configured unit otherwise', () => {
    expect(resolveSourceUnit('°C', 'C')).toBe('°C');
    expect(resolveSourceUnit('ppm', 'PPM')).toBe('ppm');
    expect(resolveSourceUnit('hPa', undefined)).toBe('hPa');
  });
});

describe('toDisplayChartData', () => {
  it('converts from the stored values every time without changing them', () => {
    const stored = { labels: [1, 2], datasets: [{ label: 'A Temperature', unit: '°C', data: [{ x: 1, y: 20 }, { x: 2, y: null }] }] };
    const snapshot = structuredClone(stored);

    const imperial = toDisplayChartData(stored, IMPERIAL);
    expect(imperial.datasets[0]).toMatchObject({
      label: 'A Temperature (°F)',
      unit: '°F',
      data: [{ x: 1, y: 68 }, { x: 2, y: null }],
    });
    expect(toDisplayChartData(stored, IMPERIAL)).toEqual(imperial);
    expect(toDisplayChartData(stored, METRIC).datasets[0]).toMatchObject({
      label: 'A Temperature (°C)',
      data: snapshot.datasets[0].data,
    });
    expect(stored).toEqual(snapshot);
  });
});
