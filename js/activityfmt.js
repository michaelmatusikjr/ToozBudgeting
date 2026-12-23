import { formatTime } from "./time.js";
import { fmt } from "./util.js";
import { parse, positionOnly } from "./activitydiff.js";
/** Pure helpers for the activity log. */
const ACTION_EMOJI = {
  "bank-import": "🏦",
  categorized: "🏷",
  approved: "✓",
  assigned: "💰",
  "money-moved": "↔️",
  "overspending-covered": "🛟",
  "auto-assigned": "✨",
  "freed-from-future": "💎",
  reconciled: "🔒",
  unreconciled: "🔓",
  "transfer-added": "↔️",
  "transfer-edited": "↔️",
  "goal-changed": "🎯",
  "transaction-added": "➕",
  "transaction-edited": "✏️",
  "transaction-deleted": "🗑",
};

// Each emoji here is one js/art.js draws (tests/no-emoji.test.mjs); the kind picks the drawing, a delete always shows the bin.
const KIND_EMOJI = { payee: "🏷", account: "💰", card: "💳", category: "📂", group: "🗂", budget: "📜", note: "📝", goal: "🎯", transfer: "↔", transaction: "💸" };

/** Specific actions have their own icon; any other "<thing>-<verb>" is drawn by its thing, or the bin when deleted. */
export function activityEmoji(action, source) {
  if (source === "bank" || action === "bank-import") return "🏦";
  if (ACTION_EMOJI[action]) return ACTION_EMOJI[action];
  const [kind, verb] = String(action || "").split("-");
  if (action === "cleared") return "✅";
  if (action === "uncleared") return "○";
  if (verb === "deleted") return "🗑";
  return KIND_EMOJI[kind] || "•";
}

export function activityWhen(at) {
  return formatTime(at, { year: undefined });
}

// Older reorders were saved as one "Edited the category X" per row that shifted; say what it was.
export function eventLabel(event) {
  const label = event.label || event.action || "";
  const old = /^Edited the (category|group) /.exec(label);
  if (!old || !positionOnly(parse(event.before), parse(event.after))) return label;
  if (!label.includes(`; Edited the ${old[1]} `)) return label.replace(/^Edited/, "Moved");
  return `Reordered ${old[1] === "group" ? "groups" : "categories"}`;
}

export function activityLine(event) {
  const label = eventLabel(event) || "made a change";
  // Reads as a sentence: "Mick added the payee X". A bank sync belongs to no person.
  const sentence = event.source === "bank" ? label : `${event.person || "Someone"} ${label.replace(/^([A-Z])(?=[a-z])/, (c) => c.toLowerCase())}`;
  // The label often already carries the amount ("Auto-assigned $5"): don't show it twice.
  const amt = event.amount != null && event.amount !== "" && !label.includes(fmt(event.amount)) ? ` · ${fmt(event.amount)}` : "";
  const when = activityWhen(event.at);
  return `${sentence}${amt}${when ? " · " + when : ""}`;
}
