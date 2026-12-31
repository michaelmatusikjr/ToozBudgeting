// One-time (2.79.0) spot move.
// Remove once every device has opened 2.79.0 or later.
import { meters, NEAR_METERS, loadPlaces, savePlaces } from "./places.js";
import { deviceGet, deviceSet } from "./store.js";

const KEY = "tooz.places.";

/** The budget's spots plus this device's old ones; a payee's spot that is already there isn't added twice. */
export function mergeSpots(places, old) {
  let out = places;
  for (const [payee, spots] of Object.entries(old || {})) {
    for (const s of spots) {
      if ((out[payee] || []).some((x) => meters(x, s) <= NEAR_METERS)) continue;
      out = { ...out, [payee]: [...(out[payee] || []), s] };
    }
  }
  return out;
}

export async function adoptPlaces(ctx) {
  for (const b of ctx.state?.budgets || []) {
    let old = null;
    try { old = JSON.parse(localStorage.getItem(KEY + b.id)); } catch { /* unreadable or blocked */ }
    if (!old) continue;
    await savePlaces(ctx, b.id, mergeSpots(loadPlaces(b), old));
    try { localStorage.removeItem(KEY + b.id); } catch { /* merging again changes nothing */ }
  }
}

/** An older app skips spots as it pulls and moves past them, so each device reads from the start once. */
export async function syncStart(cursor) {
  if (await deviceGet("placesPulled")) return cursor;
  await deviceSet("placesPulled", true);
  return 0;
}
