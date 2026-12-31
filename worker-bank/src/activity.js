/**
 * Activity log: one row per real change that landed on a push (WU-44).
 * Denied, invalid, and losing records are never logged.
 */
import { now, HttpError } from "./http.js";
import { bankRows } from "./activity-bank.js";
import { recordBudgetId, budgetRole, householdRole } from "./roles.js";

export const ACTIVITY_KEEP_DAYS = 30;

const OP_ACTION = {
  categorize: "categorized", categorized: "categorized",
  approve: "categorized", approved: "categorized",
  assign: "assigned", assigned: "assigned",
  move: "money-moved", "money-moved": "money-moved",
  cover: "overspending-covered", "overspending-covered": "overspending-covered",
  "auto-assign": "auto-assigned", "auto-assigned": "auto-assigned",
  "free-up": "freed-from-future", "freed-from-future": "freed-from-future",
  reconcile: "reconciled", reconciled: "reconciled",
  unreconcile: "unreconciled", unreconciled: "unreconciled",
  transfer: "transfer-edited", "transfer-added": "transfer-added", "transfer-edited": "transfer-edited",
  goal: "goal-changed", "goal-edit": "goal-changed", "goal-changed": "goal-changed",
  "bank-import": "bank-import",
  "transaction-added": "transaction-added", "transaction-edited": "transaction-edited", "transaction-deleted": "transaction-deleted",
  "account-added": "account-added", "account-renamed": "account-renamed", "account-archived": "account-archived", "account-deleted": "account-deleted",
  "card-added": "card-added", "card-renamed": "card-renamed", "card-archived": "card-archived", "card-deleted": "card-deleted",
  "category-added": "category-added", "category-renamed": "category-renamed", "category-archived": "category-archived", "category-deleted": "category-deleted",
  "group-added": "group-added", "group-renamed": "group-renamed", "group-archived": "group-archived", "group-deleted": "group-deleted",
  "note-changed": "note-changed",
};

export function cleanOp(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw.id || "").slice(0, 80);
  const action = String(raw.action || "").slice(0, 80);
  const label = String(raw.label || "").slice(0, 200);
  if (!id && !action && !label) return null;
  return raw.undo ? { id, action, label, undo: true } : { id, action, label };
}

function parseBody(raw) {
  if (raw == null) return null;
  if (typeof raw === "object") return raw;
  try { return JSON.parse(raw); } catch { return null; }
}

function eq(a, b) {
  if (a === b) return true;
  if (a == null && b == null) return true;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
}

