// Before and after as fields.
import { fmt, monthLabelShort } from "./util.js";
import { namer } from "./txInfo.js";
import { describeGoal, userNote } from "./goalnotes.js";

export function parse(raw) {
  if (raw == null || raw === "") return null;
  if (typeof raw === "object") return raw;
  try { const v = JSON.parse(raw); return v && typeof v === "object" ? v : null; } catch { return null; }
}

const money = (v) => fmt(Math.abs(Number(v) || 0));
const month = (v) => (/^\d{4}-\d{2}/.test(v || "") ? monthLabelShort(v) : String(v || ""));
const words = (v) => { const s = String(v || "").replace(/[-_]+/g, " ").trim().toLowerCase(); return s ? s[0].toUpperCase() + s.slice(1) : ""; };
const yes = (v) => (v ? "Yes" : "No");
const cat = (v, n) => n.category(v);
const acct = (v, n) => n.account(v);
const list = (v) => (Array.isArray(v) && v.length ? v.join(", ") : "None");

const TYPES = { expense: "Expense", income: "Income", transfer: "Transfer", payment: "Card payment", adjustment: "Balance adjustment", checking: "Checking", savings: "Savings", cash: "Cash" };
const splits = (v, n) => (Array.isArray(v) && v.length ? v.map((x) => `${n.category(x.categoryId) || "No category"} ${money(x.amount)}`).join(", ") : "");
const rollover = (v) => ({ rollover: "Keeps what's left", return: "Returns what's left to Ready to Assign", max: "Keeps up to a limit" }[v] || words(v));

// [key, label, shown(value, namer, budget, item), value an absent key stands for]. A key not listed here is bookkeeping and never shown.
const TX = [
  ["payee", "Payee"], ["date", "Date"], ["amount", "Amount", money], ["type", "Type", (v) => TYPES[v] || words(v)],
  ["categoryId", "Category", cat], ["splits", "Split between", splits], ["accountId", "Account", acct],
  ["transferAccountId", "Transfer account", acct], ["paymentFromAccountId", "Paid from", acct], ["note", "Memo"],
  ["cleared", "Cleared", yes, false], ["reconciled", "Reconciled", yes, false],
  ["originalPayee", "Original payee"], ["bankName", "Bank’s name"], ["bankId", "Linked to a bank charge", yes],
  ["bankPending", "Bank status", (v) => (v ? "Pending" : "Posted")], ["merged", "Merged with the bank’s charge", yes],
  ["paymentLinkStatus", "Card payment match", (v) => (v === "linked" ? "Matched" : "Waiting for the other side")],
  ["notBill", "In Coming up", (v) => (v ? "Not a bill" : "A bill"), false],
];
const CATEGORY = [
  ["name", "Name"], ["icon", "Drawing", (v) => words(v) || "Default", ""], ["groupId", "Group", (v, n, b) => (b.categoryGroups || []).find((g) => g.id === v)?.name || "(deleted group)"],
  ["goal", "Goal", (v) => describeGoal(v), null],
  ["goalHistory", "Goal by month", (v) => (v || []).map((e) => `${describeGoal(e.goal)}${e.month ? ` from ${month(e.month)}` : ""}`).join(", ") || "None", null],
  ["rollover", "At month end", rollover, "rollover"], ["rolloverMax", "Most to keep", money, 0],
  ["rolloverChanges", "Month-end changes", (v) => (v || []).map((c) => `${month(c.month) || "Before"}: ${rollover(c.type)}${c.max === undefined ? "" : ` ${money(c.max)}`}`).join(", ") || "None", []],
  ["note", "Note", (v) => userNote({ note: v }) || "None", ""], ["archived", "Archived", yes, false], ["sort", "Place in list", (v) => String(Number(v) + 1)],
];
const ACCOUNT = [["name", "Name"], ["type", "Type", (v) => TYPES[v] || words(v)], ["archived", "Archived", yes, false], ["sort", "Place in list", (v) => String(Number(v) + 1)]];
const PAYEE = [["name", "Name"], ["canonicalName", "Shown as"], ["defaultCategoryId", "Default category", (v, n) => n.category(v) || "None", ""], ["suggestedCategoryId", "Suggested category", (v, n) => n.category(v) || "None", ""]];
const BUDGET = [
  ["name", "Name"], ["archived", "Archived", yes, false],
  ["mergeExcludeWords", "Words ignored when combining payees", list, []],
  ["rejectedMerges", "Payees kept separate", (v) => list((v || []).map((k) => k.split("|||").join(" and "))), []],
  ["pendingDuplicates", "Possible duplicates to check", (v) => String((v || []).length), []],
  ["firstSteps", "First steps card", (v) => (v ? "Showing" : "Dismissed")],
];
const REMINDER = [["name", "Name"], ["date", "Date"], ["amount", "Amount", money], ["note", "Memo"]];
const BY_KIND = { transaction: TX, category: CATEGORY, account: ACCOUNT, creditCard: ACCOUNT, categoryGroup: ACCOUNT, payee: PAYEE, budget: BUDGET, reminder: REMINDER };

function guessKind(o) {
  if (!o) return "";
  if ("groupId" in o || "goal" in o) return "category";
  if ("canonicalName" in o || "defaultCategoryId" in o) return "payee";
  if ("moneyMoveLog" in o) return "budget";
  return "transaction";
}

export function showValue(budget, key, v, kind = "transaction") {
  if (v == null || v === "") return "";
  const field = (BY_KIND[kind] || TX).find(([k]) => k === key);
  return field?.[2] ? field[2](v, namer(budget || {}), budget || {}) : String(v);
}

