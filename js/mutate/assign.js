// Budget mutations: assigning, moving money, goals funding, covering overspending and Auto-Assign.
import { prevMonth, round2, deepClone } from "../util.js";
import { available, readyToAssign, getGoalMetrics, globalFree, furthestMonth, inflowsOf } from "../calc.js";

export const stamp = () => new Date().toISOString();

export function touch(budget, patch) {
  return { ...budget, ...patch, t: Date.now() };
}

export function logMove(budget, entry) {
  const log = [...(budget.moneyMoveLog || []), { ...entry, ts: stamp() }];
  return log.slice(-200);
}

export function setAssigned(budget, month, catId, value) {
  const mb = deepClone(budget.monthlyBudgets || {});
  mb[month] = { ...(mb[month] || {}), [catId]: round2(value) };
  const prev = Number((budget.monthlyBudgets?.[month] || {})[catId] || 0);
  const delta = round2(value) - prev;
  const entry = delta !== 0 ? {
    type: "assign", month,
    entries: [{ from: delta < 0 ? catId : "rta", to: delta < 0 ? "rta" : catId, amount: Math.abs(delta) }],
  } : null;
  return touch(budget, {
    monthlyBudgets: mb,
    moneyMoveLog: entry ? logMove(budget, entry) : budget.moneyMoveLog,
  });
}

export function moveMoney(budget, month, fromId, toId, amount) {
  const n = round2(amount);
  if (!(n > 0) || fromId === toId) return budget;
  const mb = deepClone(budget.monthlyBudgets || {});
  const row = { ...(mb[month] || {}) };
  if (fromId) row[fromId] = round2((row[fromId] || 0) - n);
  if (toId) row[toId] = round2((row[toId] || 0) + n);
  mb[month] = row;
  return touch(budget, {
    monthlyBudgets: mb,
    moneyMoveLog: logMove(budget, { type: "move", month, entries: [{ from: fromId, to: toId, amount: n }] }),
  });
}

/**
 * Plan moving money into goals that are short: fill each target in order from the sources in order (Ready to
 * Assign is the source with id null). targets: [{ id, need }]; sources: [{ id, amount, keep }] (amount = what it
 * holds; keep = what must stay in it, so it gives at most amount - keep).
 * Returns { moves: [{ from, to, amount }], funded: { [targetId]: amount }, short }.
 */
export function planGoalFunding(targets, sources) {
  const left = sources.map((s) => ({ id: s.id ?? null, amount: round2(Math.max(0, (Number(s.amount) || 0) - Math.max(0, Number(s.keep) || 0))) }));
  const moves = [];
  const funded = {};
  let short = 0;
  for (const t of targets) {
    let need = round2(Math.max(0, Number(t.need) || 0));
    for (const src of left) {
      if (need < 0.005) break;
      if (src.amount < 0.005 || src.id === t.id) continue;
      const take = round2(Math.min(need, src.amount));
      moves.push({ from: src.id, to: t.id, amount: take });
      funded[t.id] = round2((funded[t.id] || 0) + take);
      src.amount = round2(src.amount - take);
      need = round2(need - take);
    }
    short = round2(short + need);
  }
  return { moves, funded, short };
}

/** Apply a goal-funding plan as one money move (one undo step, one History entry). */
export function fundGoals(budget, month, moves, type = "move") {
  const use = (moves || []).filter((m) => m.amount > 0.005 && m.to && m.from !== m.to);
  if (!use.length) return budget;
  const mb = deepClone(budget.monthlyBudgets || {});
  const row = { ...(mb[month] || {}) };
  for (const m of use) {
    if (m.from) row[m.from] = round2((row[m.from] || 0) - m.amount);
    row[m.to] = round2((row[m.to] || 0) + m.amount);
  }
  mb[month] = row;
  return touch(budget, {
    monthlyBudgets: mb,
    moneyMoveLog: logMove(budget, { type, month, entries: use.map((m) => ({ from: m.from || "rta", to: m.to, amount: round2(m.amount) })) }),
  });
}

export function coverOverspending(budget, month, sources) {
  let mb = deepClone(budget.monthlyBudgets || {});
  const entries = [];
  const over = (budget.categories || []).filter((c) => !c.archived && !c.creditCardId && available({ ...budget, monthlyBudgets: mb }, c.id, month, mb) < -0.005);
  for (const src of sources) {
    let left = round2(src.amount);
    for (const cat of over) {
      if (left < 0.005) break;
      const short = Math.abs(available({ ...budget, monthlyBudgets: mb }, cat.id, month, mb));
      if (short < 0.005) continue;
      const apply = round2(Math.min(left, short));
      const row = { ...(mb[month] || {}) };
      if (src.id !== "rta" && src.id) row[src.id] = round2((row[src.id] || 0) - apply);
      row[cat.id] = round2((row[cat.id] || 0) + apply);
      mb[month] = row;
      entries.push({ from: src.id, to: cat.id, amount: apply });
      left = round2(left - apply);
    }
  }
  return touch(budget, {
    monthlyBudgets: mb,
    moneyMoveLog: logMove(budget, { type: "cover", month, entries }),
  });
}

function unassignPriority(cat) {
  if (!cat.goal?.type) return 0;
  if (cat.goal.type === "savings") return 1;
  if (cat.goal.type === "date") return 2;
  return 3;
}