function changedFields(prev, next) {
  const a = prev && typeof prev === "object" ? prev : {};
  const b = next && typeof next === "object" ? next : {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const before = {}, after = {};
  for (const k of keys) {
    if (eq(a[k], b[k])) continue;
    before[k] = a[k] === undefined ? null : a[k];
    after[k] = b[k] === undefined ? null : b[k];
  }
  return { before, after };
}

function money(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "";
  const sign = v < 0 ? "-" : "";
  return `${sign}$${Math.abs(v).toFixed(2)}`;
}

function isTransfer(body) {
  return !!body && (body.type === "transfer" || body.transferAccountId || body.transferLinkId || body.transferId);
}

function newMoveEntries(prevBody, nextBody) {
  const a = prevBody?.moneyMoveLog || [];
  const b = nextBody?.moneyMoveLog || [];
  const oldTs = new Set(a.map((e) => e && e.ts).filter(Boolean));
  const oldJson = new Set(a.map((e) => JSON.stringify(e)));
  return b.filter((e) => {
    if (e?.ts && oldTs.has(e.ts)) return false;
    if (oldJson.has(JSON.stringify(e))) return false;
    return true;
  });
}

function moveAction(entry, opAction) {
  if (opAction && OP_ACTION[opAction]) return OP_ACTION[opAction];
  const type = entry?.type;
  if (type === "cover") return "overspending-covered";
  if (type === "cover-future") return "freed-from-future";
  if (type === "assign") return "assigned";
  if (type === "move") {
    const toRta = (entry.entries || []).every((x) => x.to === "rta");
    if (toRta && (entry.entries || []).length) return "freed-from-future";
    return "money-moved";
  }
  return "money-moved";
}

function entityVerb(kind, prev, next, deleted) {
  const prefix = kind === "creditCard" ? "card" : kind === "categoryGroup" ? "group" : kind;
  if (deleted && !prev?.deleted) return `${prefix}-deleted`;
  if (!prev || prev.deleted) return `${prefix}-added`;
  if (!!next.archived && !prev.body?.archived) return `${prefix}-archived`;
  if ((next.name || "") !== (prev.body?.name || "")) return `${prefix}-renamed`;
  return null;
}

const NOUN = { payee: "payee", account: "account", creditCard: "card", categoryGroup: "group", category: "category", reminder: "reminder" };
const PAST = { added: "Added", renamed: "Renamed", archived: "Archived", deleted: "Deleted", edited: "Edited" };

/** "Added the payee McDonald's": names the thing, since the log must say exactly what changed. */
function named(kind, verb, prev, next) {
  const noun = NOUN[kind] || kind;
  const name = (next || prev)?.name || (next || prev)?.payee || "";
  if (!name) return `${PAST[verb]} a ${noun}`;
  if (verb === "renamed" && prev?.name && next?.name) return `Renamed the ${noun} ${prev.name} to ${next.name}`;
  return `${PAST[verb]} the ${noun} ${name}`;
}

// A month marker has nothing in it: its amounts are their own records.
const BOOKKEEPING = new Set(["assignment"]);

/** A budget header rewritten with nothing a person could see: the move log trimmed or marked, bank account names refreshed. */
function quietBudget(prev, next) {
  const seen = (b) => {
    const { moneyMoveLog, bankLinks, updatedAt, t, ...rest } = b || {};
    const links = bankLinks || {};
    return JSON.stringify([rest, links.cutover, !!links.skipPending, Object.entries(links.accounts || {}).map(([k, a]) => [k, a.target || ""]).sort()]);
  };
  return seen(prev) === seen(next);
}

function describeRecord(rec, prevRow) {
  if (BOOKKEEPING.has(rec.kind)) return null;
  const prevDeleted = !!(prevRow && prevRow.deleted);
  const existed = !!prevRow && !prevDeleted;
  const prevBody = existed ? parseBody(prevRow.body) : null;
  const nextBody = rec.deleted ? null : parseBody(rec.body);
  const bid = recordBudgetId(rec) || prevRow?.budget_id || null;
  const base = {
    budgetId: bid,
    clientT: rec.t,
    targetKind: rec.kind,
    targetId: (nextBody && nextBody.id) || (prevBody && prevBody.id) || rec.id,
    categoryId: nextBody?.categoryId || prevBody?.categoryId || null,
    accountId: nextBody?.accountId || prevBody?.accountId || null,
    amount: nextBody?.amount ?? prevBody?.amount ?? null,
    before: null,
    after: null,
    action: null,
    wording: null,
  };
  const diff = changedFields(prevBody, nextBody || {});
  if (rec.kind === "transaction") {
    if (rec.deleted) {
      return { ...base, action: isTransfer(prevBody) ? "transfer-deleted" : "transaction-deleted", wording: isTransfer(prevBody) ? "Deleted a transfer" : `Deleted a transaction${prevBody?.payee ? " for " + prevBody.payee : ""}`, before: prevBody, after: null, amount: prevBody?.amount ?? null };
    }
    if (!existed) {
      const tr = isTransfer(nextBody);
      return {
        ...base, action: tr ? "transfer-added" : "transaction-added",
        wording: tr ? `Added a transfer of ${money(nextBody?.amount)}` : `Added a transaction${nextBody?.payee ? " for " + nextBody.payee : ""}`,
        after: nextBody, before: null,
      };
    }
    const pieces = [];
    if (!eq(prevBody?.categoryId, nextBody?.categoryId)) {
      pieces.push({
        ...base, action: "categorized",
        wording: `Categorized${nextBody?.payee ? " " + nextBody.payee : ""}`,
        categoryId: nextBody?.categoryId || null,
        before: { categoryId: prevBody?.categoryId ?? null },
        after: { categoryId: nextBody?.categoryId ?? null },
      });
    }
    // Picking the suggested category is a move from no category to that one.
    if (!pieces.length && prevBody?.categoryConfirmed === false && nextBody?.categoryConfirmed === true) {
      pieces.push({
        ...base, action: "categorized",
        wording: `Categorized${nextBody?.payee ? " " + nextBody.payee : ""}`,
        categoryId: nextBody?.categoryId || null,
        before: { categoryId: null, categoryConfirmed: false },
        after: { categoryId: nextBody?.categoryId ?? null, categoryConfirmed: true },
      });
    }
    if (!!prevBody?.reconciled !== !!nextBody?.reconciled) {
      const on = !!nextBody?.reconciled;
      pieces.push({ ...base, action: on ? "reconciled" : "unreconciled", wording: on ? "Reconciled a transaction" : "Unreconciled a transaction", before: { reconciled: !!prevBody?.reconciled }, after: { reconciled: on } });
    }
    if (!!prevBody?.cleared !== !!nextBody?.cleared) {
      const on = !!nextBody?.cleared;
      pieces.push({ ...base, action: on ? "cleared" : "uncleared", wording: on ? "Cleared a transaction" : "Uncleared a transaction", before: { cleared: !!prevBody?.cleared }, after: { cleared: on } });
    }
    // Full before/after bodies, so the app can show the transaction as it looked and mark what changed.
    const whole = (p) => ({ ...p, before: { ...prevBody, ...p.before }, after: { ...nextBody, ...p.after } });
    if (pieces.length) return pieces.map(whole);
    const tr = isTransfer(nextBody) || isTransfer(prevBody);
    const who = nextBody?.payee ? ` for ${nextBody.payee}` : "";
    return whole({
      ...base, action: tr ? "transfer-edited" : "transaction-edited",
      wording: tr ? "Edited a transfer" : `Edited a transaction${who}`,
    });
  }
  if (rec.kind === "assignmentCell") {
    const prevAmt = Number(prevBody?.amount || 0);
    const nextAmt = rec.deleted ? 0 : Number(nextBody?.amount || 0);
    const delta = nextAmt - prevAmt;
    if (Math.abs(delta) < 0.0005 && existed) return null;
    return {
      ...base,
      action: "assigned",
      wording: `Assigned ${money(nextAmt)}`,
      categoryId: nextBody?.categoryId || prevBody?.categoryId || null,
      amount: nextAmt,
      before: existed ? { amount: prevAmt, month: prevBody?.month } : null,
      after: rec.deleted ? null : { amount: nextAmt, month: nextBody?.month, categoryId: nextBody?.categoryId },
    };
  }
  if (rec.kind === "category") {
    if (existed && !rec.deleted && !eq(prevBody?.goal, nextBody?.goal)) {
      // Whole bodies: the same save can also change the name, drawing or note.
      return { ...base, action: "goal-changed", wording: "Changed a goal", before: { goal: null, ...prevBody }, after: { goal: null, ...nextBody } };
    }
    const verb = entityVerb("category", existed ? { deleted: false, body: prevBody } : null, nextBody || {}, rec.deleted);
    if (verb) {
      const word = named("category", verb.split("-")[1], prevBody, nextBody);
      return { ...base, action: verb, wording: word, before: prevBody, after: nextBody, targetId: (nextBody || prevBody)?.id || rec.id };
    }
  }
  if (rec.kind === "account" || rec.kind === "creditCard" || rec.kind === "categoryGroup") {
    const kind = rec.kind;
    const verb = entityVerb(kind, existed ? { deleted: false, body: prevBody } : null, nextBody || {}, rec.deleted);
    if (verb) {
      return { ...base, action: verb, wording: named(kind, verb.split("-")[1], prevBody, nextBody), before: prevBody, after: nextBody };
    }
  }
  if (rec.kind === "note") {
    return { ...base, action: "note-changed", wording: "Changed a note", before: prevBody, after: nextBody };
  }
  if (rec.kind === "budget") {
    const entries = newMoveEntries(prevBody, nextBody);
    if (entries.length) {
      return entries.map((entry) => {
        const amt = (entry.entries || []).reduce((s, x) => s + Number(x.amount || 0), 0);
        const action = moveAction(entry, null);
        const wording = {
          "money-moved": `Moved ${money(amt)}`,
          "overspending-covered": `Covered overspending (${money(amt)})`,
          "assigned": `Assigned ${money(amt)}`,
          "auto-assigned": `Auto-assigned ${money(amt)}`,
          "freed-from-future": `Freed ${money(amt)} from future months`,
        }[action] || `Moved ${money(amt)}`;
        return {
          ...base, action, wording, amount: amt,
          categoryId: entry.entries?.[0]?.to || entry.entries?.[0]?.from || null,
          before: null, after: entry,
        };
      });
    }
  }
  if (rec.kind === "budget" && existed && !rec.deleted && quietBudget(prevBody, nextBody)) return null;
  if (rec.kind === "ledgerIncome" && eq(prevBody?.adjust || {}, nextBody?.adjust || {})) return null;
  if (!existed && !rec.deleted) {
    return { ...base, action: `${rec.kind}-added`, wording: named(rec.kind, "added", null, nextBody), after: nextBody, before: null };
  }
  if (rec.deleted) {
    return { ...base, action: `${rec.kind}-deleted`, wording: named(rec.kind, "deleted", prevBody, null), before: prevBody, after: null };
  }
  if (Object.keys(diff.before).some((k) => k !== "updatedAt" && k !== "t")) {
    return { ...base, action: `${rec.kind}-edited`, wording: named(rec.kind, "edited", prevBody, nextBody), before: prevBody, after: nextBody };
  }
  return null;
}

function flatten(pieces) {
  return pieces.flatMap((p) => (Array.isArray(p) ? p : [p])).filter(Boolean);
}

function labelMatches(label, pieces) {
  if (!label) return false;
  const dollars = [...String(label).matchAll(/\$\s*(-?\d[\d,]*\.?\d*)/g)].map((m) => Number(m[1].replace(/,/g, "")));
  if (!dollars.length) return true;
  const amounts = pieces.map((p) => Number(p.amount)).filter((n) => Number.isFinite(n));
  return dollars.every((d) => amounts.some((a) => Math.abs(Math.abs(a) - Math.abs(d)) < 0.005));
}

function sourceOf(rec, op, budgetId) {
  if (String(budgetId || rec.budgetId || "").startsWith("test-")) return "test";
  if (op && (op.action === "bank-import" || OP_ACTION[op.action] === "bank-import")) return "bank";
  return "app";
}

const ALSO_MAX = 60;
const NAMING = ["id", "name", "canonicalName", "payee", "amount", "date", "month", "categoryId", "accountId", "transferAccountId", "type", "archived"];

/** The other items one save changed, kept inside the entry so each can be shown: what names it, plus what differs. */
function alsoChanged(pieces, primary) {
  const seen = new Set([`${primary.targetKind}:${primary.targetId}`]);
  const out = [];
  for (const p of pieces) {
    const key = `${p.targetKind}:${p.targetId}`;
    if (seen.has(key) || (!p.before && !p.after) || out.length >= ALSO_MAX) continue;
    seen.add(key);
    const keys = new Set([...NAMING, ...(p.before && p.after ? Object.keys(changedFields(p.before, p.after).before) : [])]);
    const trim = (body) => body && Object.fromEntries([...keys].filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));
    out.push({ kind: p.targetKind, id: p.targetId, before: trim(p.before), after: trim(p.after) });
  }
  return out;
}

