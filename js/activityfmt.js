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

export function activityEmoji(action, source) {
  if (source === "bank" || action === "bank-import") return "🏦";
  return ACTION_EMOJI[action] || "•";
}
