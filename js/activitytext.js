// Activity entry text.
import { fmt } from "./util.js";
import { namer } from "./txInfo.js";
import { friendlyDate } from "./friendly.js";
import { parse, positionOnly, detailRows, asSeen } from "./activitydiff.js";
import { moveEntryOf, moveRows, moveLabel } from "./movelog.js";
import { bankRowsOf, bankShown } from "./activitybank.js";

const NOUN = { transaction: "transaction", category: "category", account: "account", creditCard: "card", categoryGroup: "group", payee: "payee", budget: "budget", reminder: "reminder", note: "note" };
const ITEMS = { category: "categories", account: "accounts", creditCard: "creditCards", categoryGroup: "categoryGroups", transaction: "transactions", payee: "payees" };
// Stored labels that already say more than the one saved item can.
const KEEP = /^(Reconciled .|Deleted \d+ |Renamed the payee |Added a transfer of .+ from |Edited \d+ payees|Deleted the budget |Added the budget )/;
// Stored labels for bookkeeping rows that sat beside a real change.
const NOISE = /^Added a assignment$|^(Added|Edited) a ledgerIncome$/;

const nameIn = (o) => o?.canonicalName || o?.name || o?.payee || "";

function findItem(budget, kind, id) {
  return (budget?.[ITEMS[kind]] || []).find((x) => String(x.id) === String(id));
}

/** "the category Nails", "the transaction Kroger ($5.00, Dec 3)". */
function thing(budget, kind, id, before, after, categoryId) {
  if (kind === "assignmentCell") return namer(budget).category(after?.categoryId || categoryId) || "a category";
  if (kind === "note") return "category notes";
  const now = findItem(budget, kind, id);
  const saved = before || after;
  if (kind === "transaction") {
    const o = { ...now, ...saved };
    const extra = [o.amount != null ? fmt(Math.abs(o.amount)) : "", o.date ? friendlyDate(o.date) : ""].filter(Boolean).join(", ");
    const tr = o.type === "transfer" || o.transferAccountId;
    const n = namer(budget);
    const who = tr ? `${n.account(o.accountId)} ↔ ${n.account(o.transferAccountId)}` : o.payee || o.originalPayee || "";
    return `the ${tr ? "transfer" : "transaction"}${who ? ` ${who}` : ""}${extra ? ` (${extra})` : ""}`;
  }
  const name = nameIn(saved) || nameIn(now);
  return `the ${NOUN[kind] || "item"}${name ? ` ${name}` : ""}`;
}

const short = (s) => (!s ? "none" : s.length > 40 ? `${s.slice(0, 38)}…` : s);
const phrase = (r) => `${r.label[0].toLowerCase()}${r.label.slice(1)} ${short(r.before)} → ${short(r.after)}`;

/** One saved change as { text, rows, visible }. */
function one(budget, { kind, id, before, after, categoryId }) {
  // Older approvals saved only the flag: the category then comes from the entry itself, when it has one.
  if (before?.categoryConfirmed === false && after?.categoryConfirmed === true && !before.categoryId && !after.categoryId && categoryId) after = { ...after, categoryId };
  before = asSeen(before); after = asSeen(after);
  const rows = detailRows(budget, before, after, kind);
  const what = thing(budget, kind, id, before, after, categoryId);
  if (before && after) {
    if (positionOnly(before, after)) return { rows, what, visible: true, text: `Moved ${what} in the list` };
    const changed = rows.filter((r) => r.kind !== "same");
    if (!changed.length) return { rows, what, visible: false, text: `Saved ${what} with no visible change` };
    if (kind === "category" || kind === "account" || kind === "creditCard") {
      if (!before.archived && after.archived) return { rows, what, visible: true, text: `Archived ${thing(budget, kind, id, before, null)}` };
      if (before.archived && !after.archived) return { rows, what, visible: true, text: `Restored ${what}` };
    }
    const more = changed.length > 3 ? `, +${changed.length - 3} more` : "";
    return { rows, what, visible: true, text: `Changed ${what}: ${changed.slice(0, 3).map(phrase).join(", ")}${more}` };
  }
  const o = after || before;
  const extra = kind === "transaction" && o?.categoryId ? ` in ${namer(budget).category(o.categoryId)}` : "";
  const amount = kind === "assignmentCell" ? ` (${fmt(o?.amount || 0)})` : "";
  return { rows, what, visible: !!o, text: `${after ? "Added" : "Deleted"} ${kind === "assignmentCell" ? "money assigned to " : ""}${what}${extra}${amount}` };
}

function moveText(budget, entry) {
  const rows = moveRows(budget, entry);
  const total = fmt(rows.reduce((s, r) => s + r.amount, 0));
  const same = (k) => (rows.every((r) => r[k] === rows[0][k]) ? rows[0][k] : `${rows.length} categories`);
  const verb = entry.type === "assign" && rows[0].to === "Ready to Assign" ? "Took back" : moveLabel(entry.type);
  return `${verb}: ${total} from ${same("from")} to ${same("to")}`;
}

