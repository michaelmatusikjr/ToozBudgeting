// Guide Budgets cards: each budget, new, rename, access, archive and delete.
import { h, confirmModal, textInput, toast } from "../ui.js";
import { openPicker } from "../ui/picker.js";
import { canManageBudgetAccess, hasBudgetAccess, listBudgetAccess, listDeletedBudgets, budgetAccessControl } from "../account.js";
import { switchBudget, setArchived, removeBudget, renameTo, createBudget, exportActivity } from "../views/settings/data.js";
import { saveAccess } from "../views/access.js";
import { activityOf } from "./history.js";
import { newLabel, notifyOn, toggleNotify } from "../seen.js";
import { openSavedLocations } from "../spots.js";
import { row, link, primary, say, sub, fact, swRow } from "./parts.js";
import { loaded, stale } from "./load.js";

const ACCESS = [{ value: "owner", label: "Budget owner" }, { value: "spender", label: "Spender" }, { value: "none", label: "No access" }];
const card = (tab, title, body, more) => ({ tab, title, tight: true, body: body.filter(Boolean), ...more });
const mine = (ctx) => (ctx.state.budgets || []).filter((b) => hasBudgetAccess(ctx.account, b.id));
const find = (ctx, id) => mine(ctx).find((b) => b.id === id);

function nameCard(ctx, { tab, title, value = "", button, save }) {
  const input = textInput({ value, placeholder: "Budget name" });
  input.setAttribute("aria-label", "Budget name");
  const go = () => { const name = input.value.trim(); if (name) save(name); };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  return card(tab, title, [input, primary(button, go)], { bar: "cancel" });
}

