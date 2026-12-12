#!/usr/bin/env node
// Loads one YNAB plan into ToozBudgeting as a new budget that starts on a given month (Actions › Import YNAB).
// The repo is public, so the log shows only pass/fail: every count, total and difference goes into a report encrypted
// to a public key given at run time (--report-key), readable only by whoever holds the matching private key.
// Needs YNAB_API_TOKEN; --load also needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID. Never print any of them.
//
//   node tools/ynab-import.mjs --plan "Matusik Budget" --start 2026-09-01 --report-key <base64 PEM>          # preview, writes nothing
//   node tools/ynab-import.mjs ... --load [--allow-mismatch]                                                  # writes the new budget to D1
//   node tools/ynab-import.mjs --remove-hidden --name "Matusik Budget (from 2026-09)"                          # takes unused hidden categories out of an imported budget
//   node tools/ynab-import.mjs --test-budgets                                                                 # adds the made-up Auto-Assign test budgets (no YNAB key)
//   node tools/ynab-import.mjs --remove-test-budgets                                                          # deletes them again, like Settings › Delete budget
import { constants, createCipheriv, publicEncrypt, randomBytes } from "node:crypto";
import { convertYnab } from "./ynab-import/convert.mjs";
import { checkAgainstYnab, previewTotals } from "./ynab-import/check.mjs";
import { buildAutoAssignTests } from "./ynab-import/testBudget.mjs";
import { importData, explode } from "../js/store.js";
import { SYNC_KINDS } from "../js/syncmerge.js";

const D1_DB = "cf6eb4c2-1806-45cd-bca9-b424b0fe49a2";
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const flag = (n) => args.includes(n);
const PLAN = opt("--plan") || "Matusik Budget";
const START = opt("--start") || "2026-09-01";
const NAME = opt("--name") || "";
const LOAD = flag("--load");
const ALLOW = flag("--allow-mismatch");
const REPORT_KEY = opt("--report-key") || process.env.REPORT_KEY || "";
const say = (s) => console.log(s);
const fail = (s) => { console.log(`::error::${s}`); process.exit(1); };

function encryptReport(obj) {
  if (!REPORT_KEY) return null;
  const pem = Buffer.from(REPORT_KEY, "base64").toString("utf8");
  const key = randomBytes(32); const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  const wrapped = publicEncrypt({ key: pem, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, key);
  return Buffer.from(JSON.stringify({ k: wrapped.toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), d: data.toString("base64") })).toString("base64");
}