// The stored label also names the device that applied the sync; nobody needs to read that.
function bankText(ev) {
  if (!bankRowsOf(ev)) return { text: `🏦 Bank sync: which transactions wasn’t saved`, hidden: false };
  const rows = bankShown(ev);
  const count = (k, word) => { const n = rows.filter((r) => r.k === k).length; return n ? `${n} ${word}` : ""; };
  const names = [...new Set(rows.map((r) => r.p).filter(Boolean))];
  const who = names.length ? ` (${names.slice(0, 2).join(", ")}${names.length > 2 ? `, +${names.length - 2}` : ""})` : "";
  return { text: `🏦 Bank sync: ${[count("added", "new"), count("updated", "updated"), count("removed", "removed")].filter(Boolean).join(", ")}${who}`, hidden: !rows.length };
}

/**
 * { text, hidden, changes: [{ text, rows, before, after }], incomplete }.
 * focus: transaction ids, to lead with the change to one of them (View details).
 */
export function describeEvent(ev, budget = {}, { focus = [] } = {}) {
  const label = String(ev.label || ev.action || "Made a change").replace(/\bApproved a category\b/g, "Set a category").replace(/(^|; )Approved /g, "$1Categorized ");
  if (ev.source === "bank") return { ...bankText(ev), changes: [], incomplete: false };
  let before = parse(ev.before), after = parse(ev.after);
  const also = (after || before)?._also || [];
  const strip = (o) => { if (!o) return o; const { _also, ...rest } = o; return rest; };
  before = strip(before); after = strip(after);
  const parts = [...new Set(label.split("; "))].filter((p) => !NOISE.test(p));
  const move = moveEntryOf(after);
  if (move) return { text: moveText(budget, move), hidden: false, changes: [], incomplete: false };
  const kind = ev.targetKind || "";
  // Payee records saved along with a purchase's category must not replace what the person did.
  if (kind === "payee" && /^(categorized|approved)$/.test(ev.action) && parts.length) return { text: parts.join("; "), hidden: false, changes: [], incomplete: false };
  if (kind === "assignment" || !parts.length) return { text: label, hidden: true, changes: [], incomplete: false };
  if (!before && !after) return { text: parts.join("; "), hidden: false, changes: [], incomplete: true };
  const all = [{ kind, id: ev.targetId, before, after, categoryId: ev.categoryId }, ...also.map((p) => ({ kind: p.kind, id: p.id, before: p.before, after: p.after }))]
    .map((p) => ({ ...p, ...one(budget, p) }));
  const shown = all.filter((c) => c.visible);
  const unsaved = !shown.length && all.length === 1 && before?.categoryConfirmed === false && after?.categoryConfirmed === true;
  if (unsaved) return { text: "Set a category (which one wasn’t saved)", hidden: false, changes: [], incomplete: false };
  const lead = shown.find((c) => focus.includes(String(c.id))) || shown[0];
  // Entries saved before 2.9.1 kept one item's detail even when several changed.
  const incomplete = !also.length && parts.length > 1;
  const others = incomplete ? parts.length - 1 : Math.max(0, shown.length - 1);
  if (!lead) return { text: parts.join("; "), hidden: !incomplete, changes: [], incomplete };
  const kept = KEEP.test(parts[0]) || (positionOnly(before, after) && /^(Moved|Reordered) /.test(parts[0]));
  const reorder = /^Edited the (category|group) /.test(label) && positionOnly(before, after) && parts.length > 1;
  const text = reorder ? `Reordered ${kind === "categoryGroup" ? "groups" : "categories"}`
    : kept ? parts[0]
      : `${lead.text}${others && !focus.length ? ` · and ${others} more ${others === 1 ? "change" : "changes"}` : ""}`;
  return { text, hidden: false, changes: shown, incomplete };
}

const HEAD = { added: "added it", changed: "changed it", deleted: "deleted it" };

/** { head, lines }: the headline after the person's name, and one line per field. ids: the transaction and its transfer partner. */
export function historyText(ev, budget, ids) {
  const d = describeEvent(ev, budget, { focus: ids });
  const c = d.changes.find((x) => ids.includes(String(x.id)));
  if (!c) return { head: "", lines: [d.text] };
  const kind = c.before && c.after ? "changed" : c.after ? "added" : "deleted";
  const lines = kind === "changed"
    ? c.rows.filter((r) => r.kind !== "same").map((r) => `${r.label}: ${r.before || "none"} → ${r.after || "none"}`)
    : c.rows.filter((r) => (r.after || r.before) && (r.after || r.before) !== "No").map((r) => `${r.label}: ${r.after || r.before}`);
  const dated = lines.map((l) => l.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (day) => friendlyDate(day)));
  return dated.length ? { head: HEAD[kind], lines: dated } : { head: "", lines: [d.text] };
}
