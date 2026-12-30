// Budget mutations: categories, notes, payees, groups.
import { uid, toTitleCase, round2, deepClone, monthKey } from "../util.js";
import { available, effectiveRollover, rolloverLimit } from "../calc.js";
import { ensurePayee, prunePayees, originalsForCanonical, displayName, canonicalNames, isAccountPayee } from "../payees.js";
import { touch } from "./assign.js";
import { ARCHIVE_RE, dateStamp, uniqueName } from "./accounts.js";

export function addCategory(budget, { name, groupId, icon, rollover, rolloverMax }) {
  const titled = toTitleCase(name.trim());
  if (!titled || !groupId) return { budget, error: "Name and group are required." };
  if ((budget.categories || []).some((c) => c.name.toLowerCase() === titled.toLowerCase())) {
    return { budget, error: `A category named "${titled}" already exists.` };
  }
  const roll = rollover === "return" || rollover === "max" ? rollover : "rollover";
  const cat = {
    id: uid(), groupId, name: titled, rollover: roll, archived: false,
    rolloverMax: roll === "max" ? round2(rolloverMax || 0) : 0,
    sort: nextSort(budget.categories),
    ...(icon ? { icon } : {}),
  };
  return { budget: touch(budget, { categories: [...budget.categories, cat] }), cat };
}

/** What happens to leftover money from month `from` on. Earlier months keep their rule and their limit. */
export function rolloverFrom(cat, from, next, goal) {
  const was = effectiveRollover(cat, from), limit = rolloverLimit(cat, from);
  const type = next.rollover || was;
  const kept = { rollover: cat.rollover || "rollover", rolloverChanges: cat.rolloverChanges || [], rolloverMax: cat.rolloverMax || 0 };
  const max = type === "max" ? Math.max(next.rolloverMax ?? limit, goal?.type === "savings" ? goal.target || 0 : 0) : 0;
  if (goal?.type === "date" || (type === was && (type !== "max" || max === limit))) return kept;
  // Every rule carries its own limit from here on ("" is from the start). `rolloverMax` is the newest, for versions before 2.58.2.
  const rest = kept.rolloverChanges.filter((c) => c.month !== from).map((c) => (c.type === "max" && c.max === undefined ? { ...c, max: kept.rolloverMax } : c));
  if (kept.rollover === "max" && !rest.some((c) => !c.month)) rest.unshift({ month: "", type: "max", max: kept.rolloverMax });
  return { ...kept, rolloverChanges: [...rest, { month: from, type, ...(type === "max" ? { max } : {}) }], rolloverMax: type === "max" ? max : kept.rolloverMax };
}

/** A card's payment category stays as long as the card does: card purchases and payments go through it. */
export function cardKeeps(budget, cat) {
  const card = cat?.creditCardId && (budget.creditCards || []).find((c) => c.id === cat.creditCardId);
  return card ? { archive: !card.archived, delete: true } : {};
}

/** What a category still holds this month and in every later one, by month. */
function heldAhead(budget, catId) {
  const today = monthKey();
  const later = Object.keys(budget.monthlyBudgets || {}).filter((mk) => mk > today && budget.monthlyBudgets[mk][catId]);
  let trial = budget;
  const out = {};
  for (const mk of [today, ...later.sort()]) {
    const n = round2(available(trial, catId, mk));
    if (n < 0.005) continue;
    out[mk] = n;
    const mb = trial.monthlyBudgets || {};
    trial = { ...trial, monthlyBudgets: { ...mb, [mk]: { ...mb[mk], [catId]: round2((mb[mk]?.[catId] || 0) - n) } } };
  }
  return out;
}

/** What archiving a category gives back to Ready to Assign. */
export const archiveFrees = (budget, catId) => round2(Object.values(heldAhead(budget, catId)).reduce((n, v) => n + v, 0));

