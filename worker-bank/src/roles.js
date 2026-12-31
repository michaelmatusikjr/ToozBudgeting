/** Two layers: household owner or member, then per-budget owner or spender (no row = no access). Household owners own every budget. */
// Non-owner household people are stored as "member" (never shown); old "viewer" rows read as member.
export const ROLES = ["owner", "member", "viewer"];
export const BUDGET_ROLES = ["owner", "spender"];
/** Old stored rows: "member" was an owner under another name; "viewer" is retired and means no access. */
export function normalizeBudgetRole(r) {
  if (r === "owner" || r === "member") return "owner";
  if (r === "spender") return "spender";
  return null;
}

const HOUSEHOLD_ACTIONS = {
  owner: new Set(["household.read", "household.manage", "budget.read", "budget.write", "bank.view", "bank.apply", "bank.manage"]),
  member: new Set(["household.read", "budget.read", "budget.write", "bank.view", "bank.apply"]),
};

export const SYNC_KINDS = new Set([
  "budget", "account", "creditCard", "categoryGroup", "category", "transaction", "payee",
  "assignment", "assignmentCell", "inflow", "ledgerIncome", "note", "reminder", "ask", "place", "conflict",
]);

/** Fields on a budget header that only household Owners may change. The server keeps the stored value otherwise. */
export const OWNER_ONLY_BUDGET_FIELDS = ["bankLinks"];

function asSession(sessionOrMember) {
  if (sessionOrMember && sessionOrMember.member) return sessionOrMember;
  return { member: sessionOrMember || {}, access: sessionOrMember?.access || {} };
}

export function householdRole(sessionOrMember) {
  const member = asSession(sessionOrMember).member;
  const r = member.householdRole || member.role;
  if (r === "owner") return "owner";
  if (r) return "member";
  return null;
}

export function can(sessionOrMember, action) {
  const role = householdRole(sessionOrMember);
  return !!role && !!HOUSEHOLD_ACTIONS[role]?.has(action);
}

export function budgetRole(sessionOrMember, budgetId) {
  const session = asSession(sessionOrMember);
  if (householdRole(session) === "owner") return "owner";
  if (budgetId == null || budgetId === "") return null;
  const access = session.access || session.member.access || {};
  return normalizeBudgetRole(access[budgetId]);
}

function bodyOf(rec) {
  if (rec.bodyObj !== undefined) return rec.bodyObj;
  try { rec.bodyObj = typeof rec.body === "string" ? JSON.parse(rec.body) : rec.body; } catch { rec.bodyObj = null; }
  return rec.bodyObj;
}

export function recordBudgetId(rec) {
  const bid = rec.budgetId ?? rec.budget_id ?? null;
  if (bid != null && bid !== "") return bid;
  if (rec.kind === "budget") {
    const body = bodyOf(rec) || {};
    if (body.id) return body.id;
    const id = String(rec.id || "");
    if (id.startsWith("budget:")) return id.slice("budget:".length);
    return id || null;
  }
  return null;
}

/** rec: { id, kind, budgetId|budget_id, body (string or object), deleted } */
export function canReadRecord(sessionOrMember, rec) {
  return budgetRole(sessionOrMember, recordBudgetId(rec)) != null;
}

const meOf = (s) => s?.user?.id || s?.userId || null;

/** An ask belongs to the two people in it (and budget owners); who they are never changes. */
function canWriteAsk(sessionOrMember, role, rec, stored) {
  const me = meOf(sessionOrMember);
  const old = stored ? bodyOf({ body: stored.body }) || {} : null;
  if (rec.deleted) return role === "owner" || (!!me && old?.from === me);
  const next = bodyOf(rec) || {};
  if (!old) return !!me && next.from === me;
  if (next.from !== old.from || next.to !== old.to || next.key !== old.key) return false;
  return role === "owner" || me === old.from || me === old.to;
}

/** The same transaction with only its category set differently. */
function onlyCategory(rec, stored) {
  const rest = (b) => {
    const t = typeof b === "string" ? JSON.parse(b) : b;
    return JSON.stringify(Object.keys(t).filter((k) => k !== "categoryId" && k !== "categoryConfirmed").sort().map((k) => [k, t[k]]));
  };
  try { return !rec.deleted && !stored.deleted && rest(rec.body) === rest(stored.body); } catch { return false; }
}

/**
 * stored: the server's copy of the record (with created_by), or null when the push creates it.
 * asked: keys of the transactions this person has an open ask about.
 */
export function canWriteRecord(sessionOrMember, rec, stored = null, asked = null) {
  if (!SYNC_KINDS.has(rec.kind)) return false;
  const role = budgetRole(sessionOrMember, recordBudgetId(rec));
  if (rec.kind === "ask") return !!role && canWriteAsk(sessionOrMember, role, rec, stored);
  if (role === "spender") {
    const me = meOf(sessionOrMember);
    // A spender's change that waits for an owner: they may file it, not settle it.
    if (rec.kind === "conflict") return !stored;
    if (rec.kind === "transaction") return !stored || (!!me && stored.created_by === me) || (!!asked?.has(rec.id) && onlyCategory(rec, stored));
    if (rec.kind === "payee") return !stored;
    // A store location: add one, or change one they added.
    if (rec.kind === "place") return !stored || !!stored.deleted || (!!me && stored.created_by === me);
    return false;
  }
  if (role !== "owner") return false;
  return true;
}

/** Any household member may create a budget (D3, D4). */
export function canCreateBudget(sessionOrMember) {
  return householdRole(sessionOrMember) != null;
}

export function canEditBudget(sessionOrMember, budgetId) {
  const role = budgetRole(sessionOrMember, budgetId);
  return role === "owner";
}

/**
 * Bank inbox (D9): household Owners see every batch.
 * Unmapped (or empty) batches wait for a household Owner.
 * A batch that maps to one or more budgets goes only to people who can edit all of them.
 */
export function canTakeBankBatch(sessionOrMember, budgetIds, unmapped) {
  if (householdRole(sessionOrMember) === "owner") return true;
  if (unmapped || !budgetIds.length) return false;
  return budgetIds.every((id) => canEditBudget(sessionOrMember, id));
}


/** Legacy household-style role for old apps (WU-41 step 5). */
export function legacyRole(sessionOrMember) {
  const session = asSession(sessionOrMember);
  if (householdRole(session) === "owner") return "owner";
  return "member";
}
