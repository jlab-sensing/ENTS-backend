export function getNonStreamTimeDomain(stream, startDate, endDate) {
  if (stream) {
    return {};
  }

  if (
    !startDate ||
    !endDate ||
    typeof startDate.toMillis !== 'function' ||
    typeof endDate.toMillis !== 'function'
  ) {
    return {};
  }

  if (typeof startDate.isValid === 'boolean' && !startDate.isValid) {
    return {};
  }
  if (typeof endDate.isValid === 'boolean' && !endDate.isValid) {
    return {};
  }

  const startMillis = startDate.toMillis();
  const endMillis = endDate.toMillis();

  if (!Number.isFinite(startMillis) || !Number.isFinite(endMillis)) {
    return {};
  }

  return startMillis <= endMillis
    ? { min: startMillis, max: endMillis }
    : { min: endMillis, max: startMillis };
}

const intervalMs = { hour: 3_600_000, day: 86_400_000 };

// The API filters by the requested range, then groups by UTC hour/day.
// Only the first bucket can start before the range. Move its visual anchor
// without changing the timestamps used by equations or CSV exports.
export function positionPartialBucket(points, start, end, resample) {
  const duration = intervalMs[resample];
  const first = points?.[0];
  if (!duration || !first || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) return points;

  const bucketStart = Math.floor(start / duration) * duration;
  if (start === bucketStart || first.x !== bucketStart) return points;

  const partialEnd = Math.min(end, bucketStart + duration);
  return [{ ...first, x: start, bucketStart, partialEnd }, ...points.slice(1)];
}
