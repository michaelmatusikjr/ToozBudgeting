// Settings › Budgets, Data and Notifications: budget list, new/rename/delete, backup, restore, factory reset and the bank notifications switch.
import { h, btn, openSheet, field, textInput, toast, bindContextMenu, btnRow } from "../../ui.js";
import { exportData, importData } from "../../store.js";
import { freshBudgetShell, copyCategories } from "../../mutate.js";
import { bankPushStatus, enableBankPush, disableBankPush, testBankPush } from "../../push.js";
import { canManageBudgetAccess, downloadActivityCsv } from "../../account.js";
import { openManageAccess } from "../access.js";
import { openActivity } from "../activity.js";
import { formatTime } from "../../time.js";

export function line(label, action, onClick, kind = "quiet") {
  const tone = label.startsWith("Reset") ? "danger" : kind;
  return h("div", { class: "line" }, h("span", { text: label }), btn(action, { kind: tone, onClick }));
}

export function budgetCard(ctx, b, archived) {
  const active = b.id === ctx.state.activeBudgetId;
  const ro = !!ctx.readOnly();
  const card = h("div", { class: `set-budget-card${active ? " on" : ""}${archived ? " archived" : ""}` });
  const meta = active
    ? "✓ Currently active"
    : (b.createdAt ? `Created ${formatTime(b.createdAt, { hour: undefined, minute: undefined })}` : "");
  const info = h("div", { class: "set-budget-info" },
    h("div", { class: "set-budget-name", text: b.name }),
    meta ? h("div", { class: `set-budget-meta${active ? " on" : ""}`, text: meta }) : null,
  );
  const actions = h("div", { class: "set-budget-actions" });
  if (archived) {
    if (!ro) {
      actions.append(
        btn("Restore", { kind: "good small", onClick: () => ctx.commit({ ...ctx.state, budgets: ctx.state.budgets.map((x) => x.id === b.id ? { ...x, archived: false } : x) }) }),
        btn("Delete", { kind: "ghost danger small", onClick: () => deleteBudget(ctx, b) }),
      );
    }
  } else if (!active && !ro) {
    actions.append(
      btn("Switch", { kind: "primary small", onClick: () => ctx.commit({ ...ctx.state, activeBudgetId: b.id, setupComplete: true }) }),
      btn("Archive", { kind: "ghost small", onClick: () => ctx.commit({ ...ctx.state, budgets: ctx.state.budgets.map((x) => x.id === b.id ? { ...x, archived: true } : x) }) }),
    );
  }
  card.append(info, actions);
  bindContextMenu(card, () => {
    const items = [{ label: "✏️ Rename", edit: true, onClick: () => renameBudget(ctx, b.id) }];
    if (canManageBudgetAccess(ctx.account, b.id)) {
      items.push({ label: "👥 Manage Access", onClick: () => openManageAccess(ctx, b) });
      items.push({ label: "📜 Activity", onClick: () => openActivity(ctx, { budget: b }) });
    }
    return items;
  }, { readOnly: ro });
  return card;
}

