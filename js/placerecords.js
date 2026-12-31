// Spot sync records.

export function placeRecords(budget) {
  return Object.entries(budget.places || {}).flatMap(([payee, spots]) => spots.map(([lat, lng, name, by]) => ({
    id: `place:${budget.id}:${lat},${lng}:${payee.slice(0, 100)}`,
    body: { payee, lat, lng, ...(name ? { name } : {}), ...(by ? { by } : {}) },
  })));
}

/** `records` of kind "place" back into { payee: [[lat, lng, name?, by?]] }, in the same order on every device. */
export function placesFrom(records) {
  const out = {};
  for (const { body: { payee, lat, lng, name, by } } of [...records].sort((a, b) => a.id.localeCompare(b.id))) {
    (out[payee] ||= []).push(by ? [lat, lng, name || "", by] : name ? [lat, lng, name] : [lat, lng]);
  }
  return out;
}
