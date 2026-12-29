// Guide past months and activity.
import { h, btn, field, toast, openPad } from "../ui.js";
import { fmt, fmtSigned, monthKey, monthLabel } from "../util.js";
import { friendlyDate, friendlyError } from "../friendly.js";
import { listActivity, listMembers, downloadActivityCsv } from "../account.js";
import { describeEvent } from "../activitytext.js";
import { activityWhen } from "../activityfmt.js";
import { moveEntryOf, moveRows } from "../movelog.js";
import { bankRowsOf, bankShown } from "../activitybank.js";
import { displayName } from "../payees.js";
import { commitAssigned } from "../views/budget/render.js";
import { budgetHistoryData, spentByCategory } from "../views/budget/history.js";
import { categoryHistoryData } from "../views/budget/cathistory.js";
import { ACTIONS, activityBudgets, mergeEvents, keepForOffline, savedActivity, triggerDownload } from "../views/activity.js";
import { big, row, who } from "./cards.js";
import { signedAmount } from "../txInfo.js";
import { fact, say as none, sub } from "./parts.js";

const day = (text) => h("h2", { class: "gd-day", text });

/** A month row per entry, newest first, under a heading for each year. */
const byYear = (rows, one, head) => [...rows].reverse().flatMap((r, i, all) => {
  const year = r.month.slice(0, 4);
  return [year === all[i - 1]?.month.slice(0, 4) ? null : day(head(year, rows.filter((x) => x.month.startsWith(year)))), one(r)];
}).filter(Boolean);
const total = (rows, key) => rows.reduce((n, r) => n + r[key], 0);

// ---------- Activity ----------

export const activityOf = (budgetId) => ({ action: "", user: "", from: "", to: "", category: "", account: "", budgetId });
const filtered = (f) => Object.entries(f).some(([k, v]) => k !== "budgetId" && v);
const targets = (ctx, f) => activityBudgets(ctx).filter((b) => !f.budgetId || b.id === f.budgetId);
const budgetOf = (ctx, ev) => (ctx.budget()?.id === ev.budgetId ? ctx.budget() : (ctx.state?.budgets || []).find((x) => x.id === ev.budgetId)) || {};
const sentence = (ctx, ev) => {
  const { text } = describeEvent(ev, budgetOf(ctx, ev));
  return ev.source === "bank" ? text : `${ev.person || "Someone"} ${text.replace(/^([A-Z])(?=[a-z])/, (c) => c.toLowerCase())}`;
};

/** Fills `step.log`, then repaints. The same offline copy as the Activity sheet. */
async function load(ctx, step, more = false) {
  if (step.busy) return;
  step.busy = true;
  const f = step.f;
  const was = more ? step.log : null;
  const offline = async (message) => {
    const saved = await savedActivity(f);
    step.log = saved ? { events: saved.events, next: {}, savedAt: saved.at } : { events: [], next: {}, error: message };
  };
  try {
    if (navigator.onLine === false) await offline("Activity needs a connection.");
    else {
      step.people ||= (await listMembers().catch(() => ({}))).members || [];
      const next = { ...was?.next };
      const { budgetId: _b, ...q } = f;
      void _b;
      const pages = await Promise.all(targets(ctx, f).filter((b) => !was || next[b.id]?.more).map(async (b) => {
        const page = await listActivity(b.id, { ...q, before: was ? next[b.id]?.next : undefined });
        next[b.id] = { next: page.next || null, more: !!page.more };
        return (page.events || []).map((ev) => ({ ...ev, budgetId: b.id, budgetName: b.name }));
      }));
      step.log = { events: mergeEvents([was?.events || [], ...pages]), next };
      if (!was) keepForOffline(JSON.stringify(f), step.log.events, step.people);
    }
  } catch (e) {
    if (was) toast(friendlyError(e));
    else await offline(friendlyError(e));
  }
  step.busy = false;
  // The filters may have changed while this was on its way.
  if (step.f !== f) { step.log = null; load(ctx, step); } else ctx.render();
}

