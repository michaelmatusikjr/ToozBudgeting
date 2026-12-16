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

const KIND_EMOJI = { payee: "🧾", account: "🏛", card: "💳", category: "📂", group: "🗂", budget: "📒", note: "📝", goal: "🎯", transaction: "💵", transfer: "↔️" };
const VERB_EMOJI = { added: "➕", edited: "✏️", renamed: "✏️", deleted: "🗑", archived: "📦", changed: "✏️", merged: "🔀" };

/** Specific actions have their own icon; any other "<thing>-<verb>" combines the thing's icon with the verb's. */
export function activityEmoji(action, source) {
  if (source === "bank" || action === "bank-import") return "🏦";
  if (ACTION_EMOJI[action]) return ACTION_EMOJI[action];
  const [kind, verb] = String(action || "").split("-");
  if (action === "cleared") return "✅";
  if (action === "uncleared") return "⭕";
  const k = KIND_EMOJI[kind], v = VERB_EMOJI[verb];
  return k && v ? k + v : k || v || "•";
}