function stored(body, also) {
  if (body == null) return null;
  return JSON.stringify(also.length ? { ...body, _also: also } : body);
}

export function buildEvents({ session, landed, previousById }) {
  const groups = new Map();
  let solo = 0;
  for (const rec of landed) {
    const key = rec.op?.id ? `op:${rec.op.id}` : `solo:${solo++}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(rec);
  }
  const events = [];
  const at = now();
  const device = session.deviceName || "Device";
  const sessionUser = session.user?.id || null;
  for (const recs of groups.values()) {
    const op = recs.find((r) => r.op)?.op || null;
    if (op?.undo) continue; // Undo removes the original entry (see insertActivity); it is not an action of its own.
    let pieces = flatten(recs.map((r) => describeRecord(r, previousById.get(r.id) || null)));
    // A money move already lists each category and amount.
    if (pieces.some((p) => Array.isArray(p.after?.entries))) pieces = pieces.filter((p) => p.targetKind !== "assignmentCell");
    if (!pieces.length) continue;
    const wanted = op?.action ? OP_ACTION[op.action] : null;
    // Categorizing or approving is about the purchase, even when payee records were saved with it.
    const purchase = wanted === "categorized" && pieces.find((p) => p.targetKind === "transaction" && p.action === wanted);
    const primary = purchase || combineMoves(detailFirst(pieces));
    const src = sourceOf(recs[0], op, primary.budgetId);
    let finalAction = primary.action;
    if (src === "bank" || wanted === "bank-import") finalAction = "bank-import";
    else if (wanted && (pieces.some((p) => p.action === wanted) || (moneyActions(wanted) && pieces.some((p) => moneyActions(p.action))))) finalAction = wanted;
    let label;
    if (src === "bank") label = `🏦 Bank sync (applied on ${device})`;
    else if (op?.label && labelMatches(op.label, pieces)) label = op.label;
    else if (primary.summary) label = primary.wording;
    else label = pieces.length === 1 ? primary.wording : (pieces.map((p) => p.wording).join("; ") || primary.wording);
    const also = src === "bank" || Array.isArray(primary.after?.entries) || primary.summary || primary.action === "payee-renamed" ? [] : alsoChanged(pieces, primary);
    events.push({
      household_id: session.householdId,
      budget_id: primary.budgetId,
      at,
      client_t: Math.max(...recs.map((r) => r.t || 0)),
      user_id: src === "bank" ? null : sessionUser, // A bank sync belongs to no person.
      device,
      source: src,
      action: finalAction,
      op_id: op?.id || null,
      label,
      target_kind: primary.targetKind,
      target_id: primary.targetId,
      category_id: primary.categoryId,
      account_id: primary.accountId,
      amount: primary.amount,
      before: src === "bank" ? null : stored(primary.before, primary.after == null ? also : []),
      after: src === "bank" ? JSON.stringify(bankRows(pieces)) : stored(primary.after, also),
      // Other transactions this one event changed (a bank sync, a multi-select edit): indexed in activity_targets
      // so each transaction's own history (View details) finds it.
      extra_targets: [...new Set(pieces.filter((p) => p.targetKind === "transaction" && p.targetId).map((p) => String(p.targetId)))]
        .filter((id) => id !== String(primary.targetId)),
    });
  }
  return events;
}

/**
 * The entry's details come from the first piece, so lead with one that has both a before and an after. A payee
 * rename also retires the old payee record: show "old name → new name", not a lone deletion.
 */
export function detailFirst(pieces) {
  if (pieces.some((p) => Array.isArray(p.after?.entries))) return pieces;
  const gone = pieces.find((p) => p.targetKind === "payee" && p.before && !p.after);
  const nowName = pieces.find((p) => p.targetKind === "payee" && p.after?.name)?.after.name
    || pieces.find((p) => p.targetKind === "transaction" && p.after?.payee)?.after.payee;
  const oldName = gone?.before?.name;
  if (oldName && nowName && oldName !== nowName) {
    return [{ ...gone, action: "payee-renamed", wording: `Renamed the payee ${oldName} to ${nowName}`, before: { name: oldName }, after: { name: nowName } }, ...pieces];
  }
  const edited = pieces.filter((p) => p.targetKind === "payee" && p.before && p.after);
  if (edited.length > 1) {
    const uniq = (list) => [...new Set(list.filter(Boolean))];
    const shown = (b) => b.canonicalName || b.name || "";
    const lead = { ...edited[0], action: "payee-edited", summary: true, wording: `Edited ${edited.length} payees`,
      before: { names: edited.map((p) => p.before.name || shown(p.before)), shownAs: uniq(edited.map((p) => shown(p.before))) },
      after: { shownAs: uniq(edited.map((p) => shown(p.after))) } };
    return [lead, ...pieces];
  }
  // Adding, deleting, archiving or renaming a thing leads over the amounts that moved with it.
  const main = pieces.findIndex((p) => /^(category|account|card|group|budget)-(added|deleted|archived|renamed)$/.test(p.action));
  if (main >= 0) return [pieces[main], ...pieces.filter((_, i) => i !== main)];
  const both = pieces.findIndex((p) => p.before && p.after);
  return both > 0 ? [pieces[both], ...pieces.filter((_, i) => i !== both)] : pieces;
}

/**
 * One push can log several money-move lines (cover across months, Auto-Assign): the event keeps every row in
 * `after` so the app can expand it into each category, month and amount.
 */
export function combineMoves(pieces) {
  const moves = pieces.filter((p) => Array.isArray(p.after?.entries));
  if (moves.length < 2 || moves[0] !== pieces[0]) return pieces[0];
  const month = moves[0].after.month;
  const entries = moves.flatMap((p) => p.after.entries.map((r) => (p.after.month === month ? r
    : { ...r, fromMonth: r.fromMonth || p.after.month, toMonth: r.toMonth || p.after.month })));
  const amount = Math.round(entries.reduce((s, r) => s + Number(r.amount || 0), 0) * 100) / 100;
  return { ...pieces[0], amount, after: { type: moves[0].after.type, month, entries } };
}

function moneyActions(a) {
  return a === "money-moved" || a === "assigned" || a === "overspending-covered" || a === "auto-assigned" || a === "freed-from-future";
}
function relatedAction(got, wanted) {
  if (got === wanted) return true;
  if (moneyActions(got) && moneyActions(wanted)) return true;
  if (got.startsWith("transfer") && wanted.startsWith("transfer")) return true;
  return false;
}

export async function insertActivity(env, session, landed, previousById) {
  const undone = [...new Set(landed.filter((r) => r.op?.undo && r.op.id).map((r) => r.op.id))];
  for (const opId of undone) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM activity_targets WHERE household_id = ? AND event_id IN (SELECT id FROM activity WHERE household_id = ? AND op_id = ?)").bind(session.householdId, session.householdId, opId),
      env.DB.prepare("DELETE FROM activity WHERE household_id = ? AND op_id = ?").bind(session.householdId, opId),
    ]);
  }
  const events = buildEvents({ session, landed, previousById });
  if (!events.length) return 0;
  const stmts = [];
  for (const e of events) {
    stmts.push(env.DB.prepare(
      `INSERT INTO activity (household_id, budget_id, at, client_t, user_id, device, source, action, op_id, label, target_kind, target_id, category_id, account_id, amount, before, after)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      e.household_id, e.budget_id, e.at, e.client_t, e.user_id, e.device, e.source, e.action, e.op_id, e.label,
      e.target_kind, e.target_id, e.category_id, e.account_id, e.amount, e.before, e.after,
    ));
    // The batch is one transaction, so the newest activity id is the row just inserted.
    if (e.extra_targets?.length) {
      stmts.push(env.DB.prepare(
        "INSERT INTO activity_targets (household_id, budget_id, target_id, event_id) SELECT ?, ?, value, (SELECT MAX(id) FROM activity) FROM json_each(?)"
      ).bind(e.household_id, e.budget_id, JSON.stringify(e.extra_targets)));
    }
  }
  await env.DB.batch(stmts);
  return events.length;
}

