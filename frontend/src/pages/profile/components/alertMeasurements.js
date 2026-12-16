// Measurements behind the builtin dashboard panels, in the units alerts use
// (BUILTIN_UNITS in backend/api/models/alert.py)
const BUILTIN_MEASUREMENTS = {
  'power-vi': [
    { sensor: 'power', measurement: 'voltage', unit: 'mV' },
    { sensor: 'power', measurement: 'current', unit: 'µA' },
  ],
  teros: [
    { sensor: 'teros12', measurement: 'vwc', unit: '%' },
    { sensor: 'teros12', measurement: 'ec', unit: 'µS/cm' },
  ],
  temp: [{ sensor: 'teros12', measurement: 'temp', unit: '°C' }],
};

/** Measurements of a cell that an alert can watch, from its sensor catalog */
export const alertMeasurements = (catalogEntries) =>
  catalogEntries.flatMap((entry) => {
    if (entry.kind === 'sensor') {
      return [{ sensor: entry.sensor_name, measurement: entry.measurement, unit: entry.unit }];
    }
    return BUILTIN_MEASUREMENTS[entry.panel_id] ?? [];
  });
