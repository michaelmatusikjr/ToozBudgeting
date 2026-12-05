#!/usr/bin/env node
/**
 * Weekly side-by-side check while YNAB and ToozBudgeting run in parallel.
 * Reads the app's budget from the server (D1, a few small indexed queries) or from a backup file,
 * reads YNAB through its read-only API, and prints a Markdown report of every difference:
 * Ready to Assign, each category's balance, each account's balance, transactions in only one of
 * the two, and the app's own money check.
 *
 * Needs network access to api.ynab.com (and api.cloudflare.com unless --file is given); the session's
 * proxy adds the keys, so none are stored here.
 *
 *   node tools/ynab-compare.mjs                      # every budget below, from the server
 *   node tools/ynab-compare.mjs --file backup.json   # from a backup file instead
 *   node tools/ynab-compare.mjs --days 45            # transaction window (default 35 days)
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { importData, assemble } from "../js/store.js?v=167";
import * as C from "../js/calc.js?v=167";

const CF_ACCOUNT = "2ab6bcb9fbbf4b0fa91457ec304bc603";
const D1_DB = "cf6eb4c2-1806-45cd-bca9-b424b0fe49a2";
/** YNAB budget id → app budget id (the import kept YNAB's ids). */
const PAIRS = [
  { ynab: "6c8624cc-c8e4-44db-92e2-80bc428a824c", label: "Matusik Budget" },
  { ynab: "16507fe2-dab4-4035-8f74-b29f8dc1ee8e", label: "Kaylynn2026" },
];
const KINDS = ["budget", "account", "creditCard", "categoryGroup", "category", "transaction", "assignment", "assignmentCell", "inflow", "ledgerIncome"];

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const DAYS = Number(opt("--days") || 35);
const FILE = opt("--file");

function curlJson(url, { method = "GET", body } = {}) {
  const a = ["-sS", "--fail-with-body", "-X", method, url, "-H", "Authorization: Bearer proxy-injected"];
  if (body) a.push("-H", "Content-Type: application/json", "--data-binary", JSON.stringify(body));
  const out = execFileSync("curl", a, { maxBuffer: 512 * 1024 * 1024 }).toString();
  return JSON.parse(out);
}
const ynab = (path) => curlJson(`https://api.ynab.com/v1${path}`).data;

let rowsRead = 0;
function d1(sql, params = []) {
  const r = curlJson(`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT}/d1/database/${D1_DB}/query`, { method: "POST", body: { sql, params } });
  if (!r.success) throw new Error(`D1: ${JSON.stringify(r.errors)}`);
  rowsRead += r.result?.[0]?.meta?.rows_read || 0;
  return r.result[0].results;
}

/** The app's budgets, assembled the same way the phone does. */
function appBudgets() {
  if (FILE) return importData(JSON.parse(readFileSync(FILE, "utf8"))).budgets;
  const households = d1("SELECT id FROM households").map((r) => r.id);
  const recs = new Map();
  for (const hh of households) {
    for (const kind of KINDS) {
      for (const row of d1("SELECT id, kind, budget_id, body FROM records WHERE household_id = ? AND kind = ? AND deleted = 0", [hh, kind])) {
        let body = row.body;
        try { body = typeof body === "string" ? JSON.parse(body) : body; } catch { continue; }
        recs.set(`${hh}|${row.id}`, { id: row.id, kind: row.kind, budgetId: row.budget_id, body, deleted: false });
      }
    }
  }
  return assemble(recs).budgets;
}