function activityCard(ctx, s, p) {
  p.f ||= activityOf(s.budget.id);
  if (!p.log) load(ctx, p);
  const shown = (p.log?.events || []).filter((ev) => !describeEvent(ev, budgetOf(ctx, ev)).hidden);
  const many = activityBudgets(ctx).length > 1;
  const dateOf = (ev) => new Date(Number(ev.at)).toLocaleDateString("en-CA");
  const more = Object.values(p.log?.next || {}).some((c) => c.more);
  return {
    tab: "Activity",
    title: "Activity",
    say: !p.log ? "Loading…" : p.log.error || (p.log.savedAt ? `You're offline. This is from ${activityWhen(p.log.savedAt)}.` : shown.length ? null : "Nothing matches."),
    body: [
      ...shown.flatMap((ev, i) => [
        i && dateOf(ev) === dateOf(shown[i - 1]) ? null : day(friendlyDate(dateOf(ev))),
        h("button", { type: "button", class: "gd-row", onclick: () => ctx.guideTo({ id: "actentry", ev }) },
          h("span", {}, h("b", { text: sentence(ctx, ev) }),
            h("small", { text: [activityWhen(ev.at), many && !p.f.budgetId ? ev.budgetName : ""].filter(Boolean).join(" · ") }))),
      ]).filter(Boolean),
      more ? h("div", { class: "gd-edit" }, btn("Show more", { block: true, kind: "ghost", onClick: () => load(ctx, p, true) })) : null,
    ].filter(Boolean),
    links: [{ label: filtered(p.f) ? "Filters are on: change" : "Filter or export", to: { id: "actfilter", ref: p } }],
  };
}

/** One entry: what it was, then each changed field. */
function entryCard(ctx, s, p) {
  const ev = p.ev;
  const budget = budgetOf(ctx, ev);
  const { changes, incomplete } = describeEvent(ev, budget);
  const move = moveEntryOf(ev.after);
  const bank = bankRowsOf(ev);
  const value = (r) => {
    const read = (side) => (r.lines ? r.lines[side].join(", ") : r[side]) || "—";
    if (r.kind === "added") return read("after");
    if (r.kind === "removed") return read("before");
    return read("before") === read("after") ? read("after") : `${read("before")} → ${read("after")}`;
  };
  const mine = (r) => r.t === "transaction" && budget.id === s.budget.id && (budget.transactions || []).some((t) => t.id === r.id);
  const bankRow = (r) => {
    const title = displayName(budget, r.p) || r.p || "Transaction";
    const sub = [{ added: "New", updated: "Updated", removed: "Removed" }[r.k], r.d ? friendlyDate(r.d) : ""].filter(Boolean).join(" · ");
    const amount = r.amt != null ? fmt(r.amt) : "";
    return mine(r) ? row(ctx, { id: "tx", tx: r.id }, title, sub, amount) : fact([`${title} (${sub})`, amount]);
  };
  return {
    tab: "Entry",
    kicker: activityWhen(ev.at),
    title: sentence(ctx, ev),
    body: [
      ...(move ? moveRows(budget, move).map((r) => fact([`${r.from} → ${r.to}`, fmt(r.amount)])) : []),
      ...(bank ? bankShown(ev).map(bankRow) : []),
      bank?.bankMore ? none(`…and ${bank.bankMore} more not listed.`) : null,
      ...changes.flatMap((c) => [changes.length > 1 ? sub(c.text) : null, ...(c.rows || []).map((r) => fact([r.label, value(r)]))]),
      incomplete ? none("This older entry only saved the detail shown here.") : null,
    ].filter(Boolean),
  };
}

