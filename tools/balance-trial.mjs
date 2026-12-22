#!/usr/bin/env node
/**
 * Silent bank balance trial: compares each saved bank balance with what the app's posted transactions add up to
 * for that day (or one or two days before, since banks post late). Read-only, small indexed D1 queries.
 *   node tools/balance-trial.mjs        (prints account names and balances: never commit the output)
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { assemble } from "../js/store.js";
import { txBalanceEffect } from "../js/calc.js";
import { bankSettings } from "../js/bankmap.js";

const CF_ACCOUNT = "2ab6bcb9fbbf4b0fa91457ec304bc603";
const D1_DB = "cf6eb4c2-1806-45cd-bca9-b424b0fe49a2";
const KINDS = ["budget", "account", "creditCard", "transaction"];
const SETTLE_DAYS = 3;
const LOOK_BACK = 2;

export const localDay = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date(ms));
const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const same = (a, b) => Math.abs(a - b) < 0.005;
const posted = (t) => t.subtype === "starting_balance" || t.type === "adjustment" || (!t.bankPending && !!(t.bankId || t.cleared));

/** Why the bank and the app differ by `diff` around day d. */
function reason(txs, effect, diff, d) {
  const near = txs.filter((t) => t.date >= shift(d, -5) && t.date <= shift(d, 5));
  const hit = (list) => list.find((t) => same(Math.abs(effect(t)), Math.abs(diff)));
  const show = (t) => `${t.payee || "?"} dated ${t.date}`;
  let t = hit(near.filter((x) => x.bankPending));
  if (t) return `the bank's figure differs by a pending charge (${show(t)})`;
  t = hit(near.filter((x) => !x.bankPending && !posted(x)));
  if (t) return `a typed entry the bank has not confirmed (${show(t)})`;
  t = hit(near.filter(posted));
  if (t) return `one transaction is dated differently by the bank, or doubled (${show(t)})`;
  return "unexplained";
}

/** readings: [{at, value}] of one bank account's current balance. */
export function checkAccount(budget, appId, readings, today) {
  const card = (budget.creditCards || []).some((c) => c.id === appId);
  const account = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === appId);
  if (!account) return null;
  const txs = (budget.transactions || []).filter((t) => t.accountId === appId);
  const effect = (t) => txBalanceEffect(t, card);
  const through = (d) => txs.filter((t) => posted(t) && t.date <= d).reduce((n, t) => n + effect(t), Number(account.balance) || 0);
  const byDay = new Map();
  for (const r of readings) {
    const d = localDay(r.at);
    if (d <= shift(today, -SETTLE_DAYS)) (byDay.get(d) || byDay.set(d, []).get(d)).push(r.value);
  }
  const days = [...byDay.keys()].sort().map((d) => {
    for (let back = 0; back <= LOOK_BACK; back++) {
      if (byDay.get(d).some((v) => same(v, through(shift(d, -back))))) return { day: d, match: true, back };
    }
    const bank = byDay.get(d).at(-1);
    const diff = Math.round((bank - through(shift(d, -1))) * 100) / 100;
    return { day: d, match: false, diff, why: reason(txs, effect, diff, d) };
  });
  return { name: account.name, days, matched: days.filter((x) => x.match).length };
}

function d1(sql, params = []) {
  const out = execFileSync("curl", ["-sS", "--fail-with-body", "-X", "POST",
    `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT}/d1/database/${D1_DB}/query`,
    "-H", "Authorization: Bearer proxy-injected", "-H", "Content-Type: application/json",
    "--data-binary", JSON.stringify({ sql, params })], { maxBuffer: 512 * 1024 * 1024 }).toString();
  const r = JSON.parse(out);
  if (!r.success) throw new Error(`D1: ${JSON.stringify(r.errors)}`);
  return r.result[0].results;
}

function main() {
  const readings = new Map(); // bank account id -> [{at, value}]
  for (const row of d1("SELECT v FROM meta WHERE k >= 'balhist:' AND k < 'balhist;'")) {
    for (const r of JSON.parse(row.v)) {
      for (const [id, [current]] of Object.entries(r.b)) (readings.get(id) || readings.set(id, []).get(id)).push({ at: r.at, value: current });
    }
  }
  for (const list of readings.values()) list.sort((a, b) => a.at - b.at);
  const recs = new Map();
  for (const { id: hh } of d1("SELECT id FROM households")) {
    for (const kind of KINDS) {
      for (const row of d1("SELECT id, kind, budget_id, body FROM records WHERE household_id = ? AND kind = ? AND deleted = 0", [hh, kind])) {
        recs.set(`${hh}|${row.id}`, { id: row.id, kind, budgetId: row.budget_id, body: JSON.parse(row.body), deleted: false });
      }
    }
  }
  const today = localDay(Date.now());
  console.log(`# Bank balance trial, ${today} (${readings.size} bank accounts with readings; days newer than ${SETTLE_DAYS} days not judged)`);
  const used = new Set();
  for (const budget of assemble(recs).budgets) {
    for (const [plaidId, link] of Object.entries(bankSettings(budget).accounts)) {
      if (!readings.has(plaidId) || !link.target || link.target === "skip") continue;
      const r = checkAccount(budget, link.target, readings.get(plaidId), today);
      if (!r) continue;
      used.add(plaidId);
      console.log(`\n## ${budget.name} › ${r.name}: ${r.matched} of ${r.days.length} days matched`);
      for (const x of r.days) console.log(x.match ? `- ${x.day} matched (${x.back} days back)` : `- ${x.day} off by ${x.diff}: ${x.why}`);
    }
  }
  console.log(`\n${readings.size - used.size} bank accounts with readings are not linked to an app account and were left out.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main();
