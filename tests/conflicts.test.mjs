// Changes by two people that contradict are held for a budget owner; either choice keeps the books right.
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

const { settle } = await import("../js/conflicts.js");
const { consequences, conflictTitle, conflictChoices } = await import("../js/conflicttext.js");

/** Both edit before syncing, in either order; then one owner picks, and both phones must agree and add up. */
async function clash(t, fa, fb, check) {
  for (const bFirst of [false, true]) for (const other of [false, true]) {
    await t.test(`${bFirst ? "B" : "A"} syncs first, ${other ? "the other change" : "as it shows"}`, async () => {
      const w = await world(), { A, B } = w;
      await A.edit((b, M) => fa(b, M, w));
      await B.edit((b, M) => fb(b, M, w));
      if (bFirst) for (let i = 0; i < 3; i++) { await B.sync1(); await A.sync1(); } else await w.settle();
      const held = A.b().conflicts;
      assert.equal(held.length, 1);
      assert.equal(B.b().conflicts.length, 1);
      assert.equal(A.C.moneyCheck(A.b()), null);
      conflictTitle(A.b(), held[0]); conflictChoices(A.b(), held[0]); consequences(A.b(), held[0]);
      await A.edit((b) => settle(b, held[0].id, other));
      await w.settle();
      for (const p of [A, B]) {
        assert.equal(p.b().conflicts.length, 0);
        assert.equal(p.C.moneyCheck(p.b()), null);
        check?.(p, { other, bFirst, w });
      }
    });
  }
}

const buy = (b, M, w, more) => M.addTransaction(b, { id: "buy", type: "expense", accountId: w.chk, categoryId: "Dining", amount: 40, date: w.B.U.todayKey(), payee: "Cafe", ...more }).budget;
const cat = (p, id) => p.b().categories.find((c) => c.id === id);

test("a category deleted while a purchase is logged in it", (t) => clash(t, (b, M) => M.deleteCategory(b, "Dining"), buy, (p, { other }) => {
  assert.equal(!!cat(p, "Dining"), !other);
  assert.equal(p.b().transactions.find((x) => x.id === "buy").categoryId, other ? null : "Dining");
}));

test("a category deleted while money is assigned to it", (t) => clash(t, (b, M) => M.deleteCategory(b, "Dining"), (b, M, w) => M.setAssigned(b, w.mk, "Dining", 100), (p, { other, w }) => {
  assert.equal(!!cat(p, "Dining"), !other);
  assert.equal(p.b().monthlyBudgets[w.mk].Dining || 0, other ? 0 : 100);
}));

test("a group deleted while a category is added to it", (t) => clash(t, (b, M) => M.deleteGroup(b, "g"), (b, M) => { const r = M.addCategory(b, { name: "Pets", groupId: "g" }); return r.budget || r; }, (p) => {
  const groups = new Set(p.b().categoryGroups.map((g) => g.id));
  assert.ok(p.b().categories.every((c) => groups.has(c.groupId)));
}));


test("the same amount typed differently", async (t) => {
  for (const bFirst of [false, true]) for (const other of [false, true]) {
    const w = await world(), { A, B, mk } = w;
    await A.edit((b, M) => M.setAssigned(b, mk, "Groceries", 450));
    await B.edit((b, M) => M.setAssigned(b, mk, "Groceries", 600));
    const [first, second] = bFirst ? [B, A] : [A, B];
    for (let i = 0; i < 3; i++) { await first.sync1(); await second.sync1(); }
    const shows = bFirst ? 600 : 450, held = bFirst ? 450 : 600;
    assert.equal(A.b().monthlyBudgets[mk].Groceries, shows);
    assert.equal(A.b().conflicts.length, 1);
    await A.edit((b) => settle(b, b.conflicts[0].id, other));
    await w.settle();
    for (const p of [A, B]) { assert.equal(p.b().monthlyBudgets[mk].Groceries, other ? held : shows); assert.equal(p.b().conflicts.length, 0); }
  }
});

