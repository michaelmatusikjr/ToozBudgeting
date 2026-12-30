// Two phones on the app's own sync code against the Worker's own code: changes made on both before they sync.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setup } from "../worker-bank/test/helpers.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const dirs = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Just enough of IndexedDB for js/store.js. */
function fakeDb() {
  const dbs = {};
  const make = () => {
    const stores = {};
    return {
      objectStoreNames: { contains: (n) => n in stores },
      createObjectStore(n, o = {}) { stores[n] = { m: new Map(), key: o.keyPath }; return { createIndex() {} }; },
      transaction() {
        const tx = {};
        let open = 0, done = false;
        const check = () => { if (!done && !open) { done = true; queueMicrotask(() => tx.oncomplete?.()); } };
        const op = (run) => { open++; const r = {}; queueMicrotask(() => { r.result = run(); r.onsuccess?.({ target: r }); open--; queueMicrotask(check); }); return r; };
        tx.objectStore = (n) => {
          const s = stores[n];
          return {
            get: (k) => op(() => structuredClone(s.m.get(k))), getAll: () => op(() => [...s.m.values()].map((v) => structuredClone(v))),
            put: (v, k) => { const c = structuredClone(v); return op(() => { s.m.set(s.key ? c[s.key] : k, c); }); },
            delete: (k) => op(() => { s.m.delete(k); }), clear: () => op(() => { s.m.clear(); }),
          };
        };
        queueMicrotask(() => queueMicrotask(check));
        return tx;
      },
    };
  };
  return { open(name) { const r = {}; queueMicrotask(() => { const fresh = !dbs[name]; r.result = dbs[name] ||= make(); if (fresh) r.onupgradeneeded?.({ target: r }); r.onsuccess?.({ target: r }); }); return r; } };
}

let now = Date.now(), on = null;
Date.now = () => now;
Object.defineProperty(globalThis, "navigator", { value: { onLine: true, userAgent: "" }, configurable: true });

async function world() {
  const server = setup();
  const owner = await server.signIn();
  await server.call("POST", "/household/invites", { email: "two@example.com", role: "owner" }, owner.auth);
  const other = await server.signIn("two@example.com");
  globalThis.fetch = async (url, opt = {}) => {
    const u = new URL(url);
    const r = await server.call(opt.method, u.pathname + u.search, opt.body ? JSON.parse(opt.body) : undefined, on.who.auth);
    return { ok: r.status < 400, status: r.status, json: async () => r.data };
  };
  const use = (p) => { on = p; globalThis.localStorage = p.ls; globalThis.indexedDB = p.db; };
  const phone = async (who) => {
    const dir = mkdtempSync(join(tmpdir(), "phone-"));
    dirs.push(dir);
    cpSync(join(ROOT, "js"), join(dir, "js"), { recursive: true });
    cpSync(join(ROOT, "package.json"), join(dir, "package.json"));
    const ls = new Map();
    const p = { who, db: fakeDb(), ls: { getItem: (k) => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) } };
    p.ctx = { state: null, clearHistory() {}, applyRemoteState(s) { p.ctx.state = s; } };
    use(p);
    for (const [k, f] of [["store", "store"], ["sync", "sync"], ["M", "mutate"], ["C", "calc"], ["U", "util"], ["B", "bankmap"]]) p[k] = await import(join(dir, "js", `${f}.js`));
    await p.store.ensureDeviceId();
    p.ctx.state = await p.store.loadState();
    p.b = () => p.ctx.state.budgets[0];
    p.edit = async (fn) => { use(p); now += 1000; p.ctx.state = { ...p.ctx.state, budgets: [fn(p.b(), p.M)] }; await p.store.saveState(p.ctx.state, { op: { id: `o${now}`, action: "edit", label: "" } }); };
    p.sync1 = async () => { use(p); now += 500; await p.sync.syncNow(p.ctx); };
    return p;
  };
  const A = await phone(owner), B = await phone(other);
  let b = A.M.freshBudgetShell("Home");
  b.categoryGroups = [{ id: "g", name: "G", sort: 0 }];
  b.categories = ["Groceries", "Dining", "Gas"].map((name, i) => ({ id: name, groupId: "g", name, sort: i, rollover: "rollover", archived: false }));
  b = A.M.addAccount(A.M.addAccount(b, { name: "Checking", balance: 3000 }), { name: "Savings", balance: 1000 });
  const mk = A.U.monthKey(), [chk, sav] = b.accounts.map((a) => a.id);
  b = A.M.setAssigned(b, mk, "Groceries", 500);
  b = A.M.addTransaction(b, { type: "transfer", accountId: chk, transferAccountId: sav, amount: 200, date: A.U.todayKey(), payee: "Transfer" }).budget;
  use(A);
  A.ctx.state = A.store.migrate({ sv: 1, setupComplete: true, activeBudgetId: b.id, users: [{ userId: "u1", displayName: "A" }], activeUserId: "u1", budgets: [b] });
  await A.store.saveState(A.ctx.state);
  for (const p of [A, B]) { use(p); await p.store.deviceSet("account", { token: "x", linked: false, cursor: 0, me: p.who.me || { role: "owner", householdRole: "owner" } }); await p.sync.syncNow(p.ctx); }
  const settle = async () => { for (let i = 0; i < 3; i++) { await A.sync1(); await B.sync1(); } };
  await settle();
  const assigned = (p) => ["Groceries", "Dining", "Gas"].map((c) => p.b().monthlyBudgets[mk]?.[c] || 0);
  return { A, B, mk, chk, sav, settle, assigned };
}