export const BUDGETS = {
  setbudgets(ctx, s) {
    const all = mine(ctx);
    const open = all.filter((b) => !b.archived).sort((a, b) => (b.id === s.budget.id) - (a.id === s.budget.id));
    const away = all.filter((b) => b.archived);
    const owner = ctx.account?.token && loaded(ctx, `deleted:${ctx.account.me?.user?.id}`, async () => ((await listDeletedBudgets()).budgets || []));
    const deleted = (owner?.data || []).filter((r) => canManageBudgetAccess(ctx.account, r.id));
    const budgetRow = (b) => row(b.name, [b.id === s.budget.id ? "In use" : "", newLabel(ctx, b.id)].filter(Boolean).join(" · "), () => ctx.guideTo({ id: "bud", b: b.id }));
    return card("Budgets", "Budgets", [
      ...open.map(budgetRow),
      away.length ? sub("Archived") : null,
      ...away.map(budgetRow),
      deleted.length ? sub("Deleted (kept 30 days)") : null,
      ...deleted.map((r) => row(r.name || r.id, "Export activity", () => exportActivity(r.id), r.daysLeft == null ? "" : `${r.daysLeft} day${r.daysLeft === 1 ? "" : "s"} left`)),
      s.ro ? null : primary("New budget", () => ctx.guideTo({ id: "bnew", d: { name: "" } })),
      link(["Payees", () => ctx.guideTo({ id: "plist" })], ["Saved locations", () => openSavedLocations(ctx)]),
      ctx.account?.token ? link(["Activity history", () => ctx.guideTo({ id: "activity" })]) : null,
    ]);
  },

  bud(ctx, s, p) {
    const b = find(ctx, p.b);
    if (!b) return null;
    const active = b.id === s.budget.id;
    const manage = canManageBudgetAccess(ctx.account, b.id);
    const to = (id) => () => ctx.guideTo({ id, b: b.id });
    return card(b.name, b.name, [
      b.archived ? fact(["Status", "Archived"]) : active ? fact(["Status", "In use"]) : null,
      !b.archived && !active && !s.ro ? primary("Switch to this budget", () => { switchBudget(ctx, b.id); toast(`Switched to ${b.name}`); }) : null,
      b.archived ? null : row("Rename", "", to("bname")),
      manage ? row("Who can use it", "", () => ctx.guideTo({ id: "baccess", b: b.id, draft: {} })) : null,
      !b.archived && notifyOn(ctx, b.id) !== null ? swRow("Change alerts", "Tells you what others changed in this budget", notifyOn(ctx, b.id), () => toggleNotify(ctx, b.id)) : null,
      manage ? row("Activity", newLabel(ctx, b.id), () => ctx.guideTo({ id: "activity", f: activityOf(b.id) })) : null,
      b.archived && !s.ro ? primary("Restore", () => { setArchived(ctx, b.id, false); toast(`${b.name} restored`); }) : null,
      !b.archived && !active && !s.ro ? link(["Archive", () => { setArchived(ctx, b.id, true); toast(`${b.name} archived`); }]) : null,
      b.archived && !active && !s.ro ? link(["Delete", () => ctx.guideTo({ id: "bdel", b: b.id })]) : null,
      active && !b.archived ? say("Switch to another budget to archive this one.") : null,
    ]);
  },

  bname(ctx, s, p) {
    const b = find(ctx, p.b);
    if (!b) return null;
    return nameCard(ctx, { tab: "Rename", title: "Rename budget", value: b.name, button: "Save", save: (name) => {
      const why = renameTo(ctx, b.id, name);
      if (why) toast(why); else ctx.guideBack();
    } });
  },

  bnew(ctx, s, p) {
    return nameCard(ctx, { tab: "Name", title: "Name the new budget", value: p.d.name, button: "Next", save: (name) => {
      p.d.name = name;
      ctx.guideTo({ id: "bfrom", d: p.d });
    } });
  },

  bfrom(ctx, s, p) {
    const make = (from) => () => {
      const why = createBudget(ctx, p.d.name, from);
      if (why) { toast(why); ctx.guideBack(); return; }
      toast(`Created ${p.d.name}`);
      ctx.guideStart();
    };
    return card("Categories", "Start with which categories?", [
      row("Start completely blank", "", make("")),
      sub("Or copy them from"),
      ...mine(ctx).filter((b) => !b.archived).map((b) => row(b.name, "", make(b.id))),
    ]);
  },

  bdel(ctx, s, p) {
    const b = find(ctx, p.b);
    if (!b || !b.archived) return null;
    return card("Delete", `Delete ${b.name}?`, [
      say("All of its accounts, categories and transaction history will be gone for good. Its activity log is kept for 30 days, then removed."),
      ctx.account?.token ? row("Export activity first", "", () => exportActivity(b.id)) : null,
      h("div", { class: "gd-edit" }, h("button", { type: "button", class: "btn danger block", text: "Delete permanently", onclick: () => {
        removeBudget(ctx, b.id);
        toast(`Deleted ${b.name}`);
        ctx.guideCut(ctx.guideDepth() - 2);
      } })),
      link(["Keep it", () => ctx.guideBack()]),
    ], { bar: "cancel" });
  },

  baccess(ctx, s, p) {
    const b = find(ctx, p.b);
    if (!b) return null;
    const key = `access:${ctx.account?.me?.user?.id}:${b.id}`;
    const state = loaded(ctx, key, () => listBudgetAccess(b.id));
    const members = state.data?.members;
    if (!members) return card("Access", "Who can use it", [say(state.error || "Loading…")]);
    const original = Object.fromEntries(members.map((m) => [m.userId, m.role && m.role !== "none" ? m.role : "none"]));
    const draft = { ...original, ...p.draft };
    const nameOf = (m) => m.name || m.email || m.username;
    return card("Access", "Who can use it", [
      say("Budget owners edit everything here. Spenders add transactions and change only their own."),
      ...members.map((m) => {
        const ctrl = budgetAccessControl(m, members, draft);
        const label = ACCESS.find((a) => a.value === (draft[m.userId] === "member" ? "owner" : draft[m.userId])).label;
        return row(nameOf(m), label, () => (ctrl.disabled ? toast(ctrl.reason) : openPicker({ title: nameOf(m), options: ACCESS, value: draft[m.userId], noKeyboard: true, onPick: (v) => { if (v) { p.draft[m.userId] = v; ctx.render(); } } })));
      }),
      primary("Save", () => saveAccess(members, original, draft, b, () => { stale(key); ctx.guideBack(); })),
    ], { bar: "cancel" });
  },
};
