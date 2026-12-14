/** One goal badge for every goal type: what is still needed this month, and how far along the goal is (0 to 1). */
import { fmt, round2 } from "./util.js";

export function goalBadgeInfo(metrics, budgeted = 0) {
  if (!metrics) return null;
  const clamp = (x) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));
  const tgt = Number(metrics.target) || 0;
  if (metrics.type === "savings") {
    return { need: 0, progress: clamp((metrics.progress || 0) / 100), complete: !!metrics.complete, savings: true };
  }
  if (metrics.type === "monthly") {
    const need = metrics.underfunded ? round2(metrics.needed) : 0;
    return { need, progress: tgt > 0 ? clamp((metrics.budgeted || 0) / tgt) : 1, complete: !metrics.underfunded };
  }
  if (metrics.type === "date") {
    // Same figure the goals banner adds up, so the row and the banner agree.
    const need = metrics.complete || metrics.onTrack ? 0 : round2(Math.max(0, (metrics.monthlyNeeded || 0) - (Number(budgeted) || 0)));
    return { need, progress: tgt > 0 ? clamp((metrics.current || 0) / tgt) : 0, complete: !!metrics.complete || need < 0.005 };
  }
  return null;
}

/** One plain line on where the goal stands this month, or null with no goal. */
export function goalStatusLine(metrics, budgeted) {
  const b = goalBadgeInfo(metrics, budgeted);
  if (!b) return null;
  if (metrics.expired) return "The goal's target month has passed. Open Settings to give it a new month.";
  if (b.complete) return "Goal met for this month.";
  if (b.need > 0.005) return `Needs ${fmt(b.need)} more this month.`;
  return `${Math.round(b.progress * 100)}% of the way there.`;
}