const money = (n) => (n < 0 ? "-$" : "$") + Math.abs(n).toFixed(2);
const near = (a, b) => Math.abs(a - b) < 0.005;
const today = new Date().toISOString().slice(0, 10);
const thisMonth = today.slice(0, 7);
const lastMonth = (() => { const d = new Date(`${thisMonth}-15T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();

function compare(pair, budgets) {
  const out = [];
  const Y = ynab(`/budgets/${pair.ynab}`).budget;
  const b = budgets.find((x) => x.id === pair.ynab) || budgets.find((x) => x.name === Y.name);
  out.push(`## ${Y.name}`);
  if (!b) { out.push("- Not found in the app."); return { out, diffs: 1 }; }
  let diffs = 0;
  const flag = (line) => { diffs++; out.push(`- ${line}`); };

  // Ready to Assign as each app shows it at the top (YNAB's API reports past months as 0, so only today's is compared).
  const yCur = ynab(`/budgets/${pair.ynab}/months/current`).month.to_be_budgeted / 1000;
  const aCur = C.globalFree(b, thisMonth);
  if (!near(yCur, aCur)) flag(`Ready to Assign: YNAB ${money(yCur)}, app ${money(aCur)}`);
  // Every category's balance, this month and last month.
  for (const mk of [lastMonth, thisMonth]) {
    const ym = ynab(`/budgets/${pair.ynab}/months/${mk}-01`).month;
    const appCats = new Map(b.categories.map((c) => [c.id, c]));
    for (const yc of ym.categories) {
      if (yc.deleted || yc.name === "Inflow: Ready to Assign" || yc.category_group_name === "Internal Master Category") continue;
      if (!appCats.has(yc.id)) { if (yc.balance) flag(`${mk} ${yc.name}: in YNAB (${money(yc.balance / 1000)}), not in the app`); continue; }
      const a = C.available(b, yc.id, mk);
      if (!near(a, yc.balance / 1000)) flag(`${mk} ${yc.name}: YNAB ${money(yc.balance / 1000)}, app ${money(a)}`);
    }
  }

  // Account balances today (YNAB: positive cash, negative card debt; the app: card balance is what is owed).
  const bal = C.accountBalances(b);
  const cards = new Set(b.creditCards.map((c) => c.id));
  const names = new Map([...b.accounts, ...b.creditCards].map((a) => [a.id, a.name]));
  for (const ya of ynab(`/budgets/${pair.ynab}/accounts`).accounts) {
    if (ya.deleted || ya.closed || !ya.on_budget) continue;
    if (bal[ya.id] === undefined) { if (ya.balance) flag(`Account ${ya.name}: in YNAB (${money(ya.balance / 1000)}), not in the app`); continue; }
    const app = cards.has(ya.id) ? -bal[ya.id] : bal[ya.id];
    if (!near(app, ya.balance / 1000)) flag(`Account ${ya.name}: YNAB ${money(ya.balance / 1000)}, app ${money(app)}`);
  }

  // Transactions in the window: matched by account, date and amount (each match used once).
  const since = new Date(Date.now() - DAYS * 86400000).toISOString().slice(0, 10);
  const yt = ynab(`/budgets/${pair.ynab}/transactions?since_date=${since}`).transactions.filter((t) => !t.deleted);
  const signed = (t) => {
    const eff = C.txBalanceEffect(t, cards.has(t.accountId));
    return cards.has(t.accountId) ? -eff : eff;
  };
  const appTx = b.transactions.filter((t) => t.date >= since && t.date <= today && names.has(t.accountId) && t.subtype !== "starting_balance");
  const pool = new Map();
  for (const t of appTx) {
    const k = `${t.accountId}|${t.date}|${signed(t).toFixed(2)}`;
    (pool.get(k) || pool.set(k, []).get(k)).push(t);
  }
  const onlyYnab = [];
  for (const t of yt) {
    if (t.date > today) continue;
    const k = `${t.account_id}|${t.date}|${(t.amount / 1000).toFixed(2)}`;
    const hit = pool.get(k);
    if (hit?.length) hit.pop(); else onlyYnab.push(t);
  }
  // A day either way still counts as the same transaction, flagged only as a date difference.
  const onlyApp = [...pool.values()].flat();
  const near1 = (a, b2) => Math.abs(new Date(a) - new Date(b2)) <= 86400000;
  for (const t of [...onlyYnab]) {
    const i = onlyApp.findIndex((x) => x.accountId === t.account_id && near1(x.date, t.date) && near(signed(x), t.amount / 1000));
    if (i >= 0) {
      flag(`Date differs: ${t.payee_name || ""} ${money(t.amount / 1000)} on ${names.get(t.account_id)}, YNAB ${t.date}, app ${onlyApp[i].date}`);
      onlyApp.splice(i, 1);
      onlyYnab.splice(onlyYnab.indexOf(t), 1);
    }
  }
  for (const t of onlyYnab) flag(`Only in YNAB: ${t.date} ${t.payee_name || ""} ${money(t.amount / 1000)} on ${t.account_name}`);
  for (const t of onlyApp) flag(`Only in the app: ${t.date} ${t.payee || ""} ${money(signed(t))} on ${names.get(t.accountId)}`);

  const mc = C.moneyCheck(b);
  if (mc) flag(`App money check: off by ${money(mc.gap)} starting ${mc.month}`);
  if (!diffs) out.push(`- Everything matches: Ready to Assign, every category for ${lastMonth} and ${thisMonth}, every account balance, and all ${yt.length} YNAB transactions since ${since}.`);
  else out.push(`- Checked ${yt.length} YNAB transactions since ${since} against ${appTx.length} in the app.`);
  return { out, diffs };
}

const budgets = appBudgets();
const lines = [`# YNAB vs ToozBudgeting — ${today}`, ""];
let total = 0;
for (const p of PAIRS) {
  const r = compare(p, budgets);
  total += r.diffs;
  lines.push(...r.out, "");
}
lines.push(total ? `**${total} difference${total === 1 ? "" : "s"} found.**` : "**No differences.**");
if (!FILE) lines.push("", `_Server rows read: ${rowsRead.toLocaleString()} (free tier: 5,000,000 a day)._`);
console.log(lines.join("\n"));
