// Guide Activity lines. Pure.
import { fmt, monthLabelShort } from "../util.js";
import { describeEvent } from "../activitytext.js";
import { parse, asSeen } from "../activitydiff.js";
import { moveEntryOf } from "../movelog.js";
import { bankRowsOf, bankShown } from "../activitybank.js";
import { displayName } from "../payees.js";
import { friendlyDate } from "../friendly.js";
import { namer } from "../txInfo.js";

const GAP = 5 * 60 * 1000; // changes closer together than this are one sitting
export const personOf = (ev) => (ev.source === "bank" ? "Bank sync" : ev.person || "Someone");
const dayOf = (ev) => new Date(Number(ev.at)).toLocaleDateString("en-CA");

/** Newest-first events → runs by one person, in one budget, on one day, with no long pause. */
export function sittings(events) {
  const out = [];
  for (const ev of events) {
    const last = out.at(-1)?.at(-1);
    if (last && personOf(last) === personOf(ev) && last.budgetId === ev.budgetId && dayOf(last) === dayOf(ev)
      && Number(last.at) - Number(ev.at) <= GAP) out.at(-1).push(ev);
    else out.push([ev]);
  }
  return out;
}

const isRta = (id) => !id || id === "rta" || id === "__rta__";

function moveLines(budget, entry) {
  const n = namer(budget);
  const cat = (id) => (budget.categories || []).find((c) => c.id === id);
  const name = (id, month) => `${isRta(id) ? "Ready to Assign" : cat(id)?.name || n.category(id) || "a deleted category"}${!isRta(id) && month && month !== entry.month ? ` (${monthLabelShort(month)})` : ""}`;
  return (entry.entries || []).map((r) => {
    const back = isRta(r.to) && !isRta(r.from);
    const from = name(r.from, r.fromMonth), to = name(r.to, r.toMonth);
    const subject = back ? r.from : r.to;
    return {
      kind: entry.type === "cover" ? "cover" : "move",
      cat: isRta(subject) ? null : subject,
      title: back ? from : to,
      sub: back ? [{ text: "to " }, { name: to }] : [{ text: entry.type === "cover" ? "covered from " : "from " }, { name: from }],
      amount: fmt(Number(r.amount) || 0),
      facts: [["From", from], ["To", to], ["Amount", fmt(Number(r.amount) || 0)]],
    };
  });
}

function bankLines(budget, ev) {
  const rows = bankShown(ev);
  const word = { added: "New", updated: "Updated", removed: "Removed" };
  const lines = rows.map((r) => ({
    kind: "bank",
    tx: r.t === "transaction" ? r.id : null,
    title: displayName(budget, r.p) || r.p || "Transaction",
    sub: [{ text: [word[r.k], r.d ? friendlyDate(r.d) : ""].filter(Boolean).join(" · ") }],
    amount: r.amt != null ? fmt(r.amt) : "",
    facts: [],
  }));
  const more = bankRowsOf(ev)?.bankMore;
  if (more) lines.push({ kind: "bank", title: `…and ${more} more not listed`, sub: [], amount: "", facts: [] });
  return lines;
}

const value = (r) => {
  const read = (side) => (r.lines ? r.lines[side].join(", ") : r[side]) || "—";
  if (r.kind === "added") return read("after");
  if (r.kind === "removed") return read("before");
  return read("before") === read("after") ? read("after") : `${read("before")} → ${read("after")}`;
};

function txLine(budget, ev, info) {
  const strip = (o) => { if (!o) return o; const { _also, ...rest } = o; return rest; };
  const before = asSeen(strip(parse(ev.before))), after = asSeen(strip(parse(ev.after)));
  const now = (budget.transactions || []).find((t) => String(t.id) === String(ev.targetId));
  const t = { ...now, ...(before || {}), ...(after || {}) };
  if (ev.targetKind !== "transaction" || t.amount == null) return null;
  const n = namer(budget);
  const transfer = t.type === "transfer" || t.transferAccountId;
  const title = transfer ? `${n.account(t.accountId)} ↔ ${n.account(t.transferAccountId)}`
    : displayName(budget, t.originalPayee || t.payee) || t.payee || "No payee";
  const moved = before && after && before.categoryId !== after.categoryId && !after.splits?.length;
  const changed = info.changes[0]?.rows?.filter((r) => r.kind !== "same") || [];
  const catName = (id) => (id ? n.category(id) || "a deleted category" : "No category");
  let kind = "change", sub = [{ text: `Changed ${changed.map((r) => r.label.toLowerCase()).slice(0, 3).join(", ")}` }];
  if (!before) { kind = "added"; sub = [{ text: "Added" }, ...(t.categoryId ? [{ text: " · " }, { name: catName(t.categoryId) }] : [])]; }
  else if (!after) { kind = "deleted"; sub = [{ text: "Deleted" }]; }
  else if (moved) { kind = "recat"; sub = [{ name: catName(before.categoryId) }, { text: " → " }, { name: catName(after.categoryId) }]; }
  else if (!changed.length) return null;
  return {
    kind, tx: now ? now.id : null, cat: t.categoryId || null, title, sub,
    amount: fmt(Math.abs(Number(t.amount))),
    facts: [...(t.date ? [["Purchase date", friendlyDate(t.date)]] : []), ...(info.changes[0]?.rows || []).filter((r) => (before && after ? r.kind !== "same" : ["Account", "Memo", "Category"].includes(r.label))).map((r) => [r.label, value(r)])],
  };
}

/** One saved entry as lines: { kind, cat, tx, title, sub, amount, facts, note }. None when there is nothing to show. */
export function linesOf(budget, ev) {
  const info = describeEvent(ev, budget);
  if (info.hidden) return [];
  if (ev.source === "bank") {
    const lines = bankLines(budget, ev);
    return lines.length ? lines : [{ kind: "bank", title: info.text.replace(/^🏦 /u, ""), sub: [], amount: "", facts: [] }];
  }
  const move = moveEntryOf(parse(ev.after));
  if (move) return moveLines(budget, move);
  const one = info.changes.length === 1 && !info.incomplete ? txLine(budget, ev, info) : null;
  if (one) return [one];
  return [{
    kind: "other", cat: ev.targetKind === "category" ? ev.targetId : null, title: info.text, sub: [], amount: "",
    facts: info.changes.flatMap((c) => [...(info.changes.length > 1 ? [[c.text, ""]] : []), ...(c.rows || []).map((r) => [r.label, value(r)])]),
    note: info.incomplete ? "This older entry only saved the detail shown here." : "",
  }];
}

/** "Mick moved money", "Kelli recategorized 3". */
export function heading(events, lines) {
  const who = personOf(events[0]);
  if (who === "Bank sync") return who;
  const all = (...kinds) => lines.every((l) => kinds.includes(l.kind));
  const count = lines.length;
  const many = (one, more) => (count === 1 ? one : more);
  if (all("cover")) return `${who} covered overspending`;
  if (all("move", "cover")) return `${who} moved money`;
  if (all("recat")) return `${who} ${many("recategorized a purchase", `recategorized ${count}`)}`;
  if (all("added")) return `${who} ${many("added a purchase", `added ${count}`)}`;
  if (all("deleted")) return `${who} ${many("deleted a purchase", `deleted ${count}`)}`;
  return `${who} ${many("made a change", `made ${count} changes`)}`;
}