test("C9: money moved out of one category on two phones all counts", async () => {
  const { A, B, mk, settle, assigned } = await world();
  const free = A.C.globalFree(A.b(), mk);
  await A.edit((b, M) => M.moveMoney(b, mk, "Groceries", "Dining", 50));
  await B.edit((b, M) => M.moveMoney(b, mk, "Groceries", "Gas", 30));
  await settle();
  for (const p of [A, B]) { assert.deepEqual(assigned(p), [420, 50, 30]); assert.equal(p.C.globalFree(p.b(), mk), free); }
  // A typed amount is what the later phone meant, and later moves still count.
  await A.edit((b, M) => M.setAssigned(b, mk, "Groceries", 300));
  await B.edit((b, M) => M.moveMoney(b, mk, "Gas", "Dining", 10));
  await settle();
  for (const p of [A, B]) assert.deepEqual(assigned(p), [300, 60, 20]);
});

test("a payee merged on one phone stays merged while the other types the same names and edits the purchase", async () => {
  const { A, B, chk, settle } = await world();
  const buy = (M, b, id, payee, more) => M.addTransaction(b, { id, date: "2026-12-20", payee, amount: 5, accountId: chk, categoryId: "Gas", ...more }).budget;
  const raw = "Acme Fuel 456 Main", form = { date: "2026-12-20", amount: 5, accountId: chk, categoryId: "Gas", type: "expense", payee: "Acme" };
  const names = (p) => (p.b().payees || []).filter((x) => x.canonicalName === "Acme" && x.name !== "Acme").map((x) => x.name);
  await A.edit((b, M) => buy(M, b, "f1", raw, { fromFile: true }));
  await B.edit((b, M) => buy(M, b, "f2", raw, { fromFile: true }));
  await A.edit((b, M) => M.mergeEditedPayee(b, M.replaceTransaction(b, "f1", form).budget, "f1", "Acme"));
  await settle();
  await B.edit((b, M) => M.replaceTransaction(b, "f1", { ...form, note: "hi" }).budget);
  await settle();
  const { displayName } = await import("../js/payees.js");
  for (const p of [A, B]) {
    assert.ok(names(p).includes(raw));
    for (const id of ["f1", "f2"]) assert.equal(displayName(p.b(), p.b().transactions.find((t) => t.id === id).originalPayee), "Acme");
  }
});

test("C10: a transfer deleted on one phone and ticked on the other is gone on both", async () => {
  const { A, B, sav, settle } = await world();
  const halves = (p) => p.b().transactions.filter((t) => t.type === "transfer");
  const mine = halves(A).find((t) => t.accountId !== sav).id, theirs = halves(B).find((t) => t.accountId === sav).id;
  await A.edit((b, M) => M.deleteTransactions(b, [mine]));
  await B.edit((b, M) => M.setTransactionsCleared(b, [theirs], true));
  await settle();
  assert.deepEqual([halves(A).length, halves(B).length], [0, 0]);
});

test("C11: a new name, a bank link, a move and two notes from two phones all stay", async () => {
  const { A, B, mk, chk, settle } = await world();
  await A.edit((b) => ({ ...b, name: "Our Family" }));
  await A.edit((b, M) => M.setMonthNote(b, mk, "Groceries", "Party"));
  await B.edit((b, M) => B.B.setBankLink(M.moveMoney(b, mk, "Groceries", "Gas", 5), "p1", chk, { name: "Bank" }));
  await B.edit((b, M) => M.setMonthNote(b, mk, "Gas", "Trip"));
  await settle();
  for (const p of [A, B]) {
    assert.equal(p.b().name, "Our Family");
    assert.ok(p.b().bankLinks.accounts.p1);
    assert.equal(p.b().moneyMoveLog.filter((e) => e.type !== "assign").length, 1);
    assert.deepEqual(p.b().categoryNotes[mk], { Groceries: "Party", Gas: "Trip" });
  }
});
