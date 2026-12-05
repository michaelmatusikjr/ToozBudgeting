/** View details, the pure part: a transaction's fields, its payee's names, and what an edit changed (plain text). */
import { fmt, RTA } from "./util.js?v=1110";
import { displayName, originalsForCanonical } from "./payees.js?v=1110";
import { isLocked } from "./mutate.js?v=1110";
import { needsApproval } from "./notify.js?v=1110";

export const TYPE_LABEL = { expense: "Spending", income: "Income", transfer: "Transfer", payment: "Card payment", adjustment: "Balance adjustment" };

const pretty = (code) => String(code || "").toLowerCase().split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

function longDate(date) {
  if (!date) return "—";
  const d = new Date(`${date}T12:00:00`);
  return Number.isNaN(d.getTime()) ? String(date) : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

/** Names used for accounts, cards and categories in this budget. */
export function namer(budget) {
  const accts = new Map([...(budget.accounts || []), ...(budget.creditCards || [])].map((a) => [a.id, a.name]));
  const cats = new Map((budget.categories || []).map((c) => [c.id, c.name]));
  return {
    account: (id) => (id ? accts.get(id) || "(deleted account)" : ""),
    category: (id) => (id === RTA ? "Ready to Assign" : id ? cats.get(id) || "(deleted category)" : ""),
  };
}

/** Signed amount as the list shows it: + money in, − money out. */
export function signedAmount(budget, tx) {
  const isCard = (budget.creditCards || []).some((c) => c.id === tx.accountId);
  const v = Number(tx.amount) || 0;
  const plus = tx.type === "income" || (tx.type === "adjustment" && v >= 0) || (tx.type === "expense" && v < 0) || (tx.type === "payment" && isCard);
  return `${plus ? "+" : "−"}${fmt(Math.abs(v))}`;
}

/**
 * The payee's names: what's shown, the name it was saved with, the bank's own name, and every other name merged into
 * the same payee. Each name once, in that order.
 */
export function payeeNames(budget, tx) {
  const original = tx.originalPayee || tx.payee || "";
  const shown = displayName(budget, original) || tx.payee || "";
  const merged = shown ? originalsForCanonical(budget, shown).filter((n) => n && n !== shown && n !== original && n !== tx.bankName) : [];
  return {
    shown,
    original: original && original !== shown ? original : "",
    bank: tx.bankName && tx.bankName !== shown && tx.bankName !== original ? tx.bankName : "",
    merged: [...new Set(merged)].sort((a, b) => a.localeCompare(b)),
  };
}

/** The details as [label, value] rows (values are plain text). */
export function detailRows(budget, tx) {
  const n = namer(budget);
  const rows = [];
  const sb = tx.subtype === "starting_balance";
  rows.push(["Date", longDate(tx.date)]);
  rows.push(["Amount", signedAmount(budget, tx)]);
  rows.push(["Type", sb ? "Starting balance" : TYPE_LABEL[tx.type] || pretty(tx.type) || "—"]);
  if (tx.type === "transfer" || tx.transferAccountId) {
    const v = Number(tx.amount) || 0;
    const other = n.account(tx.transferAccountId) || "(other account)";
    rows.push(["Account", n.account(tx.accountId) || "—"]);
    rows.push([v < 0 ? "From" : "To", other]);
  } else {
    rows.push(["Account", n.account(tx.accountId) || "—"]);
  }
  if (tx.type === "payment" && tx.paymentFromAccountId) rows.push(["Paid from", n.account(tx.paymentFromAccountId)]);
  if (tx.splits?.length) {
    tx.splits.forEach((s, i) => rows.push([`Split ${i + 1}`, [n.category(s.categoryId) || "No category", fmt(Math.abs(Number(s.amount) || 0)), s.note || s.memo || ""].filter(Boolean).join(" · ")]));
  } else if (!sb && tx.type !== "transfer") {
    const c = n.category(tx.categoryId);
    rows.push(["Category", c ? `${c}${tx.categoryConfirmed === false ? " (suggested, not confirmed)" : ""}` : "No category"]);
  }
  if (String(tx.note || "").trim()) rows.push(["Note", String(tx.note).trim()]);
  const locked = isLocked(budget, tx);
  rows.push(["Status", locked ? "Reconciled" : tx.cleared ? "Cleared" : "Uncleared"]);
  if (needsApproval(tx)) rows.push(["Approval", "Needs approval"]);
  if (tx.type === "payment" && tx.paymentLinkStatus) rows.push(["Matched", tx.paymentLinkStatus === "linked" ? "Matched with the other side" : "Waiting for the other side"]);
  if (tx.bankId) {
    rows.push(["Source", "Bank sync"]);
    if (tx.bankPending) rows.push(["Bank status", "Pending"]);
    if (tx.bankPfc) rows.push(["Bank’s category", pretty(tx.bankPfc)]);
  }
  return rows;
}

function parse(raw) {
  if (raw == null || raw === "") return null;
  if (typeof raw === "object") return raw;
  try { return JSON.parse(raw); } catch { return null; }
}

const FIELD_LABEL = { payee: "Payee", originalPayee: "Payee", amount: "Amount", date: "Date", categoryId: "Category", accountId: "Account", note: "Note", cleared: "Cleared", reconciled: "Reconciled", transferAccountId: "Transfer account", categoryConfirmed: "Category confirmed" };

/** What an edit changed, as short "Field: old → new" lines (only fields a person would recognize). */
export function changeLines(budget, ev) {
  const before = parse(ev.before), after = parse(ev.after);
  if (!before || !after || ev.action === "transaction-added" || ev.action === "transfer-added") return [];
  const n = namer(budget);
  const show = (k, v) => {
    if (v == null || v === "") return "—";
    if (k === "categoryId") return n.category(v);
    if (k === "accountId" || k === "transferAccountId") return n.account(v);
    if (k === "amount") return fmt(Math.abs(Number(v) || 0));
    if (typeof v === "boolean") return v ? "Yes" : "No";
    return String(v);
  };
  const lines = [];
  const seen = new Set();
  for (const k of Object.keys(FIELD_LABEL)) {
    if (!(k in before) && !(k in after)) continue;
    if (JSON.stringify(before[k]) === JSON.stringify(after[k])) continue;
    const label = FIELD_LABEL[k];
    if (seen.has(label)) continue;
    seen.add(label);
    lines.push(`${label}: ${show(k, before[k])} → ${show(k, after[k])}`);
  }
  return lines;
}

