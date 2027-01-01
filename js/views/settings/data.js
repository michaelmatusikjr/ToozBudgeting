// Settings › Budgets, Banks and Device: budgets, backup, restore, erase, bank alerts.
import { h, btn, openSheet, field, textInput, toast, bindContextMenu, openContextMenu, btnRow } from "../../ui.js";
import { exportData, importData } from "../../store.js";
import { freshBudgetShell, copyCategories } from "../../mutate.js";
import { canManageBudgetAccess, downloadActivityCsv } from "../../account.js";
import { openManageAccess } from "../access.js";
import { openActivity } from "../activity.js";
import { toggleRow } from "./pushprefs.js";
import { newLabel, notifyOn, toggleNotify } from "../../seen.js";
import { formatTime } from "../../time.js";

export function line(label, action, onClick, kind = "quiet") {
  const tone = label.startsWith("Reset") ? "danger" : kind;
  return h("div", { class: "line" }, h("span", { text: label }), btn(action, { kind: tone, onClick }));
}

export const switchBudget = (ctx, id) => ctx.commit({ ...ctx.state, activeBudgetId: id, setupComplete: true });
export const setArchived = (ctx, id, archived) => ctx.commit({ ...ctx.state, budgets: ctx.state.budgets.map((x) => x.id === id ? { ...x, archived } : x) });

/** Permanent. Callers confirm first; the budget in use is never removed. */
export function removeBudget(ctx, id) {
  if (id === ctx.state.activeBudgetId) return;
  const next = ctx.state.budgets.filter((x) => x.id !== id);
  ctx.commit({ ...ctx.state, budgets: next, setupComplete: next.some((x) => !x.archived) });
}

export async function exportActivity(id) {
  try {
    const { blob, filename } = await downloadActivityCsv(id);
    const url = URL.createObjectURL(blob);
    const a = h("a", { href: url, download: filename });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (e) { toast(e.message); }
}

const nameTaken = (ctx, name, but) => ctx.state.budgets.some((b) => b.id !== but && b.name.trim().toLowerCase() === name.toLowerCase());
const taken = (name) => `A budget named "${name}" already exists. Choose a different name.`;

/** Returns why it couldn't, or "" once renamed. */
export function renameTo(ctx, id, name) {
  if (nameTaken(ctx, name, id)) return taken(name);
  if (id === ctx.budget()?.id) ctx.updateBudget((b) => ({ ...b, name }));
  else ctx.commit({ ...ctx.state, budgets: ctx.state.budgets.map((b) => b.id === id ? { ...b, name } : b) });
  return "";
}

/** A new budget, blank or with `copyFrom`'s categories. Returns why it couldn't, or "". */
export function createBudget(ctx, name, copyFrom) {
  if (nameTaken(ctx, name)) return taken(name);
  let b = freshBudgetShell(name, ctx.state.activeUserId);
  const source = copyFrom && (ctx.state.budgets || []).find((x) => x.id === copyFrom);
  if (source) {
    const copied = copyCategories(source);
    b = { ...b, categoryGroups: copied.groups, categories: copied.categories };
  }
  ctx.addBudget(b);
  return "";
}

export function budgetCard(ctx, b, archived) {
  const active = b.id === ctx.state.activeBudgetId;
  const ro = !!ctx.readOnly();
  const card = h("div", { class: `set-budget-card${active ? " on" : ""}${archived ? " archived" : ""}` });
  const meta = active
    ? "✓ Currently active"
    : (b.createdAt ? `Created ${formatTime(b.createdAt, { hour: undefined, minute: undefined })}` : "");
  const nameEl = h("div", { class: "set-budget-name", text: b.name });
  const info = h("div", { class: "set-budget-info" },
    nameEl,
    meta ? h("div", { class: `set-budget-meta${active ? " on" : ""}`, text: meta }) : null,
    newLabel(ctx, b.id) ? h("div", { class: "set-budget-meta on", text: newLabel(ctx, b.id) }) : null,
  );
  const actions = h("div", { class: "set-budget-actions" });
  if (archived) {
    if (!ro) {
      actions.append(
        btn("Restore", { kind: "good small", onClick: () => setArchived(ctx, b.id, false) }),
        btn("Delete", { kind: "ghost danger small", onClick: () => deleteBudget(ctx, b) }),
      );
    }
  } else if (!active && !ro) {
    actions.append(
      btn("Switch", { kind: "primary small", onClick: () => switchBudget(ctx, b.id) }),
      btn("Archive", { kind: "ghost small", onClick: () => setArchived(ctx, b.id, true) }),
    );
  }
  if (!archived) {
    // The card opens the budget's own screen; its buttons keep their own jobs.
    card.classList.add("opens");
    nameEl.append(h("span", { class: "set-budget-go", text: " ›", "aria-hidden": "true" }));
    info.setAttribute("role", "button");
    info.setAttribute("tabindex", "0");
    info.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openBudget(ctx, b.id); } });
    card.addEventListener("click", (e) => { if (!e.target.closest("button")) openBudget(ctx, b.id); });
  }
  const menu = () => {
    const items = [{ label: "✏️ Rename", edit: true, onClick: () => renameBudget(ctx, b.id) }];
    if (canManageBudgetAccess(ctx.account, b.id)) {
      items.push({ label: "👥 Manage access", onClick: () => openManageAccess(ctx, b) });
      items.push({ label: "📜 Activity", onClick: () => openActivity(ctx, { budget: b }) });
    }
    return items;
  };
  // A visible button: these actions used to be reachable only by pressing and holding the card.
  const more = h("button", { type: "button", class: "set-budget-more", "aria-label": `Actions for ${b.name}`, text: "⋯", onclick: (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    openContextMenu(menu(), { readOnly: ro, at: { x: r.left, y: r.bottom + 4 } });
  } });
  actions.append(more);
  card.append(info, actions);
  bindContextMenu(card, menu, { readOnly: ro });
  return card;
}

