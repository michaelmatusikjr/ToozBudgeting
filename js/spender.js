// Spender limits.
import { askToMe, txKey, onlyCategoryChanged } from "./asks.js";

const roleOf = (account, budgetId) => {
  if (!account?.token) return null;
  if ((account.me?.householdRole || account.me?.role) === "owner") return "owner";
  return account.me?.access?.[budgetId] || null;
};

export const myUserId = (account) => (account?.token && account.me?.user?.id) || null;

export function spenderOwns(account, budgetId, tx) {
  if (roleOf(account, budgetId) !== "spender") return false;
  if (!tx || !tx.id || tx.draft) return true;
  const me = myUserId(account);
  return !!me && tx.addedBy === me;
}

/** A store location a Spender didn't add: the server refuses their changes to it. */
export const spotLocked = (account, budgetId, spot) => roleOf(account, budgetId) === "spender" && spot.by !== myUserId(account);

function stampSpots(prev = {}, next = {}, me) {
  let out = next;
  for (const [payee, spots] of Object.entries(next)) {
    const had = prev[payee] || [];
    const marked = spots.map((s) => (s[3] || had.some((h) => h[0] === s[0] && h[1] === s[1]) ? s : [s[0], s[1], s[2] || "", me]));
    if (marked.some((s, i) => s !== spots[i])) out = { ...out, [payee]: marked };
  }
  return out;
}

const SPENDER_KEYS = new Set(["transactions", "payees", "places", "pendingDuplicates", "asks", "t"]);

function stampNew(prevTxs, nextTxs, me) {
  const had = new Set((prevTxs || []).map((t) => t.id));
  let changed = false;
  const out = (nextTxs || []).map((t) => {
    if (had.has(t.id) || t.addedBy) return t;
    changed = true;
    return { ...t, addedBy: me };
  });
  return changed ? out : nextTxs;
}

function keepPayees(prev = [], next = []) {
  const before = new Map(prev.map((p) => [p.id, p]));
  const ids = new Set(next.map((p) => p.id));
  const out = [...next.map((p) => before.get(p.id) || p), ...prev.filter((p) => !ids.has(p.id))];
  return out.every((p, i) => p === next[i]) && out.length === next.length ? next : out;
}

function spenderProblem(prev, next, me) {
  for (const k of new Set([...Object.keys(prev), ...Object.keys(next)])) {
    if (!SPENDER_KEYS.has(k) && prev[k] !== next[k]) return "budget";
  }
  if (prev.transactions === next.transactions) return "";
  const before = new Map((prev.transactions || []).map((t) => [t.id, t]));
  const after = new Map((next.transactions || []).map((t) => [t.id, t]));
  for (const [id, t] of before) {
    const n = after.get(id);
    if (n === t) continue;
    if (t.addedBy !== me && !(askToMe(prev, txKey(id), me) && onlyCategoryChanged(t, n))) return "other";
  }
  return "";
}

/** Undo and Redo for a Spender: `now` with their own transactions as they were in `was`, or null when none differ. */
export function spenderBack(now, was, me) {
  const b = now.budgets.find((x) => x.id === now.activeBudgetId), w = was.budgets.find((x) => x.id === now.activeBudgetId);
  if (!me || !b || !w) return null;
  const then = new Map(w.transactions.map((t) => [t.id, t])), here = new Set(b.transactions.map((t) => t.id));
  const mine = (t) => t.addedBy === me;
  const kept = b.transactions.filter((t) => !mine(t) || then.has(t.id))
    .map((t) => (mine(t) && JSON.stringify(then.get(t.id)) !== JSON.stringify(t) ? then.get(t.id) : t));
  const back = w.transactions.filter((t) => mine(t) && !here.has(t.id));
  if (!back.length && kept.length === b.transactions.length && kept.every((t, i) => t === b.transactions[i])) return null;
  return { ...now, budgets: now.budgets.map((x) => (x === b ? { ...b, transactions: [...kept, ...back] } : x)) };
}

const NOT_SPENDER = (name) => `As a Spender in ${name}, you can add transactions. Ask a budget owner to change anything else.`;

// Returns { next } with new transactions stamped addedBy, or { refused }.
export function checkCommit(account, prevState, nextState) {
  if (!nextState?.budgets || nextState.budgets === prevState?.budgets) return { next: nextState };
  const me = myUserId(account);
  if (!me) return { next: nextState };
  const prevById = new Map((prevState?.budgets || []).map((b) => [b.id, b]));
  const nextIds = new Set(nextState.budgets.map((b) => b.id));
  for (const p of prevById.values()) {
    const role = nextIds.has(p.id) ? null : roleOf(account, p.id);
    if (role === "spender") return { refused: NOT_SPENDER(p.name) };
  }
  let budgets = nextState.budgets;
  const put = (i, b) => { if (budgets === nextState.budgets) budgets = [...budgets]; budgets[i] = b; };
  for (let i = 0; i < budgets.length; i++) {
    const b = budgets[i];
    const p = prevById.get(b.id);
    if (p === b) continue;
    const role = p ? roleOf(account, b.id) : null;
    if (role === "spender") {
      const why = spenderProblem(p, b, me);
      if (why === "budget") return { refused: NOT_SPENDER(b.name) };
      if (why === "other") return { refused: "As a Spender, you can change only the transactions you added. Ask a budget owner to change this one." };
      // Existing payees and the duplicate check (budget header) are owner-only on the server.
      const payees = keepPayees(p.payees, b.payees);
      if (payees !== b.payees || b.pendingDuplicates !== p.pendingDuplicates) put(i, { ...b, payees, pendingDuplicates: p.pendingDuplicates });
      if (b.places && b.places !== p.places) {
        const places = stampSpots(p.places, b.places, me);
        if (places !== b.places) put(i, { ...budgets[i], places });
      }
    }
    const cur = budgets[i];
    const txs = stampNew(p?.transactions, cur.transactions, me);
    if (txs !== cur.transactions) put(i, { ...cur, transactions: txs });
  }
  return { next: budgets === nextState.budgets ? nextState : { ...nextState, budgets } };
}

