// Pure: lines up the before and after of an activity entry as the labelled fields the app shows.
import { fmt } from "./util.js";
import { namer } from "./txInfo.js";

const FIELDS = [
  ["name", "Name"], ["payee", "Payee"], ["date", "Date"], ["month", "Month"], ["amount", "Amount"],
  ["categoryId", "Category"], ["accountId", "Account"], ["transferAccountId", "Transfer account"],
  ["note", "Memo"], ["cleared", "Cleared"], ["reconciled", "Reconciled"], ["categoryConfirmed", "Category approved"],
  ["archived", "Archived"], ["goal", "Goal"],
  ["type", "Type"], ["splits", "Split between"],
  ["canonicalName", "Name"], ["defaultCategoryId", "Default category"], ["suggestedCategoryId", "Suggested category"],
];
const FLAGS = new Set(["cleared", "reconciled", "categoryConfirmed"]);

export function parse(raw) {
  if (raw == null || raw === "") return null;
  if (typeof raw === "object") return raw;
  try { const v = JSON.parse(raw); return v && typeof v === "object" ? v : null; } catch { return null; }
}

export function showValue(budget, key, v) {
  if (v == null || v === "" || (v === false && !FLAGS.has(key))) return "";
  const n = namer(budget || {});
  if (key === "categoryId" || key === "defaultCategoryId" || key === "suggestedCategoryId") return n.category(v);
  if (key === "accountId" || key === "transferAccountId") return n.account(v);
  if (key === "amount") return fmt(Math.abs(Number(v) || 0));
  if (key === "type") return { expense: "Expense", income: "Income", transfer: "Transfer" }[v] || String(v);
  if (key === "splits") return Array.isArray(v) && v.length ? v.map((x) => `${n.category(x.categoryId) || "No category"} ${fmt(Math.abs(Number(x.amount) || 0))}`).join(", ") : "";
  if (key === "goal") return typeof v === "object" ? [v.type, v.amount != null ? fmt(v.amount) : ""].filter(Boolean).join(" ") : String(v);
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}

/** True when only the place in the list changed (order or group). */
export function positionOnly(before, after) {
  if (!before || !after) return false;
  const changed = Object.keys({ ...before, ...after }).filter((k) => k !== "updatedAt" && JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  return changed.length > 0 && changed.every((k) => k === "sort" || k === "groupId");
}

/** Rows lined up across both cards: { label, before, after, kind: same | changed | added | removed }. */
export function detailRows(budget, before, after) {
  const rows = [];
  if (Array.isArray(before?.shownAs) || Array.isArray(after?.shownAs)) {
    const o = before?.names || [], b = before?.shownAs || [], a = after?.shownAs || [];
    return [
      ...(o.length ? [{ label: "Payees", before: o.join("\n"), after: "", kind: "same", lines: { before: o, after: [] }, plain: true }] : []),
      { label: "Shown as", before: b.join("\n"), after: a.join("\n"), kind: "changed", lines: { before: b, after: a } },
    ];
  }
  if (Array.isArray(before?.names) || Array.isArray(after?.names)) {
    const b = before?.names || [], a = after?.names || [];
    return [{ label: "Payees", before: b.join("\n"), after: a.join("\n"), kind: "changed", lines: { before: b, after: a } }];
  }
  const fields = (before?.canonicalName || after?.canonicalName) ? FIELDS.filter(([k]) => k !== "name") : FIELDS;
  for (const [key, label] of fields) {
    const tx = [before, after].some((x) => x && x.amount != null && x.date);
    if (!(before && key in before) && !(after && key in after) && !(tx && FLAGS.has(key))) continue;
    const flag = (x) => (tx && FLAGS.has(key) && x ? (x[key] ?? false) : x?.[key]);
    const b = showValue(budget, key, flag(before));
    const a = showValue(budget, key, flag(after));
    if (!b && !a) continue;
    rows.push({ label, before: b, after: a, kind: b === a ? "same" : !b ? "added" : !a ? "removed" : "changed" });
  }
  return rows;
}
