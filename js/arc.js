/** Geometry of the budget action menu's arc (pure, no DOM). */
export const OPEN_AT = 56;     // px of sideways drag before the menu opens
export const START = 10;       // px before a touch counts as a swipe or a scroll
export const RADIUS = 150;     // arc radius, from the screen edge
const GAP_DEG = 24;     // empty wedge at the center of the arc (the neutral spot)
const STEP_DEG = 25;    // angle between neighbouring items

/**
 * Angles (degrees, 0 = straight in from the edge, negative = up) for n items, split around a neutral center.
 * Items above the center come first.
 */
export function arcAngles(n) {
  const up = Math.ceil(n / 2), down = n - up;
  const out = [];
  for (let i = up - 1; i >= 0; i--) out.push(-(GAP_DEG + i * STEP_DEG));
  for (let i = 0; i < down; i++) out.push(GAP_DEG + i * STEP_DEG);
  return out;
}

/**
 * Which item the finger points at, or -1. (cx, cy) is the arc's center on the screen edge; the finger must be in the
 * ring around the arc and away from the neutral center wedge.
 */
export function pickIndex(angles, cx, cy, fx, fy, radius = RADIUS) {
  const dx = Math.abs(fx - cx), dy = fy - cy;
  const dist = Math.hypot(dx, dy);
  if (dist < radius * 0.45 || dist > radius + 90) return -1;
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (Math.abs(deg) < GAP_DEG / 2) return -1;
  let best = -1, bestD = Infinity;
  angles.forEach((a, i) => { const d = Math.abs(a - deg); if (d < bestD) { bestD = d; best = i; } });
  return bestD <= STEP_DEG * 0.75 ? best : -1;
}