async function ynab(path) {
  const token = process.env.YNAB_API_TOKEN;
  if (!token) fail("The YNAB_API_TOKEN secret is missing");
  const res = await fetch(`https://api.ynab.com/v1${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) fail(`YNAB answered ${res.status} (401 means the key is wrong or expired, 429 means too many requests this hour)`);
  return (await res.json()).data;
}

async function d1(sql, params = []) {
  const acct = process.env.CLOUDFLARE_ACCOUNT_ID;
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acct}/d1/database/${D1_DB}/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sql, params }),
  });
  const j = await res.json().catch(() => ({}));
  // Error text can quote values, so only codes reach the log.
  if (!res.ok || !j.success) fail(`Database refused a query (HTTP ${res.status}, codes ${(j.errors || []).map((e) => e.code).join(",") || "none"})`);
  return j.result[0];
}

async function readYnab() {
  const plans = (await ynab("/budgets")).budgets || [];
  const plan = plans.find((p) => p.id === PLAN) || plans.find((p) => p.name.toLowerCase() === PLAN.toLowerCase());
  if (!plan) fail("No YNAB plan with that name");
  const base = `/budgets/${plan.id}`;
  const accounts = (await ynab(`${base}/accounts`)).accounts;
  const categoryGroups = (await ynab(`${base}/categories`)).category_groups;
  const transactions = (await ynab(`${base}/transactions?since_date=${START}`)).transactions;
  const list = (await ynab(`${base}/months`)).months || [];
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" }).slice(0, 7);
  const startMonth = START.slice(0, 7);
  const wanted = list.map((m) => m.month.slice(0, 7)).filter((mk) => mk >= startMonth && (mk <= today || list.find((m) => m.month.startsWith(mk))?.budgeted));
  const months = {};
  for (const mk of wanted.sort()) months[mk] = (await ynab(`${base}/months/${mk}-01`)).month;
  return { y: { plan: { id: plan.id, name: plan.name }, accounts, categoryGroups, transactions, months }, today };
}

function chunks(rows, maxBytes = 90000) {
  const out = []; let cur = []; let size = 0;
  for (const r of rows) {
    const n = JSON.stringify(r).length;
    if (cur.length && size + n > maxBytes) { out.push(cur); cur = []; size = 0; }
    cur.push(r); size += n;
  }
  if (cur.length) out.push(cur);
  return out;
}

async function load(budget, records) {
  const households = (await d1("SELECT id FROM households")).results;
  if (households.length !== 1) fail("Expected exactly one household");
  const hid = households[0].id;
  const owners = (await d1("SELECT user_id FROM memberships WHERE household_id = ? AND role = 'owner'", [hid])).results.map((r) => r.user_id);
  if (!owners.length) fail("No household owner found");
  const exists = (await d1("SELECT id FROM records WHERE household_id = ? AND id = ?", [hid, "budget:" + budget.id])).results;
  if (exists.length) fail("A budget with this id is already there");
  const now = Date.now();
  // Children first and the header last, so a phone that syncs mid-load only shows the budget once it is whole.
  const rows = records.map((r) => ({ id: r.id, kind: r.kind, budgetId: r.budgetId, body: JSON.stringify(r.body), deleted: 0, t: now, dev: "ynab-import" }))
    .sort((a, b) => (a.kind === "budget") - (b.kind === "budget"));
  let written = 0; let changes = 0;
  const insert = `INSERT INTO records (household_id, id, kind, budget_id, body, deleted, t, dev, seq, updated_by, updated_at)
    SELECT ?1, json_extract(value, '$.id'), json_extract(value, '$.kind'), json_extract(value, '$.budgetId'), json_extract(value, '$.body'),
      0, json_extract(value, '$.t'), json_extract(value, '$.dev'), ?2 + key + 1, ?3, ?4
    FROM json_each(?5) WHERE true ON CONFLICT(household_id, id) DO NOTHING`;
  const batches = chunks(rows);
  for (let i = 0; i < batches.length; i++) {
    const b = batches[i];
    if (i === batches.length - 1) {
      for (const u of owners) {
        const r = await d1("INSERT OR IGNORE INTO budget_access (household_id, budget_id, user_id, role, granted_by, granted_at) VALUES (?, ?, ?, 'owner', ?, ?)", [hid, budget.id, u, u, String(now)]);
        written += r.meta?.rows_written || 0;
        written += (await d1("UPDATE memberships SET access_rev = access_rev + 1 WHERE household_id = ? AND user_id = ?", [hid, u])).meta?.rows_written || 0;
      }
    }
    // Reserve this batch's seq numbers first, so a phone pushing at the same time never gets the same ones.
    const res = await d1("UPDATE households SET seq = seq + ? WHERE id = ? RETURNING seq", [String(b.length), hid]);
    const end = Number(res.results[0].seq);
    const r = await d1(insert, [hid, String(end - b.length), owners[0], String(now), JSON.stringify(b)]);
    written += (res.meta?.rows_written || 0) + (r.meta?.rows_written || 0);
    changes += r.meta?.changes || 0;
  }
  return { written, changes, sent: rows.length };
}

// Takes the categories an earlier import put under "Hidden Categories" out of that budget (tombstones, like a delete in
// the app), when they have no transaction and no money assigned; then any group left empty. Needs no YNAB key.
async function removeHidden(name) {
  const hid = (await d1("SELECT id FROM households")).results.map((r) => r.id);
  if (hid.length !== 1) fail("Expected exactly one household");
  const owner = (await d1("SELECT user_id FROM memberships WHERE household_id = ? AND role = 'owner' LIMIT 1", [hid[0]])).results[0]?.user_id;
  if (!owner) fail("No household owner found");
  const live = (kind, bid, cols) => d1(`SELECT id, ${cols} FROM records WHERE household_id = ? AND kind = ? AND deleted = 0 AND budget_id = ?`, [hid[0], kind, bid]).then((r) => r.results);
  const budgets = (await d1("SELECT id, json_extract(body, '$.name') AS name FROM records WHERE household_id = ? AND kind = 'budget' AND deleted = 0", [hid[0]])).results.filter((b) => b.name === name);
  if (budgets.length !== 1) fail(budgets.length ? "More than one budget has that name" : "No budget with that name");
  const bid = budgets[0].id.slice("budget:".length);
  const prefix = (bid.match(/^y[0-9a-z]+-/) || [])[0];
  if (!prefix) fail("That budget wasn't made by this import");
  const cats = await live("category", bid, "body, json_extract(body, '$.groupId') AS groupId");
  const groups = await live("categoryGroup", bid, "body, json_extract(body, '$.name') AS name");
  const used = new Set();
  for (const t of await live("transaction", bid, "json_extract(body, '$.categoryId') AS c, json_extract(body, '$.splits') AS s")) {
    used.add(t.c);
    for (const sp of JSON.parse(t.s || "[]")) used.add(sp.categoryId);
  }
  for (const c of await live("assignmentCell", bid, "json_extract(body, '$.categoryId') AS c, json_extract(body, '$.amount') AS a")) if (Number(c.a)) used.add(c.c);
  const hiddenGroup = prefix + "hidden-group";
  const inHidden = cats.filter((c) => c.groupId === hiddenGroup);
  const gone = inHidden.filter((c) => !used.has(c.id.slice("category:".length)));
  const left = new Set(cats.filter((c) => !gone.includes(c)).map((c) => c.groupId));
  const emptyGroups = groups.filter((g) => !left.has(g.id.slice("group:".length)) && g.name !== "Credit Card Payments" && g.name !== "Uncategorized");
  const now = Date.now();
  const rows = [...gone.map((c) => ({ ...c, kind: "category" })), ...emptyGroups.map((g) => ({ ...g, kind: "categoryGroup" }))]
    .map((r) => ({ id: r.id, kind: r.kind, budgetId: bid, body: r.body, t: now, dev: "ynab-import" }));
  let changes = 0;
  if (rows.length) {
    const res = await d1("UPDATE households SET seq = seq + ? WHERE id = ? RETURNING seq", [String(rows.length), hid[0]]);
    const end = Number(res.results[0].seq);
    const r = await d1(`INSERT INTO records (household_id, id, kind, budget_id, body, deleted, t, dev, seq, updated_by, updated_at)
      SELECT ?1, json_extract(value, '$.id'), json_extract(value, '$.kind'), json_extract(value, '$.budgetId'), json_extract(value, '$.body'),
        1, json_extract(value, '$.t'), json_extract(value, '$.dev'), ?2 + key + 1, ?3, ?4
      FROM json_each(?5) WHERE true
      ON CONFLICT(household_id, id) DO UPDATE SET deleted = 1, t = excluded.t, dev = excluded.dev, seq = excluded.seq,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at WHERE records.deleted = 0`,
      [hid[0], String(end - rows.length), owner, String(now), JSON.stringify(rows)]);
    changes = r.meta?.changes || 0;
  }
  say(`Removed ${gone.length} hidden categories and ${emptyGroups.length} empty groups; kept ${inHidden.length - gone.length} hidden categories that still have money or transactions.`);
  if (changes !== rows.length) fail(`Only ${changes} of ${rows.length} removals were written`);
}

if (flag("--remove-hidden")) { await removeHidden(NAME); process.exit(0); }

// Deletes the Auto-Assign test budgets the way the app does: every live record of the budget becomes a tombstone and the
// budget is listed in deleted_budgets (activity and access rows are purged after 30 days). Only budgets made by
// --test-budgets (id t<time>-budget-a/b and an "Auto-Assign test" name) can match.
async function removeTestBudgets() {
  const hid = (await d1("SELECT id FROM households")).results.map((r) => r.id);
  if (hid.length !== 1) fail("Expected exactly one household");
  const owner = (await d1("SELECT user_id FROM memberships WHERE household_id = ? AND role = 'owner' LIMIT 1", [hid[0]])).results[0]?.user_id;
  if (!owner) fail("No household owner found");
  const budgets = (await d1("SELECT id, budget_id, json_extract(body, '$.name') AS name FROM records WHERE household_id = ? AND kind = 'budget' AND deleted = 0", [hid[0]])).results
    .filter((b) => /^t[0-9a-z]+-budget-[ab]$/.test(b.budget_id || "") && String(b.name || "").startsWith("Auto-Assign test"));
  if (!budgets.length) { say("No Auto-Assign test budgets left to delete."); return; }
  for (const b of budgets) {
    const recs = (await d1("SELECT id, kind, body FROM records WHERE household_id = ? AND budget_id = ? AND deleted = 0", [hid[0], b.budget_id])).results;
    const now = Date.now();
    const rows = recs.map((r) => ({ id: r.id, kind: r.kind, budgetId: b.budget_id, body: r.body, t: now, dev: "ynab-import" }));
    const res = await d1("UPDATE households SET seq = seq + ? WHERE id = ? RETURNING seq", [String(rows.length), hid[0]]);
    const end = Number(res.results[0].seq);
    const r = await d1(`INSERT INTO records (household_id, id, kind, budget_id, body, deleted, t, dev, seq, updated_by, updated_at)
      SELECT ?1, json_extract(value, '$.id'), json_extract(value, '$.kind'), json_extract(value, '$.budgetId'), json_extract(value, '$.body'),
        1, json_extract(value, '$.t'), json_extract(value, '$.dev'), ?2 + key + 1, ?3, ?4
      FROM json_each(?5) WHERE true
      ON CONFLICT(household_id, id) DO UPDATE SET deleted = 1, t = excluded.t, dev = excluded.dev, seq = excluded.seq,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at WHERE records.deleted = 0`,
      [hid[0], String(end - rows.length), owner, String(now), JSON.stringify(rows)]);
    await d1(`INSERT INTO deleted_budgets (household_id, budget_id, name, deleted_at, deleted_by) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(household_id, budget_id) DO UPDATE SET name = excluded.name, deleted_at = excluded.deleted_at, deleted_by = excluded.deleted_by`,
      [hid[0], b.budget_id, String(b.name).slice(0, 200), now, owner]);
    say(`"${b.name}": ${r.meta?.changes || 0} of ${rows.length} records deleted.`);
    if ((r.meta?.changes || 0) !== rows.length) fail("Some records were not deleted");
  }
}

if (flag("--remove-test-budgets")) { await removeTestBudgets(); process.exit(0); }

if (flag("--test-budgets")) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  const budgets = buildAutoAssignTests({ prefix: `t${Date.now().toString(36)}-`, mk: today.slice(0, 7), today });
  const state = importData({ app: "ToozBudgeting", schemaVersion: 1, budgets, activeBudgetId: budgets[0].id });
  for (const b of state.budgets) {
    const records = [...explode(state, new Map()).values()].filter((r) => SYNC_KINDS.has(r.kind) && r.budgetId === b.id);
    const res = await load(b, records);
    say(`"${b.name}": ${res.changes} of ${res.sent} records written.`);
    if (res.changes !== res.sent) fail("Some records were not written");
  }
  process.exit(0);
}

const { y, today } = await readYnab();
const prefix = `y${Date.now().toString(36)}-`;
const { budget, stats, map } = convertYnab(y, { start: START, prefix, name: NAME });
const state = importData({ app: "ToozBudgeting", schemaVersion: 1, budgets: [budget], activeBudgetId: budget.id });
const built = state.budgets[0];
const check = checkAgainstYnab(built, y, { map, start: START, today });
const records = [...explode(state, new Map()).values()].filter((r) => SYNC_KINDS.has(r.kind) && r.budgetId === built.id);
const report = { mode: LOAD ? "load" : "preview", start: START, today, name: built.name, totals: previewTotals(built), stats, records: records.length, check: { ...check, catOff: check.catOff.slice(0, 200) } };
say(`Preview built. Checks against YNAB: ${check.ok ? "all match" : "some differences (details in the report)"}.`);

if (LOAD) {
  if (!check.ok && !ALLOW) {
    const enc = encryptReport(report);
    if (enc) say(`REPORT:${enc}`);
    fail("Not loaded: the preview doesn't match YNAB. Run again with allow_mismatch to load anyway.");
  }
  report.load = await load(built, records);
  say(report.load.changes === report.load.sent ? "Loaded: every record was written." : "::warning::Loaded, but some records were not written (details in the report).");
}
const enc = encryptReport(report);
if (enc) say(`REPORT:${enc}`);
else say("No report key given, so no details are shown.");
