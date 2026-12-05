/**
 * Geometry of the budget action menu (pure, no DOM). The menu is a short wheel of evenly spaced items with an empty
 * neutral slot in the middle; the thumb turns the wheel (it never has to touch the items).
 */
export const OPEN_AT = 56;   // px of sideways drag before the menu opens
export const START = 10;     // px before a touch counts as a swipe or a scroll
export const SPACING = 56;   // px between neighbouring slots on screen
export const DRAG_STEP = 44; // px of thumb travel that turns the wheel by one slot
const CURVE = 52;            // how far the middle of the wheel bulges in from the edge

/** Slots top to bottom: the items with an empty neutral slot in the middle. Returns the neutral slot's index. */
export function neutralIndex(n) {
  return Math.ceil(n / 2);
}

/** Item i (0-based, top to bottom) → its slot (the neutral slot is skipped). */
export function slotOf(i, n) {
  return i < neutralIndex(n) ? i : i + 1;
}

/**
 * Wheel position from the thumb: start at the neutral slot; moving the thumb up turns the wheel up (the item below
 * comes to the middle), moving it down brings the item above. Clamped to the ends.
 */
export function wheelPos(n, dy) {
  return wheelFrom(n, neutralIndex(n), dy);
}

/** Same, starting from wheel position `start` (a drag after the menu is already open). */
export function wheelFrom(n, start, dy) {
  return Math.max(0, Math.min(n, start - dy / DRAG_STEP));
}

/** px of sideways thumb travel back toward the menu's edge that puts the menu away. */
export const DISMISS_AT = 60;

/** The item index in the middle at wheel position s, or -1 for the neutral slot. */
export function selectedAt(n, s) {
  const slot = Math.round(s);
  const neutral = neutralIndex(n);
  if (slot === neutral) return -1;
  return slot < neutral ? slot : slot - 1;
}

/** On-screen offset of a slot at wheel position s: y from the menu's center, inset from the edge, and fade. */
export function slotPlace(slot, s) {
  const d = slot - s;
  const y = d * SPACING;
  const k = Math.min(1, Math.abs(d) / 3);
  return { y, inset: 18 + CURVE * (1 - k * k), opacity: Math.max(0.25, 1 - Math.abs(d) * 0.18) };
}
