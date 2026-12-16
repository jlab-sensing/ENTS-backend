const DEFAULT_UPLOAD_INTERVAL_SECONDS = 3600;
const ONLINE_MULTIPLIER = 2;
const RECENT_MULTIPLIER = 6;

export const CELL_HEALTH_COLORS = {
  online: '#2e7d32',
  recent: '#eab308',
  offline: '#d32f2f',
  no_data: '#9e9e9e',
};

/**
 * Format an elapsed duration in seconds as a human-readable relative string.
 * @param {number} ageSeconds
 * @returns {string}
 */
export function formatRelativeUplinkAge(ageSeconds) {
  const seconds = Math.max(0, Math.floor(ageSeconds));
  if (seconds < 60) {
    return 'just now';
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  }
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

/**
 * Compute cell health status, indicator color, and label from server receipt time.
 * @param {object|null|undefined} healthEntry
 * @param {number} [nowMs=Date.now()]
 * @returns {{ status: string, color: string, label: string }}
 */
export function computeCellHealthStatus(healthEntry, nowMs = Date.now()) {
  if (!healthEntry || !healthEntry.last_seen_at) {
    return {
      status: 'no_data',
      color: CELL_HEALTH_COLORS.no_data,
      label: 'No data received',
    };
  }

  const seenMs = Date.parse(healthEntry.last_seen_at);
  if (Number.isNaN(seenMs)) {
    return {
      status: 'no_data',
      color: CELL_HEALTH_COLORS.no_data,
      label: 'No data received',
    };
  }

  const intervalSeconds =
    typeof healthEntry.upload_interval_seconds === 'number' &&
    healthEntry.upload_interval_seconds > 0
      ? healthEntry.upload_interval_seconds
      : DEFAULT_UPLOAD_INTERVAL_SECONDS;

  const ageSeconds = Math.max(0, (nowMs - seenMs) / 1000);
  const relative = formatRelativeUplinkAge(ageSeconds);

  if (ageSeconds <= ONLINE_MULTIPLIER * intervalSeconds) {
    return {
      status: 'online',
      color: CELL_HEALTH_COLORS.online,
      label: `Online · Last uplink ${relative}`,
    };
  }

  if (ageSeconds <= RECENT_MULTIPLIER * intervalSeconds) {
    return {
      status: 'recent',
      color: CELL_HEALTH_COLORS.recent,
      label: `Recently inactive · Last uplink ${relative}`,
    };
  }

  return {
    status: 'offline',
    color: CELL_HEALTH_COLORS.offline,
    label: `Offline · Last uplink ${relative}`,
  };
}
