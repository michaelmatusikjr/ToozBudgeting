// A category's own note and its goal-change list (older versions kept the list at the end of the note).
import { fmt, monthLabel } from "./util.js";

const GOAL_HEADING = "--- Goal Changes ---";

export function describeGoal(g) {
  if (!g?.type) return "No goal";
  if (g.type === "monthly") return `Monthly: ${fmt(g.target || 0)}`;
  if (g.type === "savings") return `Savings target: ${fmt(g.target || 0)}`;
  if (g.type === "date") return `By ${g.targetDate ? monthLabel(g.targetDate) : "?"}: ${fmt(g.target || 0)}`;
  return "No goal";
}

export function splitGoalNote(full) {
  const text = full || "";
  const i = text.indexOf(GOAL_HEADING);
  if (i < 0) return { editable: text, changes: "" };
  return { editable: text.slice(0, i).trimEnd(), changes: text.slice(i + GOAL_HEADING.length).trim() };
}

export function joinGoalNote(editable, changes) {
  if (!changes) return editable || "";
  const head = (editable || "").trimEnd();
  return (head ? `${head}\n\n` : "") + `${GOAL_HEADING}\n${changes}`;
}

/** The note you wrote, without the goal-change log older versions kept at its end. */
export const userNote = (cat) => splitGoalNote(cat?.note).editable;

/** Goal changes, oldest first: the log older versions kept in the note, then the category's own list. */
export function goalChangeLines(cat) {
  const legacy = splitGoalNote(cat?.note).changes.split("\n").map((l) => l.trim()).filter(Boolean);
  return [...legacy, ...(cat?.goalChanges || []).map((c) => c.text)];
}

/** The category's goal-change list after a save (the note's old log moves into it); the last 20 are kept. */
export function nextGoalChanges(cat, oldGoal, newGoal) {
  const list = goalChangeLines(cat).map((text) => ({ text }));
  const from = describeGoal(oldGoal);
  const to = describeGoal(newGoal);
  if (from !== to) list.push({ text: `${from} → ${to} on ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" })}` });
  return list.slice(-20);
}

export function withGoalChange(note, oldGoal, newGoal) {
  const oldDesc = describeGoal(oldGoal);
  const newDesc = describeGoal(newGoal);
  if (oldDesc === newDesc) return note || "";
  const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const parts = splitGoalNote(note);
  const changes = parts.changes ? `${parts.changes}\n${oldDesc} → ${newDesc} on ${today}` : `${oldDesc} → ${newDesc} on ${today}`;
  return joinGoalNote(parts.editable, changes);
}
