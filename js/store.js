/**
 * Persistence.
 * Core budget data is stored as individual records (id, t, dev, sv) so a later
 * encrypted sync can latest-edit-wins on (t, dev) and pull a change log.
 * Device-only settings (theme, push credentials, fired reminders, session chrome)
 * live in a separate store and are never part of the budget export.
 */
import { SCHEMA_VERSION, deepClone, randomDeviceId, uid } from "./util.js";
import { emptyApp, normalizeBudget } from "./mutate.js";
import { SYNC_KINDS, cellId } from "./syncmerge.js";
import { placeRecords, placesFrom } from "./placerecords.js";
import { clashOf, conflictRecordId, findStrays } from "./conflicts.js";
import { JOINED, joinRemote, loneHalves, movedAmounts, same, settled, stackEdit } from "./syncjoin.js";

const DB_NAME = "toozbudgeting";
const DB_VER = 1;
const SNAP_KEY = "toozbudgeting:snapshot";
const DEV_KEY = "toozbudgeting:device";

let dbp = null;
let deviceId = null;
let memoryRecords = new Map();
let storeGen = 0;
const listeners = new Set();

function openDb() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(new Error("no idb")); return; }
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("records")) {
        const s = db.createObjectStore("records", { keyPath: "id" });
        s.createIndex("kind", "kind");
        s.createIndex("budgetId", "budgetId");
      }
      if (!db.objectStoreNames.contains("changes")) {
        const c = db.createObjectStore("changes", { keyPath: "seq", autoIncrement: true });
        c.createIndex("t", "t");
      }
      if (!db.objectStoreNames.contains("device")) db.createObjectStore("device");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function idbDo(store, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const out = fn(tx.objectStore(store), tx);
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error);
  });
}