/** Plan to free `shortfall` from future months so the current assignment can land. */
export function planClawback(budget, month, catId, newVal) {
  const oldVal = Number((budget.monthlyBudgets?.[month] || {})[catId] || 0);
  const delta = newVal - oldVal;
  const free = globalFree(budget, month);
  if (delta <= 1e-6 || delta <= free + 1e-6) return { ok: true, direct: true };
  let remaining = delta - free;
  const plan = [];
  const working = deepClone(budget.monthlyBudgets || {});
  let currentFree = free;
  const far = furthestMonth(budget, month);
  let mk = far;
  while (mk > month && remaining > 1e-6) {
    const cats = (budget.categories || [])
      .filter((c) => !c.archived && ((working[mk] || {})[c.id] || 0) > 1e-6)
      .sort((a, b) => {
        const p = unassignPriority(a) - unassignPriority(b);
        if (p) return p;
        if (a.goal?.type === "date" && b.goal?.type === "date") return String(b.goal.targetDate || "").localeCompare(String(a.goal.targetDate || ""));
        return 0;
      });
    for (const c of cats) {
      if (remaining <= 1e-6) break;
      const before = working[mk][c.id];
      const take = Math.min(before, remaining);
      working[mk][c.id] = before - take;
      const newFree = readyToAssign({ ...budget, monthlyBudgets: working }, far, working, inflowsOf(budget));
      const gain = newFree - currentFree;
      if (gain <= 1e-6) { working[mk][c.id] = before; continue; }
      plan.push({ month: mk, categoryId: c.id, categoryName: c.name, amount: take });
      currentFree = newFree;
      remaining -= gain;
    }
    mk = prevMonth(mk);
  }
  if (remaining > 1e-6) return { ok: false, insufficient: true, shortfall: delta - free, available: (delta - free) - remaining };
  return { ok: true, plan, catId, newVal, shortfall: delta - free };
}

export function applyClawback(budget, month, plan, catId, newVal, shortfall) {
  const mb = deepClone(budget.monthlyBudgets || {});
  const entries = [];
  for (const step of plan) {
    mb[step.month] = mb[step.month] || {};
    mb[step.month][step.categoryId] = round2((mb[step.month][step.categoryId] || 0) - step.amount);
    entries.push({ type: "move", month: step.month, entries: [{ from: step.categoryId, to: "rta", amount: step.amount }] });
  }
  const old = Number((budget.monthlyBudgets?.[month] || {})[catId] || 0);
  const logged = round2(shortfall > 0.005 ? shortfall : (newVal - old));
  mb[month] = { ...(mb[month] || {}), [catId]: round2(newVal) };
  const log = [...(budget.moneyMoveLog || []), ...entries.map((e) => ({ ...e, ts: stamp() })), {
    type: "assign", month, ts: stamp(), entries: [{ from: "rta", to: catId, amount: logged }],
  }].slice(-200);
  return touch(budget, { monthlyBudgets: mb, moneyMoveLog: log });
}

export function computeMonthAssignments(budget, mk, mb, inf) {
  const budgetsForMonth = { ...(mb[mk] || {}) };
  let pool = readyToAssign(budget, mk, mb, inf);
  const assignments = [];
  if (pool <= 0.005) return { mb: { ...mb, [mk]: budgetsForMonth }, assignments, remaining: pool };
  const working = { ...mb, [mk]: budgetsForMonth };
  const assign = (catId, amt) => {
    budgetsForMonth[catId] = round2((budgetsForMonth[catId] || 0) + amt);
    working[mk] = budgetsForMonth;
    pool = round2(pool - amt);
    assignments.push({ categoryId: catId, amount: round2(amt) });
  };
  for (const cat of (budget.categories || []).filter((c) => c.goal?.type === "monthly" && !c.archived)) {
    if (pool <= 0.005) break;
    const avail = available(budget, cat.id, mk, working, inf);
    const m = getGoalMetrics(cat, avail, budgetsForMonth[cat.id] || 0, mk);
    if (!m) continue;
    const n = Math.max(0, m.target - (budgetsForMonth[cat.id] || 0));
    if (n > 0.005) assign(cat.id, Math.min(n, pool));
  }
  const dated = (budget.categories || [])
    .filter((c) => c.goal?.type === "date" && c.goal.targetDate && !c.archived)
    .sort((a, b) => a.goal.targetDate.localeCompare(b.goal.targetDate));
  for (const cat of dated) {
    if (pool <= 0.005) break;
    const avail = available(budget, cat.id, mk, working, inf);
    const m = getGoalMetrics(cat, avail, budgetsForMonth[cat.id] || 0, mk);
    if (!m || m.complete) continue;
    const n = Math.max(0, m.monthlyNeeded - (budgetsForMonth[cat.id] || 0));
    if (n > 0.005) assign(cat.id, Math.min(n, pool));
  }
  return { mb: { ...mb, [mk]: budgetsForMonth }, assignments, remaining: pool };
}

export function applyAssignments(budget, mk, amounts) {
  const row = { ...(budget.monthlyBudgets?.[mk] || {}) };
  const entries = [];
  for (const [catId, amt] of Object.entries(amounts)) {
    const n = round2(amt);
    if (n > 0) {
      row[catId] = round2((row[catId] || 0) + n);
      entries.push({ from: "rta", to: catId, amount: n });
    }
  }
  const mb = { ...(budget.monthlyBudgets || {}), [mk]: row };
  return touch(budget, {
    monthlyBudgets: mb,
    moneyMoveLog: entries.length ? logMove(budget, { type: "assign", month: mk, entries }) : budget.moneyMoveLog,
  });
}
