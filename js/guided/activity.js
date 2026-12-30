// Guide Activity cards.
import { h, btn, field, toast } from "../ui.js";
import { friendlyDate, friendlyError } from "../friendly.js";
import { listActivity, listMembers, downloadActivityCsv } from "../account.js";
import { activityWhen } from "../activityfmt.js";
import { formatTime } from "../time.js";
import { art, nameArt, stripEmoji, artForEmoji } from "../art.js";
import { ACTIONS, activityBudgets, mergeEvents, keepForOffline, savedActivity, triggerDownload } from "../views/activity.js";
import { heading, linesOf, sittings } from "./actlines.js";
import { viewActivity } from "../seen.js";
import { fact, sub } from "./parts.js";

export const activityOf = (budgetId) => ({ action: "", user: "", from: "", to: "", category: "", account: "", budgetId });
const filtered = (f) => Object.entries(f).some(([k, v]) => k !== "budgetId" && v);
const targets = (ctx, f) => activityBudgets(ctx).filter((b) => !f.budgetId || b.id === f.budgetId);
const budgetOf = (ctx, ev) => (ctx.budget()?.id === ev.budgetId ? ctx.budget() : (ctx.state?.budgets || []).find((x) => x.id === ev.budgetId)) || {};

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
      const events = mergeEvents([was?.events || [], ...pages]);
      await viewActivity(ctx, events, { whole: !filtered(f) });
      step.log = { events, next };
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

// ---------- lines ----------

const LEAD = /^((?:[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D\u20E3])+)\s*/u;

/** A category name as [drawing or emoji, words]: the icon gets its own column, so it never drifts from its name. */
function split(name) {
  const [a, b] = nameArt(name);
  if (b !== undefined) return [a, b];
  const m = LEAD.exec(name);
  if (!m) return [null, name];
  const drawn = artForEmoji(m[1]);
  return [drawn ? art(drawn) : m[1], name.slice(m[0].length) || name];
}
const bare = (name) => stripEmoji(split(name)[1]);

function iconOf(budget, line) {
  const name = (budget.categories || []).find((c) => c.id === line.cat)?.name;
  const own = name ? split(name)[0] : null;
  if (own) return own;
  if (line.title === "Ready to Assign" || line.kind === "bank") return art("accounts");
  return art({ recat: "tag", added: "plus", deleted: "trash", move: "swap", cover: "swap" }[line.kind] || "edit");
}

function lineRows(ctx, s, p, budget, line, key, unseen) {
  const open = p.open.has(key);
  const mine = line.tx && budget.id === s.budget.id && (budget.transactions || []).some((t) => t.id === line.tx);
  const title = line.cat && line.kind !== "recat" && !line.tx ? split(line.title)[1] : line.title;
  const more = h("div", { class: "gd-act-more" },
    ...line.facts.map(([k, v]) => fact([k, v])),
    line.note ? h("p", { class: "gd-say", text: line.note }) : null,
    mine ? h("button", { type: "button", class: "gd-short", text: "Open the transaction", onclick: () => ctx.guideTo({ id: "tx", tx: line.tx }) }) : null);
  more.hidden = !open;
  const expands = line.facts.length || line.note || mine;
  const row = h(expands ? "button" : "div", { class: `gd-act-line${unseen ? " unseen" : ""}` },
    h("span", { class: "gd-act-ico", "aria-hidden": "true" }, iconOf(budget, line)),
    h("span", { class: "gd-act-text" }, h("b", {}, title),
      line.sub.length ? h("small", {}, line.sub.map((x) => (x.name ? bare(x.name) : x.text)).join("")) : null),
    line.amount ? h("span", { class: "gd-act-amt", text: line.amount }) : null);
  if (expands) {
    row.type = "button";
    row.setAttribute("aria-expanded", String(open));
    // Toggled in place, so the list doesn't move under the finger.
    row.addEventListener("click", () => {
      more.hidden = !more.hidden;
      row.setAttribute("aria-expanded", String(!more.hidden));
      p.open[more.hidden ? "delete" : "add"](key);
    });
  }
  return [row, expands ? more : null];
}

const clock = (at) => formatTime(at, { year: undefined, month: undefined, day: undefined });

function sittingBox(ctx, s, p, run, many) {
  const budget = budgetOf(ctx, run[0]);
  const entries = run.map((ev) => ({ ev, lines: linesOf(budget, ev) })).filter((x) => x.lines.length);
  if (!entries.length) return null;
  const first = clock(entries.at(-1).ev.at), last = clock(entries[0].ev.at);
  const when = first === last ? last : `${first.replace(first.slice(-3) === last.slice(-3) ? / [AP]M$/ : /$^/, "")}–${last}`;
  return h("section", { class: "gd-act" },
    h("h3", {}, h("span", {}, heading(entries.map((x) => x.ev), entries.flatMap((x) => x.lines)), many ? h("small", { text: run[0].budgetName }) : null, entries.some((x) => x.ev.isNew) ? h("em", { class: "new-tag", text: "New" }) : null),
      h("time", { text: when })),
    entries.flatMap(({ ev, lines }) => lines.flatMap((line, i) => lineRows(ctx, s, p, budget, line, `${ev.budgetId}:${ev.id ?? ev.at}:${i}`, ev.isNew))));
}

// ---------- cards ----------

export function activityCard(ctx, s, p) {
  p.f ||= activityOf(s.budget.id);
  p.open ||= new Set();
  if (!p.log) load(ctx, p);
  const many = activityBudgets(ctx).length > 1 && !p.f.budgetId;
  const dateOf = (ev) => new Date(Number(ev.at)).toLocaleDateString("en-CA");
  let day = "";
  const boxes = sittings(p.log?.events || []).flatMap((run) => {
    const box = sittingBox(ctx, s, p, run, many);
    if (!box) return [];
    const d = dateOf(run[0]);
    const head = d === day ? null : h("h2", { class: "gd-day", text: friendlyDate(d) });
    day = d;
    return head ? [head, box] : [box];
  });
  const more = Object.values(p.log?.next || {}).some((c) => c.more);
  return {
    tab: "Activity",
    title: p.since ? "Changes since you last looked" : "Activity",
    say: !p.log ? "Loading…" : p.log.error || (p.log.savedAt ? `You're offline. This is from ${activityWhen(p.log.savedAt)}.` : boxes.length ? null : "Nothing matches."),
    body: [
      ...boxes,
      more ? h("div", { class: "gd-edit" }, btn("Show more", { block: true, kind: "ghost", onClick: () => load(ctx, p, true) })) : null,
    ].filter(Boolean),
    links: [p.since ? { label: "Show all activity", run: () => { p.since = false; p.log = null; ctx.render(); } } : { label: filtered(p.f) ? "Filters are on: change" : "Filter or export", to: { id: "actfilter", ref: p } }],
  };
}

export function filterCard(ctx, s, p) {
  const step = p.ref;
  const f = step.f;
  const set = (patch) => { step.f = { ...step.f, ...patch }; step.log = null; step.since = false; ctx.render(); };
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