/** D8: after 30 days, drop a deleted budget's activity, access rows, then the deleted_budgets row. */
export async function purgeDeletedBudgets(env, asOf = now()) {
  const cutoff = asOf - ACTIVITY_KEEP_DAYS * 86400000;
  const rows = (await env.DB.prepare("SELECT household_id, budget_id FROM deleted_budgets WHERE deleted_at < ?").bind(cutoff).all()).results || [];
  if (!rows.length) return 0;
  const stmts = [];
  for (const r of rows) {
    for (const table of ["activity", "activity_targets", "activity_seen", "budget_access", "deleted_budgets"]) {
      stmts.push(env.DB.prepare(`DELETE FROM ${table} WHERE household_id = ? AND budget_id = ?`).bind(r.household_id, r.budget_id));
    }
  }
  await env.DB.batch(stmts);
  return rows.length;
}

function notFound() {
  return new HttpError(404, "Not found", { code: "NOT_FOUND" });
}

function budgetKey(id) {
  return String(id || "");
}

/** Live or deleted-within-30-days budget the person may export (budget Owner or household Owner). */
export async function activityScope(env, session, budgetId) {
  const hid = session.householdId;
  const key = budgetKey(budgetId);
  if (!key) throw notFound();
  const live = await env.DB.prepare(
    "SELECT id, budget_id, body FROM records WHERE household_id = ? AND kind = 'budget' AND deleted = 0 AND (id = ? OR budget_id = ? OR id = ?)"
  ).bind(hid, key, key, "budget:" + key).first();
  const deleted = await env.DB.prepare(
    "SELECT * FROM deleted_budgets WHERE household_id = ? AND (budget_id = ? OR budget_id = ?)"
  ).bind(hid, key, key.replace(/^budget:/, "")).first();
  const id = (live && (live.budget_id || (String(live.id).startsWith("budget:") ? live.id.slice(7) : live.id)))
    || deleted?.budget_id
    || key.replace(/^budget:/, "");
  if (!live && !deleted) throw notFound();
  if (householdRole(session) !== "owner" && budgetRole(session, id) !== "owner") throw notFound();
  let name = id;
  if (live) {
    try { name = JSON.parse(live.body || "null")?.name || name; } catch { /* keep */ }
  } else if (deleted?.name) name = deleted.name;
  return { id, name, deleted: !!deleted, deletedAt: deleted?.deleted_at || null };
}

