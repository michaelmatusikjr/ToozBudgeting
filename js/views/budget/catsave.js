// Saves a category's settings, for the full form and the Guide cards.
import { monthKey, toTitleCase } from "../../util.js";
import { setCategory } from "../../mutate.js";
import { opGoal } from "../../op.js";
import { goalFor, goalChangeMonth, withGoalFrom } from "../../goalhistory.js";
import { nextGoalChanges, userNote } from "./shared.js";

const rolloverIn = (cat, month) => (cat.rolloverChanges || []).filter((c) => c.month <= month).sort((a, b) => b.month.localeCompare(a.month))[0]?.type || cat.rollover || "rollover";

/** What the category is set to as seen from `month`. A past month shows its own rollover, but the target from today on. */
export function categorySettings(cat, month, today = monthKey()) {
  return {
    name: cat.name, groupId: cat.groupId, icon: cat.icon || "", note: userNote(cat),
    bufferAlways: !!cat.bufferAlways, rollover: rolloverIn(cat, month), rolloverMax: cat.rolloverMax || 0,
    goal: cat.creditCardId ? cat.goal || null : goalFor(cat, goalChangeMonth(month, today)),
  };
}

/** Saves `next` (the shape above). Returns why it couldn't, or "". */
export function saveCategory(ctx, cat, next) {
  const month = ctx.month;
  const today = monthKey();
  const past = month < today;
  const titled = toTitleCase(next.name.trim());
  if (!titled) return "Category name can't be empty.";
  if (ctx.budget().categories.some((c) => c.id !== cat.id && c.name.toLowerCase() === titled.toLowerCase())) return `A category named "${next.name.trim()}" already exists.`;
  const { groupId, icon, note, rollover, goal } = next;
  let rolloverChanges = [...(cat.rolloverChanges || [])];
  // Targets and rollover never change a past month.
  const from = past ? today : month;
  if (!past && rollover !== rolloverIn(cat, from) && goal?.type !== "date") {
    rolloverChanges = rolloverChanges.filter((c) => c.month !== from);
    rolloverChanges.push({ month: from, type: rollover });
  }
  const max = goal?.type === "savings" ? Math.max(next.rolloverMax, goal.target || 0) : next.rolloverMax;
  const withGoal = cat.creditCardId ? cat : withGoalFrom(cat, goalChangeMonth(month, today), goal);
  const goalChanged = withGoal !== cat;
  // The old written change list stays (shown as Earlier changes); new changes go to the month-by-month history.
  const goalChanges = cat.creditCardId ? cat.goalChanges : nextGoalChanges(cat, null, null);
  ctx.updateBudget((b) => setCategory(b, { ...withGoal, ...(icon || cat.icon ? { icon } : {}), bufferAlways: !!next.bufferAlways, name: titled, groupId, note, goalChanges, rollover: cat.rollover || "rollover", rolloverChanges, rolloverMax: rollover === "max" ? max : 0 }), goalChanged ? { op: opGoal(ctx.budget(), cat) } : undefined);
  return "";
}
