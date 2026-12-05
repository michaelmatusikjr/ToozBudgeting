/** Display helpers for UTC instants. Stored data stays UTC. */

let override = null;

export function setTimeZoneOverride(tz) {
  const next = String(tz || "").trim();
  override = next || null;
  return override;
}

export function getTimeZoneOverride() {
  return override;
}

export function deviceTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; }
  catch { return "UTC"; }
}

/** The device's own Intl time zone (an override exists only for tests), else UTC. */
export function getTimeZone() {
  return override || deviceTimeZone() || "UTC";
}

export function listTimeZones() {
  let list = [];
  try {
    if (typeof Intl.supportedValuesOf === "function") list = [...Intl.supportedValuesOf("timeZone")];
  } catch { /* ignore */ }
  if (!list.length) {
    list = [
      "UTC", "America/Chicago", "America/New_York", "America/Denver", "America/Los_Angeles",
      "America/Anchorage", "Pacific/Honolulu", "Europe/London", "Europe/Paris", "Asia/Tokyo",
    ];
  }
  if (!list.includes("UTC") && !list.includes("Etc/UTC")) list = ["UTC", ...list];
  const device = deviceTimeZone();
  if (device && !list.includes(device)) list = [device, ...list];
  return list;
}

/**
 * Format a UTC instant in the current time zone.
 * `utc` may be an ISO string, a millisecond stamp, or a Date.
 */
export function formatTime(utc, opts = {}) {
  if (utc == null || utc === "") return "";
  const date = utc instanceof Date ? utc : new Date(utc);
  if (Number.isNaN(date.getTime())) return "";
  const defaults = {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  };
  return date.toLocaleString("en-US", { ...defaults, ...opts, timeZone: getTimeZone() });
}
