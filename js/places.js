// Places: which payee is at which spot.
// Spots stay on this device: never synced or sent.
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

/** The only payee saved near here, else "". */
export function nearbyPayee(budget, places, pos) {
  if (!usable(pos)) return "";
  const names = new Set();
  for (const [name, spots] of Object.entries(places || {})) if (near(spots, pos)) names.add(displayName(budget, name));
  return names.size === 1 ? [...names][0] : "";
}

/** The same object when there is nothing to learn. */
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

export function placeCounts(budget, places) {
  const n = new Map();
  for (const [name, spots] of Object.entries(places || {})) {
    const shown = displayName(budget, name);
    if (spots?.length) n.set(shown, (n.get(shown) || 0) + spots.length);
  }
  return n;
}

export function spotsByPayee(budget, places) {
  const by = new Map();
  for (const [key, spots] of Object.entries(places || {})) {
    const payee = displayName(budget, key);
    for (const [lat, lng, name = ""] of spots) {
      if (!by.has(payee)) by.set(payee, []);
      by.get(payee).push({ key, payee, lat, lng, name, label: name || `Location ${by.get(payee).length + 1}` });
    }
  }
  return [...by].sort(([a], [b]) => a.localeCompare(b));
}

export function newSpot(budget, was, next, payee) {
  if (next === was) return null;
  const [lat, lng] = next[payee][next[payee].length - 1];
  return (spotsByPayee(budget, next).find(([p]) => p === displayName(budget, payee))?.[1] || []).find((s) => s.key === payee && s.lat === lat && s.lng === lng) || null;
}

// Shared location: same coordinates and name. Unnamed spots never link.
const linked = (a, b) => !!a.name && a.lat === b.lat && a.lng === b.lng && a.name === b.name;
const allSpots = (budget, places) => spotsByPayee(budget, places).flatMap(([, spots]) => spots);

/** [{ spot, payees }] of other payees here, one per shared location. */
export function placesAt(budget, places, spot) {
  const found = [];
  for (const s of allSpots(budget, places)) {
    if (s.payee === spot.payee || meters([s.lat, s.lng], [spot.lat, spot.lng]) > NEAR_METERS) continue;
    const same = found.find((f) => linked(f.spot, s));
    if (same) same.payees.push(s.payee);
    else found.push({ spot: s, payees: [s.payee] });
  }
  return found;
}

export function sharePlace(budget, places, spot, other, name) {
  const to = name ? [other.lat, other.lng, name] : [other.lat, other.lng];
  return changeSpot(other.name ? places : changeSpot(places, other, to), spot, to);
}

export const sharedWith = (budget, places, spot) => [...new Set(allSpots(budget, places).filter((s) => linked(s, spot) && s.payee !== spot.payee).map((s) => s.payee))];

export function changeSpot(places, spot, to) {
  const list = (places[spot.key] || []).flatMap((s) => (s[0] === spot.lat && s[1] === spot.lng ? (to ? [to] : []) : [s]));
  const next = { ...places, [spot.key]: list };
  if (!list.length) delete next[spot.key];
  return next;
}

export function renamedPlaces(budget, places, spot, name) {
  const clean = String(name || "").trim().slice(0, 40);
  const to = clean ? [spot.lat, spot.lng, clean] : [spot.lat, spot.lng];
  return allSpots(budget, places).filter((s) => linked(s, spot)).reduce((next, s) => changeSpot(next, s, to), changeSpot(places, spot, to));
}

export const renameSpot = (budget, spot, name) => savePlaces(budget.id, renamedPlaces(budget, loadPlaces(budget.id), spot, name));

export const removeSpot = (budget, spot) => savePlaces(budget.id, changeSpot(loadPlaces(budget.id), spot, null));

export function forgetPlaces(budget, payee) {
  const places = loadPlaces(budget.id);
  for (const n of savedNames(budget, places, payee)) delete places[n];
  savePlaces(budget.id, places);
}

/** null when unknown or off. */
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
