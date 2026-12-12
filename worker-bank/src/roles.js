/**
 * Two-layer permissions.
 *
 * Household roles: owner or member.
 *   household.read  — everyone in the household
 *   household.manage, bank.manage — household Owners
 *
 * Budget roles (per person, per budget): owner, member, spender, viewer (View only), or no row (No access).
 *   A spender reads the budget and adds transactions (and new payees for them); they change or delete only
 *   transactions they created (records.created_by). Everything else they push is refused and the server copy returned.
 * Household Owners are Owner of every budget, even without a budget_access row (D2).
 *
 * The legacy `role` field returned to old apps is computed by legacyRole(): owner for household
 * Owners, viewer when every budget they can see is View only, otherwise member.
 */
// Household roles in use are owner and member. "viewer" remains assignable on
// invites and memberships until WU-43, and session loading treats it as a household member.
export const ROLES = ["owner", "member", "viewer"];
export const BUDGET_ROLES = ["owner", "member", "spender", "viewer"];

const HOUSEHOLD_ACTIONS = {
  owner: new Set(["household.read", "household.manage", "budget.read", "budget.write", "bank.view", "bank.apply", "bank.manage"]),
  member: new Set(["household.read", "budget.read", "budget.write", "bank.view", "bank.apply"]),
};

export const SYNC_KINDS = new Set([
  "budget", "account", "creditCard", "categoryGroup", "category", "transaction", "payee",
  "assignment", "assignmentCell", "inflow", "ledgerIncome", "note", "reminder",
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
  return access[budgetId] || null;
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

/** stored: the server's copy of the record (with created_by), or null when the push creates it. */
export function canWriteRecord(sessionOrMember, rec, stored = null) {
  if (!SYNC_KINDS.has(rec.kind)) return false;
  const role = budgetRole(sessionOrMember, recordBudgetId(rec));
  if (role === "spender") {
    const me = sessionOrMember?.user?.id || sessionOrMember?.userId || null;
    if (rec.kind === "transaction") return !stored || (!!me && stored.created_by === me);
    if (rec.kind === "payee") return !stored;
    return false;
  }
  if (role !== "owner" && role !== "member") return false;
  if (rec.kind === "budget" && rec.deleted) return role === "owner";
  return true;
}

/** Any household member may create a budget (D3, D4). */
export function canCreateBudget(sessionOrMember) {
  return householdRole(sessionOrMember) != null;
}

/** Edit = budget Owner or Member, not View only. */
export function canEditBudget(sessionOrMember, budgetId) {
  const role = budgetRole(sessionOrMember, budgetId);
  return role === "owner" || role === "member";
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
  const roles = Object.values(session.access || session.member.access || {});
  if (roles.length && roles.every((r) => r === "viewer")) return "viewer";
  return "member";
}
