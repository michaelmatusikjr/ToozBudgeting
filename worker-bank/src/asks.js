// Hand-offs on the server.
import { HttpError } from "./http.js";
import { requireAction } from "./auth.js";
import { budgetRole } from "./roles.js";
import { notifyPerson } from "./notify.js";
import { householdPrefs } from "./pushprefs.js";

const parse = (s) => { try { return JSON.parse(s) || {}; } catch { return {}; } };

async function peopleOf(env, hid, budgetId) {
  const rows = (await env.DB.prepare(`SELECT m.user_id, m.role, m.display_name, u.name, u.email, a.role AS budget_role
      FROM memberships m JOIN users u ON u.id = m.user_id
      LEFT JOIN budget_access a ON a.household_id = m.household_id AND a.user_id = m.user_id AND a.budget_id = ?2
      WHERE m.household_id = ?1`).bind(hid, budgetId).all()).results || [];
  const out = new Map();
  for (const r of rows) {
    const role = budgetRole({ member: { role: r.role }, access: r.budget_role ? { [budgetId]: r.budget_role } : {} }, budgetId);
    if (role) out.set(r.user_id, { name: r.display_name || r.name || String(r.email || "").split("@")[0] || "Someone", role });
  }
  return out;
}

export async function askable(env, session, budgetId) {
  requireAction(session, "budget.read");
  if (!budgetRole(session, budgetId)) throw new HttpError(403, "You don’t have access to that budget");
  const people = await peopleOf(env, session.householdId, budgetId);
  people.delete(session.user.id);
  const subs = (await env.DB.prepare("SELECT DISTINCT user_id FROM push_subs WHERE household_id = ?").bind(session.householdId).all()).results || [];
  const on = new Set(subs.map((r) => r.user_id));
  const prefs = await householdPrefs(env, session.householdId);
  return { people: [...people].map(([userId, p]) => ({ userId, ...p, push: on.has(userId) && prefs.get(userId)?.asks !== false })) };
}

// A new ask must name someone who can open the budget; names come from the server. Returns the ids to refuse.
export async function checkNewAsks(env, session, records, previousById) {
  const refused = new Set();
  const byBudget = new Map();
  for (const r of records) {
    if (r.kind !== "ask" || r.deleted || previousById.has(r.id)) continue;
    const body = parse(r.body);
    if (!byBudget.has(r.budgetId)) byBudget.set(r.budgetId, await peopleOf(env, session.householdId, r.budgetId));
    const people = byBudget.get(r.budgetId);
    const to = people.get(body.to), from = people.get(session.user.id);
    if (!to || !from || body.from !== session.user.id) { refused.add(r.id); continue; }
    r.body = JSON.stringify({ ...body, fromName: from.name, toName: to.name });
    r.overridden = true;
  }
  return refused;
}

const OPEN_SQL = "SELECT body FROM records WHERE household_id = ? AND kind = 'ask' AND deleted = 0";

export async function askedTransactions(env, session) {
  const rows = (await env.DB.prepare(OPEN_SQL).bind(session.householdId).all()).results || [];
  return new Set(rows.map((r) => parse(r.body))
    .filter((a) => a.status === "open" && a.to === session.user.id && String(a.key).startsWith("tx:"))
    .map((a) => a.key));
}

const MESSAGES = {
  open: (a) => ({ to: a.to, title: `${a.fromName} needs your help`, body: a.note ? `${a.title}. “${a.note}”` : a.title }),
  done: (a) => ({ to: a.from, title: `${a.toName} took care of it`, body: a.title }),
  back: (a) => ({ to: a.from, title: `${a.toName} sent it back`, body: a.title }),
};

export async function notifyAsks(env, session, landed, previousById) {
  for (const r of landed) {
    if (r.kind !== "ask" || r.deleted) continue;
    const a = parse(r.body);
    const before = previousById.has(r.id) ? parse(previousById.get(r.id).body).status : null;
    if (a.status === before || !MESSAGES[a.status]) continue;
    const { to, title, body } = MESSAGES[a.status](a);
    if (to === session.user.id) continue;
    const hash = a.status === "open" ? `#ask/${encodeURIComponent(r.budgetId)}/${encodeURIComponent(a.key)}` : "#transactions";
    await notifyPerson(env, session.householdId, to, { type: "ask", tag: `ask:${a.id}`, title, body, hash });
  }
}