function deleteBudget(ctx, b) {
  if (b.id === ctx.state.activeBudgetId) return;
  const sheet = openSheet({
    title: "Delete Budget?",
    body: (host) => {
      host.append(
        h("div", { class: "set-factory-warn", text: `Permanently delete "${b.name}"? All of its accounts, categories, and transaction history will be gone for good.` }),
        h("div", { class: "set-factory-note", text: "Its activity log is kept for 30 days, then removed. Consider exporting a backup first (Data tab) if you might want this later." }),
        btn("📤 Export Activity first", { kind: "ghost", block: true, onClick: async () => {
          try {
            const { blob, filename } = await downloadActivityCsv(b.id);
            const url = URL.createObjectURL(blob);
            const a = h("a", { href: url, download: filename });
            document.body.append(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          } catch (e) { toast(e.message); }
        } }),
        btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Delete Permanently", kind: "danger", onClick: () => {
            const next = ctx.state.budgets.filter((x) => x.id !== b.id);
            ctx.commit({ ...ctx.state, budgets: next, activeBudgetId: ctx.state.activeBudgetId === b.id ? (next.find((x) => !x.archived)?.id || null) : ctx.state.activeBudgetId, setupComplete: next.some((x) => !x.archived) });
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
    title: "Rename Budget",
    closeLabel: "Discard",
    body: (host) => {
      const save = () => {
        const name = input.value.trim();
        err.textContent = "";
        if (!name) return;
        if (ctx.state.budgets.some((b) => b.id !== target.id && b.name.trim().toLowerCase() === name.toLowerCase())) {
          err.textContent = `A budget named "${name}" already exists. Choose a different name.`;
          return;
        }
        if (target.id === ctx.budget()?.id) ctx.updateBudget((b) => ({ ...b, name }));
        else ctx.commit({ ...ctx.state, budgets: ctx.state.budgets.map((b) => b.id === target.id ? { ...b, name } : b) });
        sheet.close();
      };
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
      host.append(field("New Name", input), err, btnRow(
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
    title: "Create New Budget",
    closeLabel: "Discard",
    body: (host) => {
      const sel = h("select", { class: "input" }, h("option", { value: "", text: "Select a budget..." }));
      for (const b of (ctx.state.budgets || []).filter((x) => !x.archived)) sel.append(h("option", { value: b.id, text: b.name }));
      const blank = btn("Start Completely Blank", { kind: "primary", block: true, disabled: true, onClick: () => create(true) });
      const copy = btn("Copy & Create", { kind: "good", block: true, disabled: true, onClick: () => create(false) });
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
        if (ctx.state.budgets.some((b) => b.name.trim().toLowerCase() === name.toLowerCase())) {
          err.textContent = `A budget named "${name}" already exists. Choose a different name.`;
          return;
        }
        if (!blankStart && !copyFrom) return;
        let b = freshBudgetShell(name, ctx.state.activeUserId);
        if (!blankStart) {
          const source = (ctx.state.budgets || []).find((x) => x.id === copyFrom);
          if (source) {
            const copied = copyCategories(source);
            b = { ...b, categoryGroups: copied.groups, categories: copied.categories };
          }
        }
        ctx.addBudget(b);
        sheet.close();
      };
      host.append(
        field("Budget Name", input),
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
export function importFile(ctx, errEl) {
  const input = h("input", { type: "file", accept: "application/json,.json" });
  input.addEventListener("change", async () => {
    const f = input.files?.[0]; if (!f) return;
    if (errEl) errEl.textContent = "";
    try {
      const parsed = JSON.parse(await f.text());
      if (!parsed || !Array.isArray(parsed.budgets)) {
        if (errEl) errEl.textContent = "This doesn't look like a ToozBudgeting backup file.";
        else toast("This doesn't look like a ToozBudgeting backup file.");
        return;
      }
      confirmRestore(ctx, parsed);
    } catch {
      const msg = "Couldn't read that file — make sure it's a ToozBudgeting backup (.json).";
      if (errEl) errEl.textContent = msg;
      else toast(msg);
    }
  });
  input.click();
}

function confirmRestore(ctx, parsed) {
  let data;
  try { data = parsed.budgets ? importData(parsed) : parsed; }
  catch (e) { toast(e.message || "Couldn't import that file"); return; }
  const n = (data.budgets || parsed.budgets || []).length;
  const sheet = openSheet({
    title: "Restore from Backup?",
    body: (host) => {
      host.append(
        h("div", { class: "set-factory-warn", text: `This will replace everything currently in ToozBudgeting with this backup (${n} budget${n !== 1 ? "s" : ""}).` }),
        h("div", { class: "set-factory-note", text: "This can’t be undone. Export a backup first (above) if you want to keep what’s here now." }),
        btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Restore Backup", kind: "danger", onClick: () => { ctx.restore(data); sheet.close(); toast("Backup restored"); } },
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
          : "This permanently erases everything in this copy of ToozBudgeting — all budgets, accounts, transactions, and settings — and reopens the setup wizard." }),
        h("div", { class: "set-factory-note", text: "This cannot be undone. Export a backup first (above) if you want to keep a copy." }),
        btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Erase Everything", kind: "danger", onClick: () => { sheet.close(); ctx.reset(); } },
        ),
      );
    },
  });
}

function upgrade(ctx, user) {
  const name = textInput({ value: user?.displayName?.startsWith("Guest-") ? "" : (user?.displayName || "") });
  const email = textInput({ type: "email", placeholder: "you@example.com" });
  const pass = textInput({ type: "password", placeholder: "At least 6 characters" });
  const err = h("p", { class: "error", text: "" });
  const sheet = openSheet({ title: "Save an account", body: (host) => {
    host.append(field("Display name", name), field("Email", email), field("Password", pass), err,
      btn("Save on this device", { block: true, onClick: () => {
        if (!name.value.trim() || !email.value.includes("@") || pass.value.length < 6) { err.textContent = "Name, a valid email, and a 6+ character password are required."; return; }
        ctx.saveUser({ ...user, displayName: name.value.trim(), email: email.value.trim(), passwordHash: pass.value, isGuest: false });
        sheet.close();
      }}));
  }});
}

/** Settings › Notifications: "New bank transactions" (closed-app Web Push from the bank server, per device). */
export async function bankPushControl(ctx) {
  const st = await bankPushStatus();
  const on = st.kind === "on" || st.kind === "error";
  const can = on || st.kind === "off";
  const toggle = h("input", { type: "checkbox", class: "tx-xfer-input", checked: on, disabled: !can, "aria-label": "New bank transactions" });
  toggle.addEventListener("change", async () => {
    toggle.disabled = true;
    const r = toggle.checked ? await enableBankPush() : await disableBankPush();
    if (!r.ok) toast(r.message || "Couldn’t change notifications");
    else toast(toggle.checked ? "You’ll get a notification for each new transaction" : "Transaction notifications are off");
    ctx.render();
  });
  const wrap = h("div", { class: "bank-push" },
    h("label", { class: `tx-xfer theme-night-toggle${on ? " on" : ""}` },
      h("span", { class: "theme-night-label" },
        h("span", { text: "New bank transactions" }),
        h("span", { class: "muted", text: st.text }),
      ),
      toggle,
      h("span", { class: "tx-xfer-track", "aria-hidden": "true" }, h("span", { class: "tx-xfer-knob" })),
    ),
  );
  if (st.kind === "on") {
    wrap.append(btn("Send a test notification", { block: true, kind: "ghost", onClick: async () => {
      const r = await testBankPush();
      toast(r.ok ? "Sent. It should arrive in a few seconds." : (r.message || "No devices got it. Turn notifications off and on again."));
    } }));
  }
  return wrap;
}