export async function ensureDeviceId() {
  if (deviceId) return deviceId;
  try {
    const saved = localStorage.getItem(DEV_KEY);
    if (saved) { deviceId = saved; return deviceId; }
  } catch { /* ignore */ }
  try {
    const fromDb = await idbDo("device", "readonly", (s) => {
      const r = s.get("deviceId");
      return new Promise((res) => { r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
    });
    if (fromDb) { deviceId = fromDb; try { localStorage.setItem(DEV_KEY, deviceId); } catch { /* ignore */ } return deviceId; }
  } catch { /* idb down */ }
  deviceId = randomDeviceId();
  try { localStorage.setItem(DEV_KEY, deviceId); } catch { /* ignore */ }
  try { await idbDo("device", "readwrite", (s) => s.put(deviceId, "deviceId")); } catch { /* ignore */ }
  return deviceId;
}

export const getDeviceId = () => deviceId;

export async function deviceGet(key) {
  try {
    return await idbDo("device", "readonly", (s) => new Promise((res) => {
      const r = s.get(key);
      r.onsuccess = () => res(r.result ?? null);
      r.onerror = () => res(null);
    }));
  } catch {
    try { return JSON.parse(localStorage.getItem("toozbudgeting:dev:" + key) || "null"); } catch { return null; }
  }
}

export async function deviceSet(key, value) {
  try { await idbDo("device", "readwrite", (s) => s.put(value, key)); }
  catch { try { localStorage.setItem("toozbudgeting:dev:" + key, JSON.stringify(value)); } catch { /* ignore */ } }
}

function rec(kind, id, budgetId, body, prev) {
  const json = JSON.stringify(body);
  if (prev && !prev.deleted && prev._json === json) return prev;
  return {
    id, kind, budgetId: budgetId || null,
    // Never older than what it replaces, even when this device's clock is behind.
    t: Math.max(Date.now(), (prev?.t || 0) + 1), dev: deviceId, sv: SCHEMA_VERSION,
    deleted: false, body, _json: json,
  };
}

export function explode(state, prevMap = memoryRecords) {
  const out = new Map();
  const put = (r) => out.set(r.id, r);
  put(rec("app", "app", null, {
    sv: SCHEMA_VERSION,
    setupComplete: !!state.setupComplete,
    activeBudgetId: state.activeBudgetId || null,
    activeUserId: state.activeUserId || null,
    pickBudget: !!state.pickBudget,
  }, prevMap.get("app")));
  for (const u of state.users || []) put(rec("user", "user:" + u.userId, null, u, prevMap.get("user:" + u.userId)));
  for (const b of state.budgets || []) {
    const header = {
      id: b.id, name: b.name, createdAt: b.createdAt, archived: !!b.archived, ownerId: b.ownerId || null,
      mergeExcludeWords: b.mergeExcludeWords || ["TST*"],
      rejectedMerges: b.rejectedMerges || [],
      moneyMoveLog: b.moneyMoveLog || [],
      csvMappings: b.csvMappings || {},
      bankLinks: b.bankLinks || {},
      pendingDuplicates: b.pendingDuplicates || [],
      ...(b.firstSteps === true ? { firstSteps: true } : {}),
      ...(b.monthCardSeen ? { monthCardSeen: b.monthCardSeen } : {}),
    };
    put(rec("budget", "budget:" + b.id, b.id, header, prevMap.get("budget:" + b.id)));
    // Its own record, so an older app version (which rewrites the header without it) can't drop it.
    if (b.incomeFromLedger) {
      const id = `li:${b.id}`;
      put(rec("ledgerIncome", id, b.id, { adjust: b.inflowAdjust || {} }, prevMap.get(id)));
    }
    for (const a of b.accounts || []) put(rec("account", "account:" + a.id, b.id, a, prevMap.get("account:" + a.id)));
    for (const c of b.creditCards || []) put(rec("creditCard", "card:" + c.id, b.id, c, prevMap.get("card:" + c.id)));
    for (const g of b.categoryGroups || []) put(rec("categoryGroup", "group:" + g.id, b.id, g, prevMap.get("group:" + g.id)));
    for (const c of b.categories || []) put(rec("category", "category:" + c.id, b.id, c, prevMap.get("category:" + c.id)));
    for (const tx of b.transactions || []) put(rec("transaction", "tx:" + tx.id, b.id, tx, prevMap.get("tx:" + tx.id)));
    for (const p of b.payees || []) put(rec("payee", "payee:" + p.id, b.id, p, prevMap.get("payee:" + p.id)));
    for (const [mk, amounts] of Object.entries(b.monthlyBudgets || {})) {
      // One marker per month (so empty months still exist) plus one record per category, so two people
      // assigning different categories in the same month never overwrite each other.
      const id = `mb:${b.id}:${mk}`;
      put(rec("assignment", id, b.id, { month: mk, amounts: {} }, prevMap.get(id)));
      for (const [catId, amount] of Object.entries(amounts || {})) {
        const cid = cellId(b.id, mk, catId);
        put(rec("assignmentCell", cid, b.id, { month: mk, categoryId: catId, amount }, prevMap.get(cid)));
      }
    }
    for (const [mk, notes] of Object.entries(b.categoryNotes || {})) {
      const id = `notes:${b.id}:${mk}`;
      put(rec("note", id, b.id, { month: mk, notes }, prevMap.get(id)));
    }
    for (const a of b.asks || []) put(rec("ask", "ask:" + a.id, b.id, a, prevMap.get("ask:" + a.id)));
    for (const c of b.conflicts || []) put(rec("conflict", conflictRecordId(c.id), b.id, c, prevMap.get(conflictRecordId(c.id))));
    for (const r of b.reminders || []) put(rec("reminder", "rem:" + r.id, b.id, r, prevMap.get("rem:" + r.id)));
    for (const p of placeRecords(b)) put(rec("place", p.id, b.id, p.body, prevMap.get(p.id)));
  }
  return out;
}

export function assemble(records) {
  const list = [...records.values()].filter((r) => r && !r.deleted);
  const app = list.find((r) => r.id === "app")?.body || {};
  const users = list.filter((r) => r.kind === "user").map((r) => r.body);
  const budgets = list.filter((r) => r.kind === "budget").map((r) => {
    const id = r.body.id;
    const kids = list.filter((x) => x.budgetId === id);
    const b = {
      ...r.body,
      accounts: kids.filter((x) => x.kind === "account").map((x) => x.body),
      creditCards: kids.filter((x) => x.kind === "creditCard").map((x) => x.body),
      categoryGroups: kids.filter((x) => x.kind === "categoryGroup").map((x) => x.body),
      categories: kids.filter((x) => x.kind === "category").map((x) => x.body),
      transactions: kids.filter((x) => x.kind === "transaction").map((x) => x.body),
      payees: kids.filter((x) => x.kind === "payee").map((x) => x.body),
      reminders: kids.filter((x) => x.kind === "reminder").map((x) => x.body),
      asks: kids.filter((x) => x.kind === "ask").map((x) => x.body),
      conflicts: kids.filter((x) => x.kind === "conflict").map((x) => x.body),
      monthlyBudgets: {}, inflows: {}, categoryNotes: {},
    };
    for (const x of kids.filter((k) => k.kind === "assignment")) b.monthlyBudgets[x.body.month] = { ...(x.body.amounts || {}) };
    for (const x of kids.filter((k) => k.kind === "assignmentCell")) {
      const m = (b.monthlyBudgets[x.body.month] ||= {});
      m[x.body.categoryId] = x.body.amount;
    }
    // Monthly income totals from older versions; read once, to move them into the ledger (normalizeBudget).
    for (const x of kids.filter((k) => k.kind === "inflow")) b.inflows[x.body.month] = x.body.amount || 0;
    const li = kids.find((k) => k.kind === "ledgerIncome");
    if (li) { b.incomeFromLedger = true; b.inflowAdjust = { ...(li.body.adjust || {}) }; }
    else { delete b.incomeFromLedger; delete b.inflowAdjust; }
    for (const x of kids.filter((k) => k.kind === "note")) b.categoryNotes[x.body.month] = x.body.notes || {};
    b.places = placesFrom(kids.filter((x) => x.kind === "place"));
    return normalizeBudget(b);
  });
  const state = {
    sv: SCHEMA_VERSION,
    setupComplete: !!app.setupComplete && budgets.length > 0,
    activeBudgetId: app.activeBudgetId || budgets[0]?.id || null,
    activeUserId: app.activeUserId || null,
    pickBudget: !!app.pickBudget,
    users, budgets,
  };
  if (state.activeUserId && !users.some((u) => u.userId === state.activeUserId)) state.activeUserId = null;
  return migrate(state);
}

export function migrate(state) {
  const s = state && typeof state === "object" ? state : emptyApp();
  const sv = Number(s.sv) || 1;
  let cur = { ...emptyApp(), ...s, sv };
  if (!Array.isArray(cur.budgets)) cur.budgets = [];
  if (!Array.isArray(cur.users)) cur.users = [];
  cur.budgets = cur.budgets.map(normalizeBudget);
  if (sv < 1) cur.sv = 1;
  cur.sv = SCHEMA_VERSION;
  if (!cur.setupComplete && cur.budgets.length) cur.setupComplete = true;
  return cur;
}

async function readAllRecords() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("records", "readonly");
    const req = tx.objectStore("records").getAll();
    req.onsuccess = () => {
      const map = new Map();
      for (const r of req.result || []) map.set(r.id, { ...r, _json: JSON.stringify(r.body) });
      resolve(map);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function loadState() {
  await ensureDeviceId();
  try {
    memoryRecords = await readAllRecords();
    clearChangeLog();
    if (memoryRecords.size) return assemble(memoryRecords);
  } catch { /* fall through */ }
  try {
    const raw = localStorage.getItem(SNAP_KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch { /* ignore */ }
  return emptyApp();
}

/** Save changed records. False when IndexedDB isn't usable, so the caller keeps a localStorage copy instead. */
async function writeChanges(changed, before, moved) {
  try {
    const db = await openDb();
    if (!changed.length) return true;
    await new Promise((resolve, reject) => {
      const tx = db.transaction("records", "readwrite");
      const recs = tx.objectStore("records");
      for (const r of changed) {
        const { _json, ...stored } = r;
        if (SYNC_KINDS.has(r.kind)) stored.dirty = 1;
        // The purchase as the server last had it, to tell whose change is whose.
        if (r.kind === "transaction") {
          const g = recs.get(r.id);
          g.onsuccess = () => { const old = g.result; recs.put({ ...stored, base: !old || old.deleted ? undefined : old.dirty ? old.base : old.body }); };
          continue;
        }
        if (r.deleted || !JOINED.has(r.kind)) { recs.put(stored); continue; }
        const g = recs.get(r.id);
        g.onsuccess = () => recs.put(stackEdit(stored, g.result, before.get(r.id), moved(r), deviceId));
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch { return false; }
}

/** The full-state localStorage copy is only a fallback for devices without IndexedDB. */
function keepSnapshot(state, idbOk) {
  try {
    if (idbOk) localStorage.removeItem(SNAP_KEY);
    else localStorage.setItem(SNAP_KEY, JSON.stringify(state));
  } catch { /* quota */ }
}

/** Older versions logged every change to a "changes" store that nothing read. Empty it once per load. */
async function clearChangeLog() {
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains("changes")) return;
    await new Promise((resolve) => {
      const tx = db.transaction("changes", "readwrite");
      tx.objectStore("changes").clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch { /* ignore */ }
}

// A stored purchase without the mark reads as not cleared (normalizeBudget).
const asRead = (r) => ({ ...(r.kind === "transaction" ? { cleared: false } : {}), ...JSON.parse(r._json) });

/** Records that differ between two exploded maps (including tombstones for removals). */
export function changedRecords(nextMap, prevMap) {
  const changed = [];
  for (const [id, r] of nextMap) {
    const prev = prevMap.get(id);
    // Key order alone (a synced copy, reread) is no edit: re-sending it would undo another device's change.
    if (!prev || prev.deleted || (prev._json !== r._json && !same(asRead(prev), r.body))) changed.push(r);
  }
  for (const [id, prev] of prevMap) {
    if (prev.deleted) continue;
    // Monthly income totals from older versions are left alone: older devices still read them.
    if (prev.kind === "inflow") continue;
    if (!nextMap.has(id)) {
      changed.push({ ...prev, deleted: true, t: Math.max(Date.now(), prev.t + 1), dev: deviceId, sv: SCHEMA_VERSION, body: prev.body });
    }
  }
  return changed;
}

/** Stamp the same op onto every changed record. Never written into body. */
export function attachOp(records, op) {
  if (!op?.action) {
    for (const r of records) delete r.op;
    return records;
  }
  const stamped = { id: String(op.id || uid()), action: String(op.action), label: String(op.label || "") };
  if (op.undo) stamped.undo = true;
  for (const r of records) r.op = stamped;
  return records;
}

/** Changed records for a state transition, with one shared op (for tests and for save). */
export function recordsForPush(prevState, nextState, op) {
  const prev = explode(prevState, new Map());
  const next = explode(nextState, prev);
  return attachOp(changedRecords(next, prev), op);
}


/** How much a changed month amount moved by, or null when it was typed (or isn't one). */
function moveCheck(before, next) {
  const logs = new Map();
  return (r) => {
    if (r.kind !== "assignmentCell") return null;
    const key = "budget:" + r.budgetId;
    if (!logs.has(key)) logs.set(key, movedAmounts(before.get(key)?.body?.moneyMoveLog, next.get(key)?.body?.moneyMoveLog));
    const n = logs.get(key).get(`${r.body.month} ${r.body.categoryId}`);
    const was = before.get(r.id);
    return n && Math.abs((Number(r.body.amount) || 0) - (was && !was.deleted ? Number(was.body.amount) || 0 : 0) - n) < 0.005 ? n : null;
  };
}

export async function saveState(state, opts = {}) {
  const next = explode(state);
  const before = memoryRecords;
  const changed = attachOp(changedRecords(next, before), opts.op);
  memoryRecords = next;
  if (changed.length) storeGen++;
  keepSnapshot(state, await writeChanges(changed, before, moveCheck(before, next)));
  return changed.length;
}

export function exportData(state) {
  return {
    app: "ToozBudgeting",
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    setupComplete: !!state.setupComplete,
    activeBudgetId: state.activeBudgetId,
    users: (state.users || []).map((u) => ({ ...u })),
    budgets: (state.budgets || []).map((b) => deepClone(b)),
  };
}

/**
 * Saved records are keyed by kind and id across the whole household, so two items with the same id
 * (in one budget or in two) would overwrite each other on save. Returns the clashing record ids.
 */
export function duplicateRecordIds(budgets) {
  const seen = new Set();
  const out = [];
  const check = (prefix, list) => {
    for (const x of list || []) {
      if (!x || x.id == null) continue;
      const k = prefix + x.id;
      if (seen.has(k)) out.push(k); else seen.add(k);
    }
  };
  check("budget:", budgets);
  for (const b of budgets) {
    check("account:", b.accounts); check("card:", b.creditCards); check("group:", b.categoryGroups);
    check("category:", b.categories); check("tx:", b.transactions); check("payee:", b.payees); check("rem:", b.reminders);
  }
  return out;
}

export function importData(parsed) {
  if (!parsed || typeof parsed !== "object") throw new Error("That file is not a ToozBudget backup.");
  const raw = parsed.budgets || parsed.data?.budgets;
  if (!Array.isArray(raw)) throw new Error("This doesn't look like a budget backup.");
  // JSX backups store CSV templates as importTemplates; ToozBudget uses csvMappings (DATA-01).
  // Exact copies of one item inside a budget (an old export glitch) are dropped; real clashes are refused below.
  const once = (list) => {
    if (!Array.isArray(list)) return list;
    const seen = new Map();
    return list.filter((x) => {
      if (!x || x.id == null) return true;
      const json = JSON.stringify(x);
      if (seen.get(x.id) === json) return false;
      if (!seen.has(x.id)) seen.set(x.id, json);
      return true;
    });
  };
  const budgets = raw.map((b) => ({
    ...b,
    accounts: once(b.accounts), creditCards: once(b.creditCards), categoryGroups: once(b.categoryGroups),
    categories: once(b.categories), transactions: once(b.transactions), payees: once(b.payees), reminders: once(b.reminders),
    csvMappings: b.csvMappings || b.importTemplates || {},
  }));
  const users = Array.isArray(parsed.users) ? parsed.users : [];
  const dupes = duplicateRecordIds(budgets);
  if (dupes.length) {
    throw new Error(`This backup can't be restored: ${dupes.length} item${dupes.length === 1 ? " shares its id" : "s share an id"} with another item (for example ${dupes[0]}). Restoring it would lose data.`);
  }
  const state = migrate({
    sv: SCHEMA_VERSION,
    setupComplete: true,
    activeBudgetId: parsed.activeBudgetId || budgets[0]?.id || null,
    activeUserId: parsed.activeUserId || users[0]?.userId || null,
    users, budgets,
  });
  return state;
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export const emit = () => listeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });

/* ---------- shared household sync ---------- */

/** Records changed on this device that the server hasn't confirmed yet (tombstones included). */
export async function pendingRecords() {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const req = db.transaction("records", "readonly").objectStore("records").getAll();
      const now = Date.now();
      // A record the server refused is sent again after REFUSED_RETRY_MS, or as soon as it changes here: resending
      // thousands of refused records every sync once used up the database's daily reads.
      const waiting = (r) => r.refusedAt && r.refusedT === r.t && now - r.refusedAt < REFUSED_RETRY_MS;
      req.onsuccess = () => resolve((req.result || []).filter((r) => r.dirty && SYNC_KINDS.has(r.kind) && !waiting(r)).map((r) => {
        const row = { id: r.id, kind: r.kind, budgetId: r.budgetId ?? null, body: r.deleted ? null : r.body, deleted: !!r.deleted, t: r.t, dev: r.dev };
        if (r.op && (r.op.id || r.op.action)) row.op = { id: r.op.id || "", action: r.op.action || "", label: r.op.label || "", ...(r.op.undo ? { undo: true } : {}) };
        return row;
      }));
      req.onerror = () => reject(req.error);
    });
  } catch { return []; }
}

export async function pendingCount() { return (await pendingRecords()).length; }

export const REFUSED_RETRY_MS = 60 * 60 * 1000;

/** The server refused these. They stay pending, but wait REFUSED_RETRY_MS before being sent again unless they change. */
export async function markRefused(sent) {
  if (!sent.length) return;
  const db = await openDb();
  const at = Date.now();
  await new Promise((resolve, reject) => {
    const tx = db.transaction("records", "readwrite");
    const s = tx.objectStore("records");
    for (const r of sent) {
      const g = s.get(r.id);
      g.onsuccess = () => {
        const cur = g.result;
        if (cur && cur.dirty && cur.t === r.t) { cur.refusedAt = at; cur.refusedT = r.t; s.put(cur); }
      };
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Records waiting after a refusal (counted in Household as not saved). */
export async function refusedCount() {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const req = db.transaction("records", "readonly").objectStore("records").getAll();
      req.onsuccess = () => resolve((req.result || []).filter((r) => r.dirty && r.refusedAt && r.refusedT === r.t).length);
      req.onerror = () => reject(req.error);
    });
  } catch { return 0; }
}

/** The server has these. Clear the flag unless the record changed again while the push was in flight. */
export async function markPushed(sent) {
  if (!sent.length) return;
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction("records", "readwrite");
    const s = tx.objectStore("records");
    for (const r of sent) {
      const g = s.get(r.id);
      g.onsuccess = () => {
        const cur = g.result;
        if (!cur?.dirty) return;
        // Changed again while it was being sent: still waiting, but that much is there.
        s.put(cur.t === r.t && cur.dev === r.dev ? settled(cur) : { ...cur, sentT: r.t });
      };
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Flag every shared record for upload (first sign-in into an empty household). */
export async function markAllDirty() {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction("records", "readwrite");
    const s = tx.objectStore("records");
    const req = s.getAll();
    req.onsuccess = () => { for (const r of req.result || []) if (SYNC_KINDS.has(r.kind) && !r.deleted) { r.dirty = 1; s.put(r); } };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Record ids on this device that belong to a budget the person can no longer access. */
export function recordsToDropForAccess(records, access) {
  const allowed = new Set(Object.keys(access || {}));
  const drop = [];
  for (const r of records || []) {
    if (r?.budgetId && !allowed.has(r.budgetId)) drop.push(r.id);
  }
  return drop;
}

/** Delete local records whose budgetId is not in me.access. App and user records stay. */
export async function purgeBudgetsNotInAccess(access) {
  const current = memoryRecords.size ? [...memoryRecords.values()] : [...(await readAllRecords()).values()];
  const ids = recordsToDropForAccess(current, access);
  if (!ids.length) return 0;
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("records", "readwrite");
      const s = tx.objectStore("records");
      for (const id of ids) s.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch { /* tests or missing IDB: still drop from memory */ }
  for (const id of ids) memoryRecords.delete(id);
  storeGen++;
  return ids.length;
}

/** Drop this device's shared records so the household's copy replaces them (device-only settings stay). */
export async function clearSharedRecords() {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction("records", "readwrite");
    const s = tx.objectStore("records");
    const req = s.getAll();
    req.onsuccess = () => { for (const r of req.result || []) if (SYNC_KINDS.has(r.kind)) s.delete(r.id); };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

let halves = []; // transactions a sync changed, for tidyHalves

/**
 * Apply records from the server (see joinRemote). `denied` are ids the server refused to take from this device: its
 * copy replaces them. Returns how many records changed.
 */
export async function applyRemote(remote, denied = new Set(), by = "") {
  if (!remote.length) return 0;
  const db = await openDb();
  let changed = 0;
  await new Promise((resolve, reject) => {
    const tx = db.transaction("records", "readwrite");
    const s = tx.objectStore("records");
    for (const raw of remote) {
      if (!SYNC_KINDS.has(raw.kind)) continue;
      const g = s.get(raw.id);
      g.onsuccess = () => {
        const local = g.result;
        let body = raw.body;
        if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = null; } }
        const r = { id: raw.id, kind: raw.kind, budgetId: raw.budgetId ?? null, t: raw.t, dev: raw.dev, sv: SCHEMA_VERSION, deleted: !!raw.deleted, body: raw.deleted ? (local?.body ?? body) : body, dirty: 0 };
        if (local && !local.dirty && local.t === r.t && local.dev === r.dev && !!local.deleted === r.deleted && !denied.has(r.id)) return;
        const held = !denied.has(r.id) && clashOf(local, r, deviceId);
        // Money put where this device just deleted the cell: keep it, and findStrays brings the category back.
        const spared = local?.deleted && local.dirty && r.kind === "assignmentCell" && !r.deleted && Number(r.body?.amount);
        const next = denied.has(r.id) || held || spared ? { ...r, seen: undefined } : joinRemote(local, r, deviceId);
        if (held) {
          const id = conflictRecordId(r.id), target = (r.body || local.body).id || r.id;
          s.put({ id, kind: "conflict", budgetId: r.budgetId, t: Date.now(), dev: deviceId, sv: SCHEMA_VERSION, deleted: false, dirty: 1,
            body: { id: r.id, type: "edit", kind: r.kind, target, mine: held.mine, fields: held.fields, gone: held.gone, by } });
        }
        if (r.kind === "transaction") halves.push({ id: r.id, was: local?.body, wasDeleted: !!local?.deleted, deleted: next ? !!next.deleted : false, kept: !next && r.deleted });
        if (!next) return;
        s.put(next);
        changed++;
      };
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return changed;
}

/** After a pull: whatever was deleted or archived while the other person used it comes back, to be decided. */
export async function holdStrays(mayFix, pulled) {
  const records = await readAllRecords();
  const found = findStrays(records, mayFix, pulled);
  if (!found.length) return 0;
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction("records", "readwrite");
    const s = tx.objectStore("records");
    for (const { record, body, how } of found) {
      const { _json, own: _own, seen: _seen, op: _op, ...r } = record;
      const t = Math.max(Date.now(), r.t + 1);
      s.put({ ...r, body, deleted: false, t, dev: deviceId, dirty: 1 });
      if (how === "with") continue;
      s.put({ id: conflictRecordId(r.id), kind: "conflict", budgetId: r.budgetId, t, dev: deviceId, sv: SCHEMA_VERSION, deleted: false, dirty: 1,
        body: { id: r.id, type: how, kind: r.kind, target: body.id, name: body.name } });
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return found.length;
}

/** After a pull: a transfer deleted on one device and edited on another goes on both sides. Returns how many changed. */
export async function tidyHalves() {
  const changes = halves;
  halves = [];
  if (!changes.length) return 0;
  const all = await readAllRecords();
  const live = new Map();
  for (const r of all.values()) if (r.kind === "transaction" && !r.deleted) live.set(r.body.id, r.body);
  const { remove, restore } = loneHalves(changes.map((c) => ({ ...c, id: c.id.slice(3) })), live);
  const out = [];
  const op = { id: uid(), action: "transaction-deleted", label: "Removed the other side of a deleted transfer" };
  const put = (id, patch, o) => { const { _json, ...r } = all.get("tx:" + id); out.push({ ...r, ...patch, t: Math.max(Date.now(), r.t + 1), dev: deviceId, dirty: 1, op: o }); };
  for (const id of remove) put(id, { deleted: true }, op);
  for (const t of restore) put(t.id, { body: t }, undefined);
  if (!out.length) return 0;
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction("records", "readwrite");
    for (const r of out) tx.objectStore("records").put(r);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return out.length;
}

/** Rebuild the app state from what's stored, after applyRemote. Keeps this device's own choices. */
export async function reloadState() {
  // If a local save lands while we read, read again so memory and state include it.
  let records; let gen;
  for (let i = 0; i < 5; i++) {
    gen = storeGen;
    records = await readAllRecords();
    if (gen === storeGen) break;
  }
  for (const [id, r] of records) if (r.deleted) records.delete(id);
  memoryRecords = records;
  const state = assemble(memoryRecords);
  keepSnapshot(state, true);
  return state;
}