function filterCard(ctx, s, p) {
  const step = p.ref;
  const f = step.f;
  const set = (patch) => { step.f = { ...step.f, ...patch }; step.log = null; ctx.render(); };
  const select = (label, key, options, patch) => {
    const el = h("select", { class: "input", "data-no-keyboard": true });
    for (const [v, text] of options) el.append(h("option", { value: v, plain: text }));
    el.value = f[key] || "";
    el.addEventListener("change", () => set({ [key]: el.value, ...patch }));
    return field(label, el);
  };
  const date = (label, key, time) => {
    const el = h("input", { class: "input", type: "date", value: f[key] ? new Date(Number(f[key])).toLocaleDateString("en-CA") : "" });
    el.addEventListener("change", () => set({ [key]: el.value ? new Date(`${el.value}T${time}`).getTime() : "" }));
    return field(label, el);
  };
  const allowed = activityBudgets(ctx);
  const one = allowed.find((b) => b.id === f.budgetId);
  const live = one && ctx.budget()?.id === one.id ? ctx.budget() : one;
  const who = [["", "Everyone"], ...(step.people || []).map((m) => [m.userId, m.name || m.email]), ["bank", "Bank sync"]];
  const exportCsv = async () => {
    try {
      const { budgetId: _b, ...q } = f;
      void _b;
      const { blob, filename } = await downloadActivityCsv(one.id, q);
      triggerDownload(blob, filename);
    } catch (e) { toast(friendlyError(e)); }
  };
  return {
    tab: "Filter",
    // Filters apply as they are picked.
    bar: "back",
    title: "Show which activity?",
    body: [
      sub("Who"),
      h("div", { class: "gd-cats", role: "group", "aria-label": "Who" }, ...who.map(([v, text]) =>
        h("button", { type: "button", "aria-pressed": String((f.user || "") === v), text, onclick: () => set({ user: v }) }))),
      select("Action", "action", ACTIONS),
      allowed.length > 1 ? select("Budget", "budgetId", [["", "All budgets you can see"], ...allowed.map((b) => [b.id, b.name])], { category: "", account: "" }) : null,
      live?.categories?.length ? select("Category", "category", [["", "All categories"], ...live.categories.map((c) => [c.id, c.name])]) : null,
      live ? select("Account", "account", [["", "All accounts"], ...[...(live.accounts || []), ...(live.creditCards || [])].filter((a) => !a.archived).map((a) => [a.id, a.name])]) : null,
      date("From", "from", "00:00:00"),
      date("To", "to", "23:59:59"),
      h("div", { class: "gd-actions" },
        h("div", { class: "gd-edit" }, btn("Show results", { block: true, kind: "primary", onClick: () => ctx.guideBack() })),
        filtered(f) ? h("div", { class: "gd-edit" }, btn("Clear", { block: true, kind: "ghost", onClick: () => set(activityOf(f.budgetId)) })) : null),
      one ? h("div", { class: "gd-mores" }, h("button", { type: "button", class: "gd-short", text: "Export as CSV", onclick: exportCsv })) : null,
    ].filter(Boolean),
  };
}

// ---------- screens ----------