export function archiveCategory(budget, catId) {
  const cat = budget.categories.find((c) => c.id === catId);
  if (!cat || (!cat.archived && cardKeeps(budget, cat).archive)) return budget;
  if (!cat.archived) {
    let groups = budget.categoryGroups;
    let uc = groups.find((g) => g.name === "Uncategorized");
    if (!uc) { uc = { id: uid(), name: "Uncategorized", sort: nextSort(groups) }; groups = [...groups, uc]; }
    const base = `(${dateStamp()}) ${cat.name}`;
    const name = uniqueName(base, budget.categories.filter((c) => c.id !== cat.id).map((c) => c.name));
    const mb = deepClone(budget.monthlyBudgets || {});
    for (const [mk, n] of Object.entries(heldAhead(budget, cat.id))) {
      mb[mk] = mb[mk] || {};
      mb[mk][cat.id] = round2((mb[mk][cat.id] || 0) - n);
    }
    return touch(budget, {
      categoryGroups: groups,
      monthlyBudgets: mb,
      categories: budget.categories.map((c) => c.id === cat.id ? { ...c, archived: true, name, previousGroupId: c.groupId, groupId: uc.id } : c),
    });
  }
  const stripped = cat.name.replace(ARCHIVE_RE, "");
  const name = uniqueName(stripped, budget.categories.filter((c) => c.id !== cat.id).map((c) => c.name));
  const groupId = budget.categoryGroups.some((g) => g.id === cat.previousGroupId) ? cat.previousGroupId : cat.groupId;
  return touch(budget, { categories: budget.categories.map((c) => c.id === cat.id ? { ...c, archived: false, name, groupId } : c) });
}

export function deleteCategory(budget, catId) {
  const used = (budget.transactions || []).some((tx) => tx.categoryId === catId || tx.splits?.some((sp) => sp.categoryId === catId));
  if (used || cardKeeps(budget, budget.categories.find((c) => c.id === catId)).delete) return budget;
  const mb = deepClone(budget.monthlyBudgets || {});
  for (const mk of Object.keys(mb)) delete mb[mk][catId];
  return touch(budget, { categories: budget.categories.filter((c) => c.id !== catId), monthlyBudgets: mb });
}

export function setMonthNote(budget, month, catId, text) {
  const notes = deepClone(budget.categoryNotes || {});
  notes[month] = { ...(notes[month] || {}) };
  const t = (text || "").trim();
  if (t) notes[month][catId] = t;
  else delete notes[month][catId];
  return touch(budget, { categoryNotes: notes });
}

export function setCanonical(budget, originalNames, canonicalName) {
  const name = canonicalName.trim();
  if (!name) return budget;
  let payees = [...(budget.payees || [])];
  for (const n of originalNames) payees = ensurePayee(payees, n);
  payees = payees.map((p) => originalNames.includes(p.name) ? { ...p, canonicalName: name } : p);
  return touch(budget, { payees: prunePayees(payees, budget.transactions) });
}

/** Every transaction shown as `oldName` shows `newName` instead; bank names stay as they came so imports still match. */
export function renamePayee(budget, oldName, newName) {
  if (!oldName || !newName?.trim() || oldName === newName.trim()) return budget;
  return setCanonical(budget, originalsForCanonical(budget, oldName), newName);
}

/**
 * An edited bank transaction keeps its bank-side name (and bank fields, which an edit drops) as its original payee,
 * and the new name becomes the merge name. If the original name were replaced, no transaction would use it and the
 * merge record would be pruned.
 */
export function renameBankPayee(budget, txId, before, newName) {
  const keep = before.originalPayee || before.payee;
  const shownBefore = displayName(budget, keep);
  const bank = {};
  for (const k of ["bankId", "bankAccountId", "bankPending", "bankName", "bankPfc", "merged"]) if (before[k] !== undefined) bank[k] = before[k];
  const transactions = (budget.transactions || []).map((t) => t.id === txId ? { ...t, ...bank, payee: keep, originalPayee: keep } : t);
  const b = { ...budget, transactions };
  return setCanonical(b, originalsForCanonical(b, shownBefore), newName);
}

/** A payee with no purchase yet. A name already on the list, in any case, is reused; `name` is how it is shown. */
export function addPayee(budget, typed) {
  const titled = toTitleCase(String(typed || "").trim());
  if (!titled) return { budget, error: "Type the store's name." };
  if (isAccountPayee(budget, titled)) return { budget, error: `"${titled}" is one of your accounts.` };
  const lower = titled.toLowerCase();
  const known = canonicalNames(budget).find((n) => n.toLowerCase() === lower);
  if (known) return { budget, name: known };
  const record = { id: uid(), name: titled, canonicalName: titled, suggestedCategoryId: "", added: true };
  // A leftover record under this name (renamed away since) would swallow the new one.
  const others = (budget.payees || []).filter((p) => p.name !== titled);
  return { budget: touch(budget, { payees: [...others, record] }), name: titled };
}

/** Only for a payee no transaction uses. */
export function removePayee(budget, name) {
  return touch(budget, { payees: (budget.payees || []).filter((p) => displayName(budget, p.name) !== name) });
}

export function unmergeOriginal(budget, originalName) {
  let payees = ensurePayee(budget.payees || [], originalName);
  payees = payees.map((p) => p.name === originalName ? { ...p, canonicalName: p.name } : p);
  return touch(budget, { payees: prunePayees(payees, budget.transactions) });
}

