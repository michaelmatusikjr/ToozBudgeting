/** Pure helpers for the activity log (WU-50). */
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
