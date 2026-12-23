// Places: which payee was typed at which spot, so a new purchase there can fill it in.
// Spots stay on this device: they are never synced or sent anywhere.
import { displayName } from "./payees.js";

export const NEAR_METERS = 100;
const MAX_ACCURACY = 150; // a vaguer fix could be a different store
const KEEP = 10;
const KEY = "tooz.places.";

function meters(a, b) {
  const rad = Math.PI / 180;
  const x = (b[1] - a[1]) * rad * Math.cos(((a[0] + b[0]) / 2) * rad);
  const y = (b[0] - a[0]) * rad;
  return Math.hypot(x, y) * 6371000;
}

const usable = (pos) => !!pos && pos.accuracy <= MAX_ACCURACY;
const near = (spots, pos) => (spots || []).some((s) => meters(s, [pos.lat, pos.lng]) <= NEAR_METERS);

/** The one payee saved near here, or "" when there is none or more than one. */
export function nearbyPayee(budget, places, pos) {
  if (!usable(pos)) return "";
  const names = new Set();
  for (const [name, spots] of Object.entries(places || {})) if (near(spots, pos)) names.add(displayName(budget, name));
  return names.size === 1 ? [...names][0] : "";
}

/** `places` with this spot added for `payee`; the same object when there is nothing to learn. */
export function learnPlace(places, payee, pos) {
  if (!payee || !usable(pos) || near(places[payee], pos)) return places;
  const spot = [Math.round(pos.lat * 1e5) / 1e5, Math.round(pos.lng * 1e5) / 1e5];
  return { ...places, [payee]: [...(places[payee] || []), spot].slice(-KEEP) };
}

const savedNames = (budget, places, payee) => Object.keys(places).filter((n) => displayName(budget, n) === payee);

export function loadPlaces(budgetId) {
  try { return JSON.parse(localStorage.getItem(KEY + budgetId)) || {}; } catch { return {}; }
}

export function savePlaces(budgetId, places) {
  try { localStorage.setItem(KEY + budgetId, JSON.stringify(places)); } catch { /* storage full or blocked: nothing learned */ }
}

/** How many spots each shown payee name has on this device. */
export function placeCounts(budget, places) {
  const n = new Map();
  for (const [name, spots] of Object.entries(places || {})) {
    const shown = displayName(budget, name);
    if (spots?.length) n.set(shown, (n.get(shown) || 0) + spots.length);
  }
  return n;
}

export function forgetPlaces(budget, payee) {
  const places = loadPlaces(budget.id);
  for (const n of savedNames(budget, places, payee)) delete places[n];
  savePlaces(budget.id, places);
}

/** Where the phone is now, or null if it can't say or location is off. */
export function whereAmI() {
  return new Promise((resolve) => {
    if (!globalThis.navigator?.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  });
}
