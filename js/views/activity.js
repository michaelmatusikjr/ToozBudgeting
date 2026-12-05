/**
 * Settings → Budgets → Activity log (WU-50).
 */
import { h, btn, openSheet, field, toast, btnRow } from "../ui.js?v=1100";
import { formatTime } from "../time.js?v=1100";
import { fmt } from "../util.js?v=1100";
import { listActivity, downloadActivityCsv, listMembers } from "../account.js?v=1100";
import { activityEmoji } from "../activityfmt.js?v=1100";

const ACTIONS = [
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

export function activityWhen(at) {
  return formatTime(at, { year: undefined });
}

export function activityLine(event) {
  const person = event.person || "Someone";
  const label = event.label || event.action || "made a change";
  const amt = event.amount != null && event.amount !== "" ? ` · ${fmt(event.amount)}` : "";
  const when = activityWhen(event.at);
  return `${person} ${label}${amt}${when ? " · " + when : ""}`;
}

function initial(name) {
  return String(name || "?").trim().charAt(0).toUpperCase() || "?";
}

function parseMaybe(raw) {
  if (raw == null || raw === "") return "";
  if (typeof raw === "object") return JSON.stringify(raw, null, 2);
  const s = String(raw);
  try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; }
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openActivity(ctx, budget) {
  const filters = { action: "", user: "", from: "", to: "", category: "", account: "" };
  let events = [];
  let more = false;
  let next = null;
  let people = [];
  const sheet = openSheet({
    title: `📜 Activity — ${budget.name}`,
    body: (host) => {
      const paint = async ({ append = false } = {}) => {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          host.replaceChildren(h("p", { class: "error", text: "Activity needs a connection." }));
          return;
        }
        if (!append) host.replaceChildren(h("p", { class: "hint", text: "Loading…" }));
        try {
          if (!people.length) {
            try { people = (await listMembers()).members || []; } catch { people = []; }
          }
          const page = await listActivity(budget.id, { ...filters, before: append ? next : undefined });
          events = append ? events.concat(page.events || []) : (page.events || []);
          more = !!page.more;
          next = page.next || null;
        } catch (e) {
          const offline = e.code === "OFFLINE" || /offline|connection/i.test(e.message || "");
          host.replaceChildren(h("p", { class: "error", text: offline ? "Activity needs a connection." : e.message }));
          return;
        }
        render();
      };

      const render = () => {
        const cats = (ctx.budget()?.id === budget.id ? ctx.budget()?.categories : budget.categories) || [];
        const accs = [
          ...((ctx.budget()?.id === budget.id ? ctx.budget()?.accounts : budget.accounts) || []),
          ...((ctx.budget()?.id === budget.id ? ctx.budget()?.creditCards : budget.creditCards) || []),
        ];
        const kids = [];
        const actionSel = h("select", { class: "input" });
        for (const [v, label] of ACTIONS) actionSel.append(h("option", { value: v, text: label }));
        actionSel.value = filters.action || "";
        actionSel.addEventListener("change", () => { filters.action = actionSel.value; paint(); });
        const personSel = h("select", { class: "input" });
        personSel.append(h("option", { value: "", text: "All people" }));
        for (const p of people) personSel.append(h("option", { value: p.userId, text: p.name || p.email }));
        personSel.value = filters.user || "";
        personSel.addEventListener("change", () => { filters.user = personSel.value; paint(); });
        const fromEl = h("input", { class: "input", type: "date", value: filters.from || "" });
        fromEl.addEventListener("change", () => { filters.from = fromEl.value ? new Date(fromEl.value + "T00:00:00").getTime() : ""; paint(); });
        const toEl = h("input", { class: "input", type: "date", value: filters.to ? new Date(Number(filters.to)).toISOString().slice(0, 10) : "" });
        toEl.addEventListener("change", () => { filters.to = toEl.value ? new Date(toEl.value + "T23:59:59").getTime() : ""; paint(); });
        const catSel = h("select", { class: "input" });
        catSel.append(h("option", { value: "", text: "All categories" }));
        for (const c of cats) catSel.append(h("option", { value: c.id, text: c.name }));
        catSel.value = filters.category || "";
        catSel.addEventListener("change", () => { filters.category = catSel.value; paint(); });
        const accSel = h("select", { class: "input" });
        accSel.append(h("option", { value: "", text: "All accounts" }));
        for (const a of accs.filter((x) => !x.archived)) accSel.append(h("option", { value: a.id, text: a.name }));
        accSel.value = filters.account || "";
        accSel.addEventListener("change", () => { filters.account = accSel.value; paint(); });
        kids.push(
          field("Action", actionSel),
          field("Person", personSel),
          field("From", fromEl),
          field("To", toEl),
        );
        if (cats.length) kids.push(field("Category", catSel));
        if (accs.length) kids.push(field("Account", accSel));
        kids.push(btn("📤 Export CSV", { kind: "ghost", block: true, onClick: async () => {
          try {
            const { blob, filename } = await downloadActivityCsv(budget.id, filters);
            triggerDownload(blob, filename);
          } catch (e) { toast(e.message); }
        } }));
        if (!events.length) kids.push(h("p", { class: "hint", text: "No activity matches these filters." }));
        const list = h("div", { class: "act-list" });
        for (const ev of events) {
          const row = h("button", { type: "button", class: "act-row line" });
          row.append(
            h("span", { class: "avatar", style: "width:28px;height:28px", text: initial(ev.person) }),
            h("span", { class: "act-emoji", text: activityEmoji(ev.action, ev.source) }),
            h("span", { class: "act-text", text: activityLine(ev) }),
          );
          row.addEventListener("click", () => openEvent(ev));
          list.append(row);
        }
        kids.push(list);
        if (more) kids.push(btn("Show more", { kind: "ghost", block: true, onClick: () => paint({ append: true }) }));
        host.replaceChildren(...kids);
      };

      paint();
    },
  });
}

function openEvent(ev) {
  openSheet({
    title: ev.label || ev.action || "Activity",
    body: (host) => {
      host.append(
        h("p", { class: "lede", text: activityLine(ev) }),
        field("Before", h("pre", { class: "act-json", text: parseMaybe(ev.before) || "—" })),
        field("After", h("pre", { class: "act-json", text: parseMaybe(ev.after) || "—" })),
      );
    },
  });
}
