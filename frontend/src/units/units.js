export const METRIC = 'metric';
export const IMPERIAL = 'imperial';

const HPA_PER_INHG = 33.86389;

const celsius = { unit: '°F', convert: (value) => (value * 9) / 5 + 32 };

/** Imperial conversions keyed on the source unit. Units that are not listed are shown unchanged. */
const IMPERIAL_CONVERSIONS = new Map([
  ['C', celsius],
  ['°C', celsius],
  ['hPa', { unit: 'inHg', convert: (value) => value / HPA_PER_INHG }],
  // kPa is also the unit of soil tension and water pressure, which are not read in inHg.
  ['kPa', { unit: 'inHg', convert: (value) => (value * 10) / HPA_PER_INHG, sensors: /^bme280/i }],
]);

function findConversion(unit, unitSystem, sensorName) {
  if (unitSystem !== IMPERIAL) return null;
  const conversion = IMPERIAL_CONVERSIONS.get(unit);
  if (!conversion || (conversion.sensors && !conversion.sensors.test(sensorName))) return null;
  return conversion;
}

function convertWith(conversion, value) {
  // Averages of integer columns arrive from the API as numeric strings.
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isFinite(number)) return value;
  // Drops floating point noise such as 70.33999999999999
  return Number(conversion.convert(number).toPrecision(12));
}

/**
 * Pick the unit a series is really stored in. The unit reported by the API wins when it
 * would be converted differently from the configured one, otherwise the configured
 * spelling is kept (e.g. `°C` over `C`).
 *
 * @param {string} [configuredUnit]
 * @param {string} [reportedUnit]
 */
export function resolveSourceUnit(configuredUnit, reportedUnit) {
  const reported = IMPERIAL_CONVERSIONS.get(reportedUnit);
  return reported && reported !== IMPERIAL_CONVERSIONS.get(configuredUnit) ? reportedUnit : configuredUnit;
}

/**
 * @param {string} unit unit the value is stored in
 * @param {string} unitSystem
 * @param {string} [sensorName]
 */
export function displayUnit(unit, unitSystem, sensorName = '') {
  return findConversion(unit, unitSystem, sensorName)?.unit ?? unit;
}

/**
 * Missing and non-numeric values are returned as they are.
 *
 * @param {unknown} value
 * @param {string} unit unit the value is stored in
 * @param {string} unitSystem
 * @param {string} [sensorName]
 */
export function toDisplayValue(value, unit, unitSystem, sensorName = '') {
  const conversion = findConversion(unit, unitSystem, sensorName);
  return conversion ? convertWith(conversion, value) : value;
}

/**
 * Build what a chart shows from datasets holding stored values and their source `unit`.
 * The input is left untouched, so it can be converted again when the unit system changes.
 *
 * @param {{ datasets: Array<{ label: string, unit?: string, data: Array<{ x: number, y: unknown }> }> }} chartData
 * @param {string} unitSystem
 * @param {string} [sensorName]
 */
export function toDisplayChartData(chartData, unitSystem, sensorName = '') {
  return {
    ...chartData,
    datasets: chartData.datasets.map((dataset) => {
      const conversion = findConversion(dataset.unit, unitSystem, sensorName);
      const unit = conversion?.unit ?? dataset.unit ?? '';
      return {
        ...dataset,
        unit,
        label: `${dataset.label} (${unit})`,
        data: conversion
          ? dataset.data.map((point) => ({ ...point, y: convertWith(conversion, point.y) }))
          : dataset.data,
      };
    }),
  };
}
