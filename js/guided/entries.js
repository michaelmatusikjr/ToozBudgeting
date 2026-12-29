// Unfinished Guide entries, on this phone only.
import { deepClone, fmt, isPayFrom, payFromId, RTA } from "../util.js";
import { defaultAccountId } from "../views/transactions/fields.js";

const KEY = "tooz.entries.";
const KEEP = 5;
const DAYS = 30;
const STEPS = ["buyamt", "buypayee", "buycheck", "retcat", "split", "splitline", "xfer"];
const FIELDS = ["key", "filled", "fixedPayee", "kind", "transfer", "to", "typed", "noting", "split", "usualAccount", "handAccount", "lines", "form"];

const keyOf = (ctx) => `${KEY}${ctx.budget()?.id || ""}.${ctx.state?.activeUserId || ""}`;
function read(key) {
  try { const all = JSON.parse(localStorage.getItem(key)); return Array.isArray(all) ? all : []; } catch { return []; }
}
function write(key, all) {
  try { if (all.length) localStorage.setItem(key, JSON.stringify(all)); else localStorage.removeItem(key); } catch { /* not kept */ }
}

/** The new entry on top of `stack`, or null when there is nothing worth keeping. */
export function packEntry(stack, now = Date.now()) {
  const d = stack.at(-1)?.d;
  if (!d?.key || d.existing || d.saved || !(d.form?.amount > 0)) return null;
  const steps = stack.filter((s) => s.d === d && STEPS.includes(s.id))
    .map((s) => ({ id: s.id, ...(s.again ? { again: true } : {}), ...(s.line ? { line: d.lines.indexOf(s.line) } : {}) }));
  return { at: now, steps, d: Object.fromEntries(FIELDS.filter((k) => d[k] !== undefined).map((k) => [k, d[k]])) };
}

/** Back to cards, without accounts and categories that are gone since. */
export function unpackEntry(budget, saved) {
  const d = deepClone(saved.d);
  const f = d.form;
  const open = new Set([...(budget.accounts || []), ...(budget.creditCards || [])].filter((a) => !a.archived).map((a) => a.id));
  const cats = new Set((budget.categories || []).filter((c) => !c.archived).map((c) => c.id));
  Object.assign(d, { existing: null, lines: d.lines || null });
  if (!open.has(d.usualAccount)) d.usualAccount = defaultAccountId(budget);
  if (!open.has(f.accountId)) f.accountId = d.usualAccount;
  if (!open.has(d.to)) d.to = "";
  if (f.categoryId && f.categoryId !== RTA && !cats.has(f.categoryId) && !(isPayFrom(f.categoryId) && open.has(payFromId(f.categoryId)))) f.categoryId = "";
  for (const l of d.lines || []) if (!cats.has(l.categoryId)) l.categoryId = "";
  return saved.steps.map(({ line, ...s }) => ({ ...s, d, ...(line === undefined ? {} : { line: d.lines?.[line] }) })).filter((s) => s.id !== "splitline" || s.line);
}

const fresh = (all, now = Date.now()) => all.filter((e) => e?.d?.key && e.d.form && e.steps?.length && now - e.at < DAYS * 864e5);

export function keepEntry(ctx, stack) {
  const entry = packEntry(stack);
  if (!entry) return;
  const key = keyOf(ctx);
  write(key, [entry, ...fresh(read(key)).filter((e) => e.d.key !== entry.d.key)].slice(0, KEEP));
}

export function dropEntry(ctx, d) {
  if (!d?.key) return;
  const key = keyOf(ctx);
  write(key, read(key).filter((e) => e?.d?.key !== d.key));
}

export function waitingEntry(ctx) {
  const e = fresh(read(keyOf(ctx)))[0];
  if (!e) return null;
  const { form: f, kind, transfer } = e.d;
  const where = f.payee || (e.d.typed || "").trim();
  const what = transfer || e.steps.at(-1).id === "xfer" ? "transfer" : kind === "income" ? `came in${where ? ` from ${where}` : ""}` : `${kind === "return" ? "back " : ""}${where ? `${kind === "return" ? "from" : "at"} ${where}` : ""}`;
  return { text: `${fmt(f.amount)} ${what}`.trim(), steps: () => unpackEntry(ctx.budget(), e) };
}

export function forgetEntries() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith(KEY)) localStorage.removeItem(k); } catch { /* no storage */ }
}