export function unmergeAll(budget) {
  const payees = (budget.payees || []).map((p) => ({ ...p, canonicalName: p.name }));
  return touch(budget, { payees: prunePayees(payees, budget.transactions) });
}

export function setPayeeCategory(budget, canonical, categoryId) {
  const originals = originalsForCanonical(budget, canonical);
  let payees = [...(budget.payees || [])];
  for (const name of originals) {
    const existing = payees.find((p) => p.name === name);
    if (existing) {
      payees = payees.map((p) => p.name === name ? { ...p, suggestedCategoryId: categoryId } : p);
    } else {
      payees.push({ id: uid(), name, canonicalName: canonical, suggestedCategoryId: categoryId });
    }
  }
  return touch(budget, { payees });
}

export function rejectMerge(budget, names) {
  const list = [...names].filter(Boolean);
  const rejected = [...(budget.rejectedMerges || [])];
  const add = (key) => { if (key && !rejected.includes(key)) rejected.push(key); };
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) add([list[i], list[j]].sort().join("|||"));
  }
  return touch(budget, { rejectedMerges: rejected });
}

export const DEFAULT_GROUPS = [
  { id: "grp-bills", name: "Monthly Bills" },
  { id: "grp-everyday", name: "Everyday Expenses" },
  { id: "grp-savings", name: "Savings Goals" },
];

export const DEFAULT_CATS = [
  { id: "cat-rent", groupId: "grp-bills", name: "Rent / Mortgage", rollover: "rollover" },
  { id: "cat-electric", groupId: "grp-bills", name: "Electric", rollover: "rollover" },
  { id: "cat-internet", groupId: "grp-bills", name: "Internet", rollover: "rollover" },
  { id: "cat-groc", groupId: "grp-everyday", name: "Groceries", rollover: "rollover" },
  { id: "cat-dining", groupId: "grp-everyday", name: "Dining Out", rollover: "rollover" },
  { id: "cat-gas", groupId: "grp-everyday", name: "Gas", rollover: "rollover" },
  { id: "cat-emerg", groupId: "grp-savings", name: "Emergency Fund", rollover: "rollover" },
  { id: "cat-vac", groupId: "grp-savings", name: "Vacation", rollover: "rollover" },
];

export function clearPayeeCategories(budget) {
  return touch(budget, {
    payees: (budget.payees || []).map((p) => ({ ...p, suggestedCategoryId: "" })),
  });
}

export function confirmCategories(budget, ids) {
  const set = new Set(ids);
  return touch(budget, {
    transactions: (budget.transactions || []).map((t) => set.has(t.id) ? { ...t, categoryConfirmed: true } : t),
  });
}

function moveInList(list, index, dir) {
  const j = index + dir;
  if (index < 0 || j < 0 || j >= list.length) return list;
  const next = list.slice();
  const [item] = next.splice(index, 1);
  next.splice(j, 0, item);
  return next;
}

function bySort(a, b) {
  const as = Number.isFinite(a.sort) ? a.sort : 0;
  const bs = Number.isFinite(b.sort) ? b.sort : 0;
  if (as !== bs) return as - bs;
  return String(a.id || "").localeCompare(String(b.id || ""));
}

function reindexSort(list) {
  return list.map((item, i) => ({ ...item, sort: i }));
}

function nextSort(list) {
  return (list || []).reduce((m, x) => Math.max(m, Number.isFinite(x.sort) ? x.sort : -1), -1) + 1;
}

export function reindexIfNeeded(list) {
  let max = list.reduce((m, x) => Math.max(m, Number.isFinite(x.sort) ? x.sort : -1), -1);
  const filled = list.map((item) => {
    if (Number.isFinite(item.sort)) return item;
    max += 1;
    return { ...item, sort: max };
  });
  return filled.sort(bySort);
}

export function setTransactionsCleared(budget, ids, cleared) {
  const set = new Set(ids);
  const on = !!cleared;
  return touch(budget, {
    transactions: (budget.transactions || []).map((t) => {
      if (!set.has(t.id) || t.subtype === "starting_balance") return t;
      return { ...t, cleared: on };
    }),
  });
}

export function placeGroup(budget, id, beforeGroupId) {
  const groups = [...(budget.categoryGroups || [])].sort(bySort);
  const idx = groups.findIndex((g) => g.id === id);
  if (idx < 0 || beforeGroupId === id) return budget;
  const [g] = groups.splice(idx, 1);
  if (beforeGroupId) {
    const newIdx = groups.findIndex((gg) => gg.id === beforeGroupId);
    groups.splice(newIdx < 0 ? groups.length : newIdx, 0, g);
  } else {
    groups.push(g);
  }
  return touch(budget, { categoryGroups: reindexSort(groups) });
}