export const HISTORY = {
  past(ctx, s) {
    const today = monthKey();
    const rows = budgetHistoryData(ctx.budget(), today).filter((r) => r.month <= today);
    return {
      tab: "Past months",
      title: "Past months",
      say: "Spent, and what was left unassigned at the end of the month.",
      body: byYear(rows,
        (r) => h("button", { type: "button", class: "gd-row", onclick: () => ctx.guideTo({ id: "pastmonth", month: r.month }) },
          h("span", {}, h("b", { text: monthLabel(r.month) }), h("small", { text: r.month === today ? `This month · ${fmt(s.snap.free)} to assign` : `${fmt(r.trulyFree)} unassigned` })),
          h("span", { class: "gd-amt", text: fmt(r.spent) })),
        (year, mine) => `${year} · ${fmt(total(mine, "spent"))} spent`),
    };
  },

  pastmonth(ctx, s, p) {
    const r = budgetHistoryData(s.budget).find((x) => x.month === p.month);
    if (!r) return null;
    const cats = spentByCategory(s.budget, p.month).map(([id, n]) => ({ c: (s.budget.categories || []).find((c) => c.id === id), n }));
    return {
      tab: monthLabel(p.month),
      kicker: "Month",
      title: monthLabel(p.month),
      body: [big(`${fmt(r.spent)} spent`),
        r.starting ? fact(["Starting money", fmt(r.starting)]) : null,
        fact(["Income", fmt(r.income)]),
        fact(["Assigned", fmt(r.budgeted)]),
        // This month says what Plan my money says, after money already assigned to later months.
        fact(p.month === monthKey() ? ["Ready to assign", fmt(s.snap.free)] : ["Left unassigned at the end of the month", fmt(r.trulyFree)]),
        cats.length ? sub("By category") : null,
        ...cats.map(({ c, n }) => (!c ? fact(["No category", fmt(n)]) : row(ctx, { id: "cathist", cat: c.id }, c.name, c.archived ? "Archived" : null, fmt(n)))),
      ].filter(Boolean),
      links: s.ro ? [] : [{ label: "Change what was assigned", to: { id: "massign", m: p.month } }],
    };
  },

  massign(ctx, s, p) {
    const assigned = s.budget.monthlyBudgets?.[p.m] || {};
    return {
      tab: "Assigned",
      tight: true,
      kicker: monthLabel(p.m),
      title: "What was assigned",
      body: (s.budget.categories || []).filter((c) => !c.archived).map((c) => h("button", { type: "button", class: "gd-row", onclick: () => openPad({
        title: c.name, value: Number(assigned[c.id] || 0), onCommit: (n) => { commitAssigned(ctx, c, p.m, n); ctx.render(); } }) },
      h("span", { text: c.name }), h("span", { class: "gd-amt", text: fmt(Number(assigned[c.id] || 0)) }))),
    };
  },

  cathist(ctx, s, p) {
    const all = s.budget.categories || [];
    const of = p.group ? (s.budget.categoryGroups || []).find((g) => g.id === p.group) : all.find((c) => c.id === p.cat);
    if (!of) return null;
    // Archived categories stay in a group's history so past months still add up.
    const ids = p.group ? all.filter((c) => c.groupId === of.id).map((c) => c.id) : [of.id];
    const rows = categoryHistoryData(s.budget, ids).filter((r) => r.month <= monthKey());
    return {
      tab: "History",
      kicker: "History",
      title: of.name,
      say: "Spent each month, with what was assigned and left.",
      body: byYear(rows,
        (r) => h("button", { type: "button", class: "gd-row", onclick: () => ctx.guideTo({ id: "catmonth", cat: p.cat, group: p.group, month: r.month }) },
          h("span", {}, h("b", { text: monthLabel(r.month) }), h("small", { text: `Assigned ${fmt(r.assigned)} · Left ${fmt(r.available)}` })),
          h("span", { class: "gd-amt", text: fmt(r.spent) })),
        (year, mine) => `${year} · ${fmt(total(mine, "spent"))} spent`),
    };
  },

  /** One category's (or group's) month: its figures and only its transactions. */
  catmonth(ctx, s, p) {
    const all = s.budget.categories || [];
    const of = p.group ? (s.budget.categoryGroups || []).find((g) => g.id === p.group) : all.find((c) => c.id === p.cat);
    if (!of) return null;
    const ids = new Set(p.group ? all.filter((c) => c.groupId === of.id).map((c) => c.id) : [of.id]);
    const r = categoryHistoryData(s.budget, [...ids]).find((x) => x.month === p.month);
    if (!r) return null;
    const mine = (s.budget.transactions || []).filter((t) => String(t.date).startsWith(p.month) && t.categoryConfirmed !== false && (t.splits?.length ? t.splits.some((x) => ids.has(x.categoryId)) : ids.has(t.categoryId)))
      .reverse().sort((a, b) => b.date.localeCompare(a.date));
    // A split shows only the part that belongs here.
    const amount = (t) => (t.splits?.length ? fmtSigned(-t.splits.filter((x) => ids.has(x.categoryId)).reduce((n, x) => n + Number(x.amount), 0)) : signedAmount(s.budget, t));
    return {
      tab: monthLabel(p.month),
      kicker: of.name,
      title: monthLabel(p.month),
      body: [big(`${fmt(r.spent)} spent`),
        fact(["Assigned", fmt(r.assigned)]),
        fact(["Left", fmt(r.available)]),
        mine.length ? sub("Transactions") : none("No transactions this month."),
        ...mine.map((t) => row(ctx, { id: "tx", tx: t.id }, who(s.budget, t), friendlyDate(t.date), amount(t))),
      ],
    };
  },

  activity: activityCard,
  actentry: entryCard,
  actfilter: filterCard,
};
