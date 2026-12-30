/**
 * Settings → Budgets → Activity log (WU-50).
 */
import { h, btn, openSheet, field, toast, btnRow } from "../ui.js";
import { formatTime } from "../time.js";
import { deviceGet, deviceSet } from "../store.js";
import { fmt } from "../util.js";
import { listActivity, downloadActivityCsv, listMembers, canManageBudgetAccess } from "../account.js";
import { activityEmoji, activityWhen, activityLine } from "../activityfmt.js";
import { moveEntryOf, moveRows } from "../movelog.js";
import { describeEvent } from "../activitytext.js";
import { openEventDetail } from "./activitydetail.js";
import { bankRowsOf, openBankSync } from "./banksyncdetail.js";
import { friendlyDate, friendlyError } from "../friendly.js";
import { viewActivity } from "../seen.js";

export const ACTIONS = [
  ["", "All actions"],
  ["categorized", "Categorized"],
  ["approved", "Approved"],
  ["assigned", "Assigned"],
  ["money-moved", "Moved money"],
  ["overspending-covered", "Covered overspending"],
  ["auto-assigned", "Auto-assigned"],
  ["freed-from-future", "Freed from future"],
  ["reconciled", "Reconciled"],
  ["unreconciled", "Unreconciled"],
  ["transfer-added", "Transfer added"],
  ["transfer-edited", "Transfer edited"],
  ["goal-changed", "Goal changed"],
  ["bank-import", "Bank sync"],
  ["transaction-added", "Transaction added"],
  ["transaction-edited", "Transaction edited"],
  ["transaction-deleted", "Transaction deleted"],
];

export { activityWhen, activityLine };

/** A steady colour per budget, so rows from different budgets are told apart at a glance. */
export function budgetHue(id) {
  let n = 0;
  for (const c of String(id || "")) n = (n * 31 + c.charCodeAt(0)) % 360;
  return n;
}

export function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Budgets whose activity this person may read: household Owners see every budget, budget Owners see theirs. */
export function activityBudgets(ctx) {
  return (ctx.state?.budgets || []).filter((b) => canManageBudgetAccess(ctx.account, b.id));
}

const ACT_CACHE = "activityCache";
const ACT_KEEP = 8;
const ACT_EVENTS = 100;
/** The last few activity lists stay on this device, so Activity still shows something offline. */
export async function keepForOffline(key, events, people) {
  const all = { ...((await deviceGet(ACT_CACHE)) || {}) };
  delete all[key];
  all[key] = { at: Date.now(), events: events.slice(0, ACT_EVENTS), people };
  const keys = Object.keys(all);
  for (const k of keys.slice(0, Math.max(0, keys.length - ACT_KEEP))) delete all[k];
  await deviceSet(ACT_CACHE, all);
}

/** The offline copy of the list these filters gave last. */
export const savedActivity = async (filters) => (await deviceGet(ACT_CACHE))?.[JSON.stringify(filters)];

/** Merge pages from several budgets, newest first. */
export function mergeEvents(lists) {
  return lists.flat().sort((x, y) => Number(y.at || 0) - Number(x.at || 0));
}

/**
 * The activity sheet. scope: { budget } (from Settings › Budgets: that budget, every person) or
 * { person } (from People: that person, in every budget the viewer may read). Same sheet, different starting filter.
 */