function parseTime(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  if (Number.isFinite(n) && n > 0) return n;
  const d = Date.parse(String(v));
  return Number.isFinite(d) ? d : null;
}

async function personNames(env, householdId) {
  const rows = (await env.DB.prepare(
    `SELECT u.id, COALESCE(m.display_name, u.name, u.email) AS name
     FROM users u LEFT JOIN memberships m ON m.user_id = u.id AND m.household_id = ?`
  ).bind(householdId).all()).results || [];
  return Object.fromEntries(rows.map((r) => [r.id, r.name]));
}

export async function listActivity(env, url, session, budgetId, { asCsv = false } = {}) {
  const scope = await activityScope(env, session, budgetId);
  const q = url.searchParams;
  const action = String(q.get("action") || "").trim();
  const user = String(q.get("user") || "").trim();
  const category = String(q.get("category") || "").trim();
  const account = String(q.get("account") || "").trim();
  const target = String(q.get("target") || "").trim();
  const from = parseTime(q.get("from"));
  const to = parseTime(q.get("to"));
  const before = q.get("before");
  const cap = asCsv ? 10000 : 100;
  const limit = Math.max(1, Math.min(cap, Number(q.get("limit") || cap) || cap));

  const where = ["household_id = ?", "budget_id = ?"];
  const args = [session.householdId, scope.id];
  // Entries saved before approvals were recorded as categorizing.
  if (action === "categorized") where.push("action IN ('categorized', 'approved')");
  else if (action) { where.push("action = ?"); args.push(action); }
  if (user === "bank") where.push("source = 'bank'");
  else if (user) { where.push("user_id = ? AND source != 'bank'"); args.push(user); }
  if (category) { where.push("category_id = ?"); args.push(category); }
  if (account) { where.push("account_id = ?"); args.push(account); }
  if (target) {
    where.push("(target_id = ? OR id IN (SELECT event_id FROM activity_targets WHERE household_id = ? AND budget_id = ? AND target_id = ?))");
    args.push(target, session.householdId, scope.id, target);
  }
  if (from != null) { where.push("at >= ?"); args.push(from); }
  if (to != null) { where.push("at <= ?"); args.push(to); }
  if (before) {
    const cur = await env.DB.prepare("SELECT id, at FROM activity WHERE household_id = ? AND budget_id = ? AND id = ?")
      .bind(session.householdId, scope.id, Number(before)).first();
    if (cur) {
      where.push("(at < ? OR (at = ? AND id < ?))");
      args.push(cur.at, cur.at, cur.id);
    }
  }
  const sql = `SELECT * FROM activity WHERE ${where.join(" AND ")} ORDER BY at DESC, id DESC LIMIT ?`;
  args.push(limit + 1);
  const raw = (await env.DB.prepare(sql).bind(...args).all()).results || [];
  const more = raw.length > limit;
  const page = more ? raw.slice(0, limit) : raw;
  const names = await personNames(env, session.householdId);
  const events = page.map((r) => ({
    id: r.id,
    at: r.at,
    clientT: r.client_t,
    userId: r.user_id,
    person: r.source === "bank" ? "Bank sync" : (names[r.user_id] || r.user_id),
    action: r.action,
    label: r.label,
    targetKind: r.target_kind,
    targetId: r.target_id,
    categoryId: r.category_id,
    accountId: r.account_id,
    amount: r.amount,
    before: r.before,
    after: r.after,
    device: r.device,
    source: r.source,
    opId: r.op_id,
  }));
  return { budget: { id: scope.id, name: scope.name, deleted: scope.deleted }, events, more, next: more ? String(page[page.length - 1].id) : null };
}

