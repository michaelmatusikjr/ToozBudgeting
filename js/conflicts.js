// Contradicting changes. Pure.
import { round2 } from "./util.js";
import { deviceOf, same, typedStamp } from "./syncjoin.js";
import { archiveAccount, archiveCategory, deleteCategory, deleteGroup, deleteTransactions, setAssigned, touch, ARCHIVE_RE } from "./conflictedits.js";

const FIELDS = {
  category: ["name", "goal", "goalHistory", "rollover", "rolloverMax", "archived", "groupId"],
  categoryGroup: ["name"], account: ["name", "archived"], creditCard: ["name", "archived"],
  transaction: ["amount", "date", "payee", "categoryId", "accountId", "splits", "type"],
};
const paired = (t) => t?.type === "transfer" || t?.type === "payment";
const differing = (kind, was, mine, theirs) => (FIELDS[kind] || []).filter((k) => !same(was?.[k], mine?.[k]) && !same(was?.[k], theirs?.[k]) && !same(mine?.[k], theirs?.[k]));

// Theirs synced first and stays; `mine` waits (null: this device deleted it). Null: no contradiction.
export function clashOf(local, r, device) {
  // The bank replacing its own pending line isn't a person disagreeing.
  if (!local?.dirty || deviceOf(r.dev) === device || local.op?.action === "bank-import") return null;
  if (r.kind === "transaction") {
    const was = local.base, mine = local.deleted ? null : local.body;
    if (!was || paired(was) || paired(mine) || paired(r.body)) return null;
    if (local.deleted) return !r.deleted && FIELDS.transaction.some((k) => !same(was[k], r.body?.[k])) ? { mine: null } : null;
    if (r.deleted) return FIELDS.transaction.some((k) => !same(was[k], mine[k])) ? { mine, gone: true } : null;
    const fields = differing("transaction", was, mine, r.body);
    return fields.length ? { mine, fields } : null;
  }
  if (local.deleted || r.deleted || !local.own?.length) return null;
  if (r.kind === "assignmentCell") {
    const typed = local.own.filter((e) => e.t > (local.sentT || 0));
    if (!typed.some((e) => e.set) || !typedStamp(r)) return null;
    const theirs = Number(r.body.amount) || 0, mine = Number(local.body.amount) || 0;
    return Math.abs(theirs - mine) > 0.005 && Math.abs(theirs - typed[0].from) > 0.005 ? { mine: local.body, fields: ["amount"] } : null;
  }
  if (!FIELDS[r.kind]) return null;
  const was = {};
  for (const e of local.own) if (e.t > (local.sentT || 0)) for (const [k, v] of e.c || []) if (!(k in was)) was[k] = v;
  const fields = differing(r.kind, { ...local.body, ...was }, local.body, r.body).filter((k) => k in was);
  return fields.length ? { mine: local.body, fields } : null;
}

export const conflictRecordId = (rid) => `conflict:${rid}`;

// ---------- deleted or archived while in use ----------

const refs = (kind, body) => {
  if (kind === "transaction") return [["category", body.categoryId], ...(body.splits || []).map((s) => ["category", s.categoryId]), ["account", body.accountId]];
  if (kind === "assignmentCell") return Math.abs(Number(body.amount) || 0) > 0.005 ? [["category", body.categoryId]] : [];
  if (kind === "category") return [["group", body.groupId]];
  return [];
};
const stampOf = (name) => { const m = /^\((\d{4})(\d\d)(\d\d)\) /.exec(name || ""); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };

// records include tombstones; pulled: ids that just arrived (none on a first download).
export function findStrays(records, mayFix, pulled = new Set()) {
  const out = new Map();
  const find = (type, id) => records.get(`${type}:${id}`) || (type === "account" ? records.get(`card:${id}`) : null);
  const bring = (record, body, how) => { if (!out.has(record.id)) out.set(record.id, { record, body, how }); };
  for (const r of records.values()) {
    if (r.deleted || !r.body || !mayFix(r.budgetId)) continue;
    for (const [type, id] of refs(r.kind, r.body)) {
      const to = id && find(type, id);
      if (!to?.body || records.get(`budget:${r.budgetId}`)?.deleted) continue;
      if (to.deleted) {
        bring(to, to.body, "delete");
        if (to.kind !== "creditCard" && to.kind !== "account") continue;
        for (const x of records.values()) {
          if (x.deleted && x.body && ((x.kind === "category" && x.body.creditCardId === id) || (x.kind === "transaction" && x.body.accountId === id && x.body.subtype === "starting_balance"))) bring(x, x.body, "with");
        }
        continue;
      }
      const since = to.body.archived && stampOf(to.body.name);
      if (!since || !(to.dirty ? pulled.has(r.id) && !r.dirty : r.dirty && pulled.has(to.id))) continue;
      const when = r.body.date || (r.body.month ? `${r.body.month}-31` : "");
      if (when >= since) bring(to, { ...to.body, archived: false, name: to.body.name.replace(ARCHIVE_RE, ""), groupId: to.body.previousGroupId || to.body.groupId }, "archive");
    }
  }
  return [...out.values()];
}

const listOf = { category: "categories", categoryGroup: "categoryGroups", account: "accounts", creditCard: "creditCards" };

/** The budget with the waiting change applied instead of what shows now. */
export function applyOther(budget, c) {
  if (c.type === "delete" || c.type === "archive") {
    if (c.kind === "categoryGroup") return deleteGroup(budget, c.target);
    if (c.kind === "account" || c.kind === "creditCard") {
      const item = budget[listOf[c.kind]].find((a) => a.id === c.target);
      return item && !item.archived ? archiveAccount(budget, c.target, c.kind === "creditCard") : budget;
    }
    if (c.type === "archive") return budget.categories.find((x) => x.id === c.target)?.archived ? budget : archiveCategory(budget, c.target);
    const drop = (id) => (id === c.target ? null : id);
    const transactions = budget.transactions.map((t) => (t.categoryId === c.target || t.splits?.some((s) => s.categoryId === c.target)
      ? { ...t, categoryId: drop(t.categoryId), ...(t.splits ? { splits: t.splits.map((s) => ({ ...s, categoryId: drop(s.categoryId) })) } : {}) } : t));
    return deleteCategory(touch(budget, { transactions }), c.target);
  }
  if (c.kind === "assignmentCell") return setAssigned(budget, c.mine.month, c.mine.categoryId, round2(c.mine.amount));
  if (c.kind === "transaction") {
    if (!c.mine) return deleteTransactions(budget, [c.target]);
    const has = budget.transactions.some((t) => t.id === c.target);
    const pick = Object.fromEntries((c.fields || []).map((k) => [k, c.mine[k]]));
    return touch(budget, { transactions: has ? budget.transactions.map((t) => (t.id === c.target ? { ...t, ...pick } : t)) : [...budget.transactions, c.mine] });
  }
  const key = listOf[c.kind];
  return touch(budget, { [key]: budget[key].map((x) => (x.id === c.target ? { ...x, ...Object.fromEntries((c.fields || []).map((k) => [k, c.mine[k]])) } : x)) });
}

export const settle = (budget, id, other) => {
  const c = (budget.conflicts || []).find((x) => x.id === id);
  if (!c) return budget;
  const next = other ? applyOther(budget, c) : budget;
  return touch(next, { conflicts: next.conflicts.filter((x) => x.id !== id) });
};