/** One budget's own screen: its change alert switch and what can be done with it. */
function openBudget(ctx, id) {
  const find = () => (ctx.state.budgets || []).find((x) => x.id === id);
  if (!find()) return;
  const sheet = openSheet({
    title: find().name,
    body: (host) => {
      const paint = () => {
        const b = find();
        const active = id === ctx.state.activeBudgetId;
        const ro = !!ctx.readOnly();
        const on = notifyOn(ctx, id);
        const then = (go) => () => { sheet.close(); go(); };
        const act = (label, go, kind = "ghost") => btn(label, { kind, block: true, onClick: then(go) });
        host.replaceChildren(...[
          active ? h("div", { class: "set-budget-meta on", text: "✓ Currently active" }) : null,
          on !== null ? h("div", { class: "set-card set-budget-alerts" }, toggleRow("Change alerts", "Tells you what others changed", on, () => toggleNotify(ctx, id).then(paint))) : null,
          !active && !ro ? act("Switch to this budget", () => switchBudget(ctx, id), "primary") : null,
          !ro ? act("✏️ Rename", () => renameBudget(ctx, id)) : null,
          canManageBudgetAccess(ctx.account, id) ? act("👥 Manage access", () => openManageAccess(ctx, b)) : null,
          canManageBudgetAccess(ctx.account, id) ? act("📜 Activity", () => openActivity(ctx, { budget: b })) : null,
          !active && !ro ? act("Archive", () => setArchived(ctx, id, true)) : null,
        ].filter(Boolean));
      };
      paint();
    },
  });
}

function deleteBudget(ctx, b) {
  if (b.id === ctx.state.activeBudgetId) return;
  const sheet = openSheet({
    title: "Delete Budget?",
    body: (host) => {
      host.append(
        h("div", { class: "set-factory-warn", text: `Permanently delete "${b.name}"? All of its accounts, categories, and transaction history will be gone for good.` }),
        h("div", { class: "set-factory-note", text: "Its activity log is kept for 30 days, then removed. Consider exporting a backup first (Budgets tab) if you might want this later." }),
        btn("📤 Export activity first", { kind: "ghost", block: true, onClick: () => exportActivity(b.id) }),
        btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Delete permanently", kind: "danger", onClick: () => {
            removeBudget(ctx, b.id);
            sheet.close();
          } },
        ),
      );
    },
  });
}

