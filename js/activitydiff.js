// Pure: lines up the before and after of an activity entry as the labelled fields the app shows.
import { fmt } from "./util.js";
import { namer } from "./txInfo.js";

const FIELDS = [
  ["name", "Name"], ["payee", "Payee"], ["date", "Date"], ["month", "Month"], ["amount", "Amount"],
  ["categoryId", "Category"], ["accountId", "Account"], ["transferAccountId", "Transfer account"],
  ["note", "Memo"], ["cleared", "Cleared"], ["reconciled", "Reconciled"], ["categoryConfirmed", "Category approved"],
  ["archived", "Archived"], ["goal", "Goal"],
];
const FLAGS = new Set(["cleared", "reconciled", "categoryConfirmed"]);

export function parse(raw) {
  if (raw == null || raw === "") return null;
  if (typeof raw === "object") return raw;
  try { const v = JSON.parse(raw); return v && typeof v === "object" ? v : null; } catch { return null; }
}

/** One value the way the app would write it. "" means the field is empty. */
export function showValue(budget, key, v) {
  if (v == null || v === "" || (v === false && !FLAGS.has(key))) return "";
  const n = namer(budget || {});
  if (key === "categoryId") return n.category(v);
  if (key === "accountId" || key === "transferAccountId") return n.account(v);
  if (key === "amount") return fmt(Math.abs(Number(v) || 0));
  if (key === "goal") return typeof v === "object" ? [v.type, v.amount != null ? fmt(v.amount) : ""].filter(Boolean).join(" ") : String(v);
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}

/** Rows lined up across both cards: { label, before, after, kind: same | changed | added | removed }. */
export function detailRows(budget, before, after) {
  const rows = [];
  for (const [key, label] of FIELDS) {
    if (!(before && key in before) && !(after && key in after)) continue;
    const b = showValue(budget, key, before?.[key]);
    const a = showValue(budget, key, after?.[key]);
    if (!b && !a) continue;
    rows.push({ label, before: b, after: a, kind: b === a ? "same" : !b ? "added" : !a ? "removed" : "changed" });
  }
  return rows;
}