export function openActivity(ctx, scope) {
  const budget = scope?.budget || (scope?.id ? scope : null);
  const person = scope?.person || null;
  let since = scope?.since || null; // what others changed since this person last looked (js/othersbubble.js)
  const allowed = activityBudgets(ctx);
  const filters = { action: "", user: person?.userId || "", from: "", to: "", category: "", account: "", budgetId: budget?.id || "" };
  let events = [];
  let cursors = {}; // budgetId → { next, more }
  let people = [];
  let savedAt = null;
  const title = since ? "📜 Changes since you last looked" : !budget && !person ? "📜 Activity" : person ? `📜 Activity — ${person.name || person.email}` : `📜 Activity — ${budget?.name || "Budget"}`;
  openSheet({
    title,
    body: (host) => {
      const budgetsInView = () => (filters.budgetId ? allowed.filter((b) => b.id === filters.budgetId) : allowed);
      const offlineCopy = async () => {
        const saved = await savedActivity(filters);
        if (!saved) { host.replaceChildren(h("p", { class: "error", text: "Activity needs a connection." })); return; }
        events = saved.events; people = saved.people || people; cursors = {};
        savedAt = saved.at;
        render();
      };
      const paint = async ({ append = false } = {}) => {
        savedAt = null;
        if (since) { events = since; await viewActivity(ctx, events, { whole: true }); render(); return; }
        if (typeof navigator !== "undefined" && navigator.onLine === false) { await offlineCopy(); return; }
        if (!budgetsInView().length) {
          host.replaceChildren(h("p", { class: "hint", text: "You can see activity for budgets you own. A household owner can see every budget." }));
          return;
        }
        // Once the filters are on screen, dim them while loading instead of blanking the sheet (that flashed).
        if (!append) { cursors = {}; if (host.querySelector(".act-list, .act-who")) host.classList.add("act-busy"); else host.replaceChildren(h("p", { class: "hint", text: "Loading…" })); }
        try {
          if (!people.length) {
            try { people = (await listMembers()).members || []; } catch { people = []; }
          }
          const targets = budgetsInView().filter((b) => !append || cursors[b.id]?.more);
          const { budgetId: _b, ...q } = filters;
          void _b;
          const pages = await Promise.all(targets.map(async (b) => {
            const page = await listActivity(b.id, { ...q, before: append ? cursors[b.id]?.next : undefined });
            cursors[b.id] = { next: page.next || null, more: !!page.more };
            return (page.events || []).map((ev) => ({ ...ev, budgetId: b.id, budgetName: b.name }));
          }));
          events = mergeEvents([append ? events : [], ...pages]);
          await viewActivity(ctx, events, { whole: !Object.entries(q).some(([, v]) => v) });
          if (!append) keepForOffline(JSON.stringify(filters), events, people);
        } catch (e) {
          const offline = e.status === 0 || e.code === "OFFLINE" || /offline|connection/i.test(e.message || "");
          if (offline && !append) { await offlineCopy(); return; }
          host.classList.remove("act-busy");
          host.replaceChildren(h("p", { class: "error", text: offline ? "Activity needs a connection." : friendlyError(e) }));
          return;
        }
        render();
      };

      const render = () => {
        host.classList.remove("act-busy");
        const one = filters.budgetId ? allowed.find((b) => b.id === filters.budgetId) : null;
        const live = one && ctx.budget()?.id === one.id ? ctx.budget() : one;
        const cats = live?.categories || [];
        const accs = [...(live?.accounts || []), ...(live?.creditCards || [])];
        const kids = [];
        if (!since) {
        const actionSel = h("select", { class: "input" });
        for (const [v, label] of ACTIONS) actionSel.append(h("option", { value: v, text: label }));
        actionSel.value = filters.action || "";
        actionSel.addEventListener("change", () => { filters.action = actionSel.value; paint(); });
        kids.push(field("Action", actionSel));
        if (allowed.length > 1) {
          const budgetSel = h("select", { class: "input" });
          budgetSel.append(h("option", { value: "", text: "All budgets you can see" }));
          for (const b of allowed) budgetSel.append(h("option", { value: b.id, plain: b.name }));
          budgetSel.value = filters.budgetId || "";
          budgetSel.addEventListener("change", () => { filters.budgetId = budgetSel.value; filters.category = ""; filters.account = ""; paint(); });
          kids.push(field("Budget", budgetSel));
        }
        const who = h("div", { class: "hist-seg act-who", role: "group", "aria-label": "Who" });
        const choices = [["", "All"], ...people.map((p) => [p.userId, p.name || p.email]), ["bank", "Bank sync"]];
        for (const [v, label] of choices) {
          const b = h("button", { type: "button", class: `seg-btn${(filters.user || "") === v ? " on" : ""}`, text: label });
          b.addEventListener("click", () => { filters.user = v; who.querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("on", x === b)); paint(); });
          who.append(b);
        }
        kids.push(who);
        const fromEl = h("input", { class: "input", type: "date", value: filters.from ? new Date(Number(filters.from)).toLocaleDateString("en-CA") : "" });
        fromEl.addEventListener("change", () => { filters.from = fromEl.value ? new Date(fromEl.value + "T00:00:00").getTime() : ""; paint(); });
        const toEl = h("input", { class: "input", type: "date", value: filters.to ? new Date(Number(filters.to)).toLocaleDateString("en-CA") : "" });
        toEl.addEventListener("change", () => { filters.to = toEl.value ? new Date(toEl.value + "T23:59:59").getTime() : ""; paint(); });
        kids.push(field("From", fromEl), field("To", toEl));
        if (one) {
          const catSel = h("select", { class: "input", "data-no-keyboard": true });
          catSel.append(h("option", { value: "", text: "All categories" }));
          for (const c of cats) catSel.append(h("option", { value: c.id, plain: c.name }));
          catSel.value = filters.category || "";
          catSel.addEventListener("change", () => { filters.category = catSel.value; paint(); });
          const accSel = h("select", { class: "input" });
          accSel.append(h("option", { value: "", text: "All accounts" }));
          for (const a of accs.filter((x) => !x.archived)) accSel.append(h("option", { value: a.id, plain: a.name }));
          accSel.value = filters.account || "";
          accSel.addEventListener("change", () => { filters.account = accSel.value; paint(); });
          if (cats.length) kids.push(field("Category", catSel));
          if (accs.length) kids.push(field("Account", accSel));
          kids.push(btn("📤 Export CSV", { kind: "ghost", block: true, onClick: async () => {
            try {
              const { budgetId: _b, ...q } = filters;
              void _b;
              const { blob, filename } = await downloadActivityCsv(one.id, q);
              triggerDownload(blob, filename);
            } catch (e) { toast(friendlyError(e)); }
          } }));
        }
        }
        if (since) kids.push(btn("Show all activity", { kind: "ghost", block: true, onClick: () => { since = null; host.replaceChildren(); paint(); } }));
        if (savedAt) kids.push(h("p", { class: "hint", text: `You’re offline. This is the activity from ${activityWhen(savedAt)}.` }));
        const budgetOf = (ev) => (ctx.budget()?.id === ev.budgetId ? ctx.budget() : (ctx.state?.budgets || []).find((x) => x.id === ev.budgetId)) || {};
        // Entries where only bookkeeping changed (older versions logged them) would read as "nothing happened".
        const shown = events.filter((ev) => !describeEvent(ev, budgetOf(ev)).hidden);
        if (!shown.length) kids.push(h("p", { class: "hint", text: "No activity matches these filters." }));
        const list = h("div", { class: "act-list" });
        for (const ev of shown) {
          const row = h("button", { type: "button", class: `act-row line${ev.isNew ? " unseen" : ""}` });
          row.append(
            h("span", { class: "act-emoji", text: activityEmoji(ev.action, ev.source) }),
            h("span", { class: "act-text" },
              ev.isNew ? h("span", { class: "new-tag", text: "New" }) : null,
              h("span", { class: "act-line", text: activityLine(ev, budgetOf(ev)) }),
              ev.budgetName && allowed.length > 1
                ? h("span", { class: "act-budget", style: `--bh:${budgetHue(ev.budgetId)}`, plain: ev.budgetName }) : null),
          );
          const move = moveEntryOf(ev.after);
          if (move) {
            // A money move expands in place into each category, month and amount.
            const rows = moveRows(budgetOf(ev), move);
            const oneFrom = rows.length > 1 && rows.every((r) => r.from === rows[0].from) ? rows[0].from : "";
            const line = (r) => h("div", { class: "act-sub-row" },
              h("span", { class: "act-sub-name", text: oneFrom ? r.to : `${r.from} → ${r.to}` }), h("span", { class: "money", text: fmt(r.amount) }));
            const sub = h("div", { class: "act-sub", hidden: true },
              oneFrom ? h("div", { class: "act-sub-from", text: `From ${oneFrom}` }) : null, ...rows.slice(0, 9).map(line));
            if (rows.length > 9) {
              const more = h("button", { type: "button", class: "act-sub-more", text: `+ ${rows.length - 9} more` });
              more.addEventListener("click", (e) => { e.stopPropagation(); rows.slice(9).forEach((r) => sub.insertBefore(line(r), more)); more.remove(); });
              sub.append(more);
            }
            row.setAttribute("aria-expanded", "false");
            row.addEventListener("click", () => {
              sub.hidden = !sub.hidden;
              row.setAttribute("aria-expanded", String(!sub.hidden));
            });
            list.append(row, sub);
          } else {
            row.addEventListener("click", () => (bankRowsOf(ev) ? openBankSync(ctx, ev) : openEventDetail(ctx, ev, activityLine(ev, budgetOf(ev)))));
            list.append(row);
          }
        }
        kids.push(list);
        if (Object.values(cursors).some((c) => c.more)) kids.push(btn("Show more", { kind: "ghost", block: true, onClick: () => paint({ append: true }) }));
        host.replaceChildren(...kids);
      };

      paint();
    },
  });
}