test("one purchase: payee changed both ways, and deleted against edited", async (t) => {
  for (const kind of ["payee", "delete-second", "delete-first"]) for (const other of [false, true]) {
    const w = await world(), { A, B } = w;
    await A.edit((b, M) => buy(b, M, w));
    await w.settle();
    const edit = (name) => (b, M) => M.updateTransaction(b, "buy", { payee: name }).budget || M.updateTransaction(b, "buy", { payee: name });
    const del = (b, M) => M.deleteTransactions(b, ["buy"]);
    await A.edit(kind === "delete-first" ? del : edit("One"));
    await B.edit(kind === "delete-second" ? del : edit("Two"));
    await w.settle();
    const row = () => A.b().transactions.find((x) => x.id === "buy");
    assert.equal(A.b().conflicts.length, 1, kind);
    conflictChoices(A.b(), A.b().conflicts[0]); consequences(A.b(), A.b().conflicts[0]);
    await A.edit((b) => settle(b, b.conflicts[0].id, other));
    await w.settle();
    if (kind === "payee") assert.equal(row().payee, other ? "Two" : "One");
    if (kind === "delete-second") assert.equal(!!row(), !other);
    if (kind === "delete-first") assert.equal(!!row(), other);
    for (const p of [A, B]) assert.equal(p.C.moneyCheck(p.b()), null);
  }
});

test("separate changes are not held", async () => {
  const w = await world(), { A, B, mk } = w;
  await A.edit((b, M) => M.moveMoney(b, mk, "Groceries", "Dining", 50));
  await B.edit((b, M) => M.moveMoney(b, mk, "Groceries", "Gas", 30));
  await w.settle();
  await A.edit((b, M) => M.setAssigned(b, mk, "Gas", 80));
  await B.edit((b, M) => M.setAssigned(b, mk, "Dining", 90));
  await w.settle();
  await A.edit((b, M) => buy(b, M, w));
  await w.settle();
  await A.edit((b, M) => M.deleteTransactions(b, ["buy"]));
  await w.settle();
  for (const p of [A, B]) assert.equal(p.b().conflicts.length, 0);
});

test("a category archived while a purchase is logged in it", (t) => clash(t, (b, M) => M.archiveCategory(b, "Dining"), buy, (p, { other }) => assert.equal(cat(p, "Dining").archived, other)));

test("an empty account or card deleted while the other phone buys on it", async (t) => {
  for (const card of [false, true]) for (const other of [false, true]) {
    const w = await world(), { A, B } = w;
    await A.edit((b, M) => (card ? M.addCreditCard(b, { name: "Spare", balance: 0 }) : M.addAccount(b, { name: "Spare", balance: 0 })));
    await w.settle();
    const spare = (p) => [...p.b().accounts, ...p.b().creditCards].find((a) => a.name.endsWith("Spare"));
    const id = spare(A).id;
    await A.edit((b, M) => M.deleteAccount(b, id, card));
    await B.edit((b, M) => buy(b, M, w, { accountId: id }));
    await w.settle();
    assert.ok(spare(A), "kept until decided");
    assert.equal(A.b().conflicts.length, 1);
    await A.edit((b) => settle(b, b.conflicts[0].id, other));
    await w.settle();
    for (const p of [A, B]) {
      assert.equal(spare(p).archived, other);
      assert.ok(p.b().transactions.some((x) => x.id === "buy"), "a purchase is never erased");
      assert.equal(p.C.moneyCheck(p.b()), null);
    }
  }
});

// A reread copy has its keys in another order; sending it again would undo the other device's delete.
test("a synced account is not sent back by an unrelated edit", async () => {
  const w = await world(), { A, B, mk } = w;
  await A.edit((b, M) => M.addAccount(b, { name: "Spare", balance: 0 }));
  await w.settle();
  await B.edit((b, M) => M.setAssigned(b, mk, "Gas", 1));
  assert.ok(!(await B.store.pendingRecords()).some((r) => r.kind === "account" || r.kind === "transaction"));
});