/** One CSV cell. Text that a spreadsheet would run as a formula gets a leading ', but plain numbers (-12.50) stay numbers. */
export function csvCell(v) {
  let s = v == null ? "" : String(v);
  const numeric = typeof v === "number" || /^-?\d+(\.\d+)?$/.test(s);
  if (!numeric && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

function isoOffset(at) {
  return new Date(Number(at) || 0).toISOString();
}

export async function activityCsv(env, url, session, budgetId) {
  const data = await listActivity(env, url, session, budgetId, { asCsv: true });
  const header = ["Date/time", "Person", "Action", "Target", "Category", "Account", "Amount", "Before", "After", "Device", "Source"];
  const lines = [header.map(csvCell).join(",")];
  for (const e of data.events) {
    lines.push([
      isoOffset(e.at),
      e.person,
      e.action,
      e.targetId,
      e.categoryId,
      e.accountId,
      e.amount,
      e.before,
      e.after,
      e.device,
      e.source,
    ].map(csvCell).join(","));
  }
  const safe = String(data.budget.name || data.budget.id).replace(/[^\w.-]+/g, "-").slice(0, 40);
  return { body: lines.join("\r\n") + "\r\n", filename: `${safe}-activity.csv` };
}

export async function listDeletedBudgets(env, session) {
  const hid = session.householdId;
  const rows = (await env.DB.prepare(
    "SELECT budget_id, name, deleted_at, deleted_by FROM deleted_budgets WHERE household_id = ? ORDER BY deleted_at DESC"
  ).bind(hid).all()).results || [];
  const mine = householdRole(session) === "owner"
    ? rows
    : rows.filter((r) => budgetRole(session, r.budget_id) === "owner");
  return {
    budgets: mine.map((r) => ({
      id: r.budget_id,
      name: r.name,
      deletedAt: r.deleted_at,
      deletedBy: r.deleted_by,
      daysLeft: Math.max(0, Math.ceil((r.deleted_at + ACTIVITY_KEEP_DAYS * 86400000 - now()) / 86400000)),
    })),
  };
}