export function renameBudget(ctx, id) {
  const target = (ctx.state.budgets || []).find((b) => b.id === (id || ctx.budget()?.id));
  if (!target) return;
  const input = textInput({ value: target.name, placeholder: "Budget name" });
  const err = h("div", { class: "set-budget-err" });
  const sheet = openSheet({
    title: "Rename budget",
    closeLabel: "Discard",
    body: (host) => {
      const save = () => {
        const name = input.value.trim();
        err.textContent = "";
        if (!name) return;
        const why = renameTo(ctx, target.id, name);
        if (why) { err.textContent = why; return; }
        sheet.close();
      };
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
      host.append(field("New name", input), err, btnRow(
        { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
        { label: "Save", onClick: save },
      ));
      input.focus();
    },
  });
}

export function newBudget(ctx) {
  const input = textInput({ placeholder: "e.g. Business Budget..." });
  let copyFrom = "";
  const err = h("div", { class: "set-budget-err" });
  const sheet = openSheet({
    title: "Create new budget",
    closeLabel: "Discard",
    body: (host) => {
      const sel = h("select", { class: "input" }, h("option", { value: "", text: "Select a budget..." }));
      for (const b of (ctx.state.budgets || []).filter((x) => !x.archived)) sel.append(h("option", { value: b.id, plain: b.name }));
      const blank = btn("Start completely blank", { kind: "primary", block: true, disabled: true, onClick: () => create(true) });
      const copy = btn("Copy & create", { kind: "good", block: true, disabled: true, onClick: () => create(false) });
      const sync = () => {
        const named = !!input.value.trim();
        blank.disabled = !named;
        copy.disabled = !named || !copyFrom;
      };
      sel.addEventListener("change", () => { copyFrom = sel.value; sync(); });
      input.addEventListener("input", sync);
      const create = (blankStart) => {
        const name = input.value.trim();
        err.textContent = "";
        if (!name) return;
        if (!blankStart && !copyFrom) return;
        const why = createBudget(ctx, name, blankStart ? "" : copyFrom);
        if (why) { err.textContent = why; return; }
        sheet.close();
      };
      host.append(
        field("Budget name", input),
        err,
        blank,
        h("div", { class: "set-or", text: "— or —" }),
        field("Copy categories from", sel),
        copy,
      );
      input.focus();
    },
  });
}

export function download(ctx) {
  const data = exportData(ctx.state);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = h("a", { href: URL.createObjectURL(blob), download: `toozbudgeting-backup-${todayStampIso()}.json` });
  a.click();
  toast("Backup downloaded");
}
function todayStampIso() {
  return new Date().toISOString().slice(0, 10);
}
export function importFile(ctx, errEl, confirm = (parsed) => confirmRestore(ctx, parsed)) {
  const input = h("input", { type: "file", accept: "application/json,.json" });
  input.addEventListener("change", async () => {
    const f = input.files?.[0]; if (!f) return;
    if (errEl) errEl.textContent = "";
    try {
      const parsed = JSON.parse(await f.text());
      if (!parsed || !Array.isArray(parsed.budgets)) {
        if (errEl) errEl.textContent = "This doesn't look like a ToozBudget backup file.";
        else toast("This doesn't look like a ToozBudget backup file.");
        return;
      }
      confirm(parsed);
    } catch {
      const msg = "Couldn't read that file — make sure it's a ToozBudget backup (.json).";
      if (errEl) errEl.textContent = msg;
      else toast(msg);
    }
  });
  input.click();
}

/** What Undo can still do after a restore or an erase, said the same on the Guide's cards. */
export const UNDO_RESTORE = "Undo can bring back what’s here now, until the app closes or a change syncs in.";
export const undoErase = (ctx) => (ctx.account?.token
  ? "Undo can’t bring this back. Signing in again does."
  : "Once you’ve set up a budget again, Undo can bring this one back, until the app closes.");

function confirmRestore(ctx, parsed) {
  let data;
  try { data = parsed.budgets ? importData(parsed) : parsed; }
  catch (e) { toast(e.message || "Couldn't import that file"); return; }
  const n = (data.budgets || parsed.budgets || []).length;
  const sheet = openSheet({
    title: "Restore from Backup?",
    body: (host) => {
      host.append(
        h("div", { class: "set-factory-warn", text: `This will replace everything currently in ToozBudget with this backup (${n} budget${n !== 1 ? "s" : ""}).` }),
        h("div", { class: "set-factory-note", text: `${UNDO_RESTORE} Export a backup first (Settings › Budgets) to be safe.` }),
        btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Restore backup", kind: "danger", onClick: () => { ctx.restore(data); sheet.close(); toast("Backup restored"); } },
        ),
      );
    },
  });
}

export function factoryReset(ctx) {
  const signedIn = !!ctx.account?.token;
  const sheet = openSheet({
    title: "Factory Reset?",
    body: (host) => {
      host.append(
        h("div", { class: "set-factory-warn", text: signedIn
          ? "This signs this device out and erases the budgets on this device, then reopens the setup wizard. Your household’s budget stays safe on the server."
          : "This permanently erases everything in this copy of ToozBudget — all budgets, accounts, transactions, and settings — and reopens the setup wizard." }),
        h("div", { class: "set-factory-note", text: `${undoErase(ctx)} Export a backup first (Settings › Budgets) if you want to keep a copy.` }),
        btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Erase everything", kind: "danger", onClick: () => { sheet.close(); ctx.reset(); } },
        ),
      );
    },
  });
}