/** A body as people see it: a suggested category nobody has picked is no category, and the flag behind that is never shown. */
export function asSeen(body) {
  if (!body || !("categoryConfirmed" in body)) return body;
  const { categoryConfirmed, ...rest } = body;
  return categoryConfirmed === false && !rest.splits?.length ? { ...rest, categoryId: null } : rest;
}

/** True when only the place in the list changed (order or group). */
export function positionOnly(before, after) {
  if (!before || !after) return false;
  const changed = Object.keys({ ...before, ...after }).filter((k) => k !== "updatedAt" && k !== "_also" && JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  return changed.length > 0 && changed.every((k) => k === "sort" || k === "groupId");
}

const row = (label, b, a) => ({ label, before: b, after: a, kind: b === a ? "same" : !b ? "added" : !a ? "removed" : "changed" });

/** Entries whose fields are a set of keys (a month's notes, income adjustments, bank links) become one row per key. */
function keyedRows(before, after, label, show) {
  const rows = [];
  for (const k of new Set([...Object.keys(before || {}), ...Object.keys(after || {})])) {
    const b = show(before?.[k]), a = show(after?.[k]);
    if (b !== a) rows.push(row(label(k), b, a));
  }
  return rows;
}

function budgetRows(budget, before, after) {
  const n = namer(budget);
  const x = before?.bankLinks || {}, y = after?.bankLinks || {};
  const bankName = (id) => {
    const a = y.accounts?.[id] || x.accounts?.[id] || {};
    return `Bank account ${[a.institution, a.name, a.mask ? `••${a.mask}` : ""].filter(Boolean).join(" ")}`.trim();
  };
  const target = (a) => (!a?.target ? "Not chosen" : a.target === "skip" ? "Not imported" : n.account(a.target));
  const rows = keyedRows(x.accounts, y.accounts, bankName, target);
  if (x.cutover !== y.cutover) rows.push(row("Bank imports start", x.cutover || "", y.cutover || ""));
  if (!!x.skipPending !== !!y.skipPending) rows.push(row("Pending bank charges", x.skipPending ? "Skipped" : "Imported", y.skipPending ? "Skipped" : "Imported"));
  rows.push(...keyedRows(before?.csvMappings, after?.csvMappings, (id) => `CSV import columns for ${n.account(id)}`,
    (v) => (v ? Object.entries(v).map(([k, c]) => `${words(k)}: ${typeof c === "object" ? JSON.stringify(c) : c}`).join(", ") : "")));
  return rows;
}

/** Rows lined up across both cards: { label, before, after, kind: same | changed | added | removed }. */
export function detailRows(budget, before, after, kind = "") {
  const b = budget || {};
  const rows = [];
  if (Array.isArray(before?.shownAs) || Array.isArray(after?.shownAs)) {
    const o = before?.names || [], x = before?.shownAs || [], y = after?.shownAs || [];
    return [
      ...(o.length ? [{ label: "Payees", before: o.join("\n"), after: "", kind: "same", lines: { before: o, after: [] }, plain: true }] : []),
      { label: "Shown as", before: x.join("\n"), after: y.join("\n"), kind: "changed", lines: { before: x, after: y } },
    ];
  }
  if (Array.isArray(before?.names) || Array.isArray(after?.names)) {
    const x = before?.names || [], y = after?.names || [];
    return [{ label: "Payees", before: x.join("\n"), after: y.join("\n"), kind: "changed", lines: { before: x, after: y } }];
  }
  const what = kind || guessKind(after || before);
  if (what === "note") return keyedRows(before?.notes, after?.notes, (id) => `Note on ${namer(b).category(id)} (${month((after || before)?.month)})`, (v) => String(v || ""));
  if (what === "ledgerIncome") return keyedRows(before?.adjust, after?.adjust, (mk) => `Income adjustment for ${month(mk)}`, (v) => (v ? fmt(v) : ""));
  if (what === "assignmentCell" || what === "inflow") {
    const at = month(after?.month || before?.month);
    return [row(`${what === "inflow" ? "Income" : "Assigned"}${at ? ` for ${at}` : ""}`, fmt(before?.amount || 0), fmt(after?.amount || 0))];
  }
  const fields = (BY_KIND[what] || TX).filter(([k]) => !(k === "name" && what === "payee" && (before?.canonicalName || after?.canonicalName) && before?.name === after?.name));
  const tx = what === "transaction" && [before, after].some((o) => o && o.amount != null && o.date);
  const n = namer(b);
  const whole = !!(before && after);
  for (const [key, label, show, unset] of fields) {
    const flag = tx && (key === "cleared" || key === "reconciled");
    if (!(before && key in before) && !(after && key in after) && !flag) continue;
    const text = (o) => {
      if (!o) return "";
      let v = o[key];
      if (v === undefined && (whole || flag)) v = unset;
      if (v === undefined) return "";
      if (show && unset !== undefined) return show(v, n, b);
      return v == null || v === "" || v === false && show !== yes ? "" : show ? show(v, n, b) : String(v);
    };
    const x = text(before), y = text(after);
    // On a new or deleted item, an untouched default (no drawing, no goal) is noise.
    if (!whole && unset !== undefined && !flag && JSON.stringify((before || after)?.[key] ?? unset) === JSON.stringify(unset)) continue;
    if (!x && !y) continue;
    // Original payee and bank's name repeat the payee unless they differ from it.
    if ((key === "originalPayee" || key === "bankName") && x === y) continue;
    if (key === "originalPayee" && !whole && (before || after).payee === (before || after).originalPayee) continue;
    rows.push(row(label, x, y));
  }
  if (what === "budget") rows.push(...budgetRows(b, before, after));
  // The goal row already says it; its month-by-month list only matters when the goal shown didn't move.
  if (what === "category" && rows.some((r) => r.label === "Goal" && r.kind !== "same")) return rows.filter((r) => r.label !== "Goal by month");
  return rows;
}