export function placeCategory(budget, id, targetGroupId, beforeCatId) {
  const cats = [...(budget.categories || [])].sort(bySort);
  const cat = cats.find((c) => c.id === id);
  if (!cat || beforeCatId === id) return budget;
  const others = cats.filter((c) => c.id !== id);
  const updated = { ...cat, groupId: targetGroupId };
  let newArr = [];
  if (beforeCatId) {
    others.forEach((c) => { if (c.id === beforeCatId) newArr.push(updated); newArr.push(c); });
    if (!newArr.includes(updated)) newArr.push(updated);
  } else {
    const groupCats = others.filter((c) => c.groupId === targetGroupId);
    const lastId = groupCats[groupCats.length - 1]?.id;
    if (lastId) others.forEach((c) => { newArr.push(c); if (c.id === lastId) newArr.push(updated); });
    else newArr = [...others, updated];
  }
  return touch(budget, { categories: reindexSort(newArr) });
}

/** The order and grouping of every category and group, for Cancel on Edit categories. */
export function orderSnapshot(budget) {
  return {
    groups: (budget.categoryGroups || []).map((g) => ({ id: g.id, sort: g.sort })),
    categories: (budget.categories || []).map((c) => ({ id: c.id, sort: c.sort, groupId: c.groupId })),
  };
}

/** Puts that order back. Anything added since goes to the end; returns the same budget if nothing moved. */
export function restoreOrder(budget, snap) {
  let changed = false;
  const back = (list = [], saved) => {
    const was = new Map(saved.map((x) => [x.id, x]));
    let end = Math.max(-1, ...saved.map((x) => x.sort || 0));
    return [...list].sort(bySort).map((item) => {
      const old = was.get(item.id);
      const next = old ? { ...item, ...old } : { ...item, sort: ++end };
      if (old && (next.sort !== item.sort || next.groupId !== item.groupId)) changed = true;
      return next;
    });
  };
  const categoryGroups = back(budget.categoryGroups, snap.groups);
  const categories = back(budget.categories, snap.categories);
  return changed ? touch(budget, { categoryGroups, categories }) : budget;
}

export function addGroup(budget, name) {
  const titled = toTitleCase((name || "").trim());
  if (!titled) return budget;
  if ((budget.categoryGroups || []).some((g) => g.name.toLowerCase() === titled.toLowerCase())) return budget;
  return touch(budget, { categoryGroups: [...(budget.categoryGroups || []), { id: uid(), name: titled, sort: nextSort(budget.categoryGroups) }] });
}

export function renameGroup(budget, id, name) {
  const titled = toTitleCase((name || "").trim());
  if (!titled) return budget;
  if ((budget.categoryGroups || []).some((g) => g.id !== id && g.name.toLowerCase() === titled.toLowerCase())) return budget;
  return touch(budget, { categoryGroups: budget.categoryGroups.map((g) => g.id === id ? { ...g, name: titled } : g) });
}

export function deleteGroup(budget, id) {
  const group = (budget.categoryGroups || []).find((g) => g.id === id);
  if (!group || group.name === "Credit Card Payments" || group.name === "Uncategorized") return budget;
  let groups = budget.categoryGroups.filter((g) => g.id !== id);
  let uc = groups.find((g) => g.name === "Uncategorized");
  if (!uc) { uc = { id: uid(), name: "Uncategorized", sort: nextSort(groups) }; groups = [...groups, uc]; }
  return touch(budget, {
    categoryGroups: groups,
    categories: (budget.categories || []).map((c) => c.groupId === id ? { ...c, groupId: uc.id } : c),
  });
}

export function moveGroup(budget, id, dir) {
  const groups = [...(budget.categoryGroups || [])].sort(bySort);
  const i = groups.findIndex((g) => g.id === id);
  const next = moveInList(groups, i, dir);
  if (next === groups) return budget;
  return touch(budget, { categoryGroups: reindexSort(next) });
}

export function moveCategory(budget, id, dir) {
  const cat = (budget.categories || []).find((c) => c.id === id);
  if (!cat) return budget;
  const all = [...budget.categories].sort(bySort);
  const inGroup = all.filter((c) => c.groupId === cat.groupId);
  const i = inGroup.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= inGroup.length) return budget;
  const target = inGroup[j];
  const beforeId = dir > 0 ? (inGroup[j + 1]?.id || null) : target.id;
  return placeCategory(budget, id, cat.groupId, beforeId);
}
