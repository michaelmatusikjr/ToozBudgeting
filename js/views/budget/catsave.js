// Saves a category's settings, for the full form and the Guide cards.
import { monthKey, toTitleCase } from "../../util.js";
import { rolloverFrom, setCategory } from "../../mutate.js";
import { opGoal } from "../../op.js";
import { effectiveRollover, rolloverLimit } from "../../calc.js";
import { goalFor, goalChangeMonth, withGoalFrom } from "../../goalhistory.js";
import { nextGoalChanges, userNote } from "./shared.js";

/** What the category is set to as seen from `month`. A past month shows its own rollover, but the target from today on. */
export function categorySettings(cat, month, today = monthKey()) {
  return {
    name: cat.name, groupId: cat.groupId, icon: cat.icon || "", note: userNote(cat),
    bufferAlways: !!cat.bufferAlways, rollover: effectiveRollover(cat, month), rolloverMax: rolloverLimit(cat, month),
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
  const { groupId, icon, note, goal } = next;
  // Targets and rollover never change a past month.
  const from = past ? today : month;
  const withGoal = cat.creditCardId ? cat : withGoalFrom(cat, goalChangeMonth(month, today), goal);
  const goalChanged = withGoal !== cat;
  // The old written change list stays (shown as Earlier changes); new changes go to the month-by-month history.
  const goalChanges = cat.creditCardId ? cat.goalChanges : nextGoalChanges(cat, null, null);
  ctx.updateBudget((b) => setCategory(b, { ...withGoal, ...(icon || cat.icon ? { icon } : {}), bufferAlways: !!next.bufferAlways, name: titled, groupId, note, goalChanges, ...rolloverFrom(cat, from, past ? {} : next, goal) }), goalChanged ? { op: opGoal(ctx.budget(), cat) } : undefined);
  return "";
}
