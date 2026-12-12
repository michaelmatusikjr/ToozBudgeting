/**
 * Settings → Budgets → Manage Access for one budget (WU-49).
 */
import { h, btn, openSheet, field, toast, confirmDialog, btnRow } from "../ui.js";
import {
  listBudgetAccess, setBudgetAccess, BUDGET_ROLE_LABEL, budgetAccessControl,
} from "../account.js";

// Member works like Owner inside a budget, and View only is no longer offered; people who already have either keep it.
const ACCESS_OPTIONS = [
  ["owner", "Budget owner"],
  ["spender", "Spender"],
  ["none", "No access"],
];
const LEGACY_OPTIONS = { member: "Member (edits)", viewer: "View only" };

function roleValue(role) {
  if (role == null || role === "" || role === "none") return "none";
  return role;
}

function labelOf(role) {
  const v = roleValue(role);
  if (v === "none") return "No access";
  return BUDGET_ROLE_LABEL[v] || v;
}

export function openManageAccess(ctx, budget) {
  const sheet = openSheet({
    title: `👥 Manage Access — ${budget.name}`,
    body: (host) => {
      host.replaceChildren(h("p", { class: "hint", text: "Loading…" }));
      const paint = async () => {
        let data;
        try { data = await listBudgetAccess(budget.id); }
        catch (e) { host.replaceChildren(h("p", { class: "error", text: e.message })); return; }
        const members = data.members || [];
        const draft = Object.fromEntries(members.map((m) => [m.userId, roleValue(m.role)]));
        const original = { ...draft };
        const render = () => {
          const kids = [h("p", { class: "hint", text: "Budget owners edit everything here. Spenders add transactions and change only their own. Account owners are always Budget owner." })];
          for (const m of members) {
            const ctrl = budgetAccessControl(m, members, draft);
            const sel = h("select", { class: "input", disabled: ctrl.disabled || null });
            for (const [v, label] of ACCESS_OPTIONS) sel.append(h("option", { value: v, text: label }));
            const had = original[m.userId];
            if (LEGACY_OPTIONS[had]) sel.append(h("option", { value: had, text: LEGACY_OPTIONS[had] }));
            sel.value = draft[m.userId] || "none";
            if (!ctrl.disabled) {
              sel.addEventListener("change", () => { draft[m.userId] = sel.value; render(); });
            }
            const row = h("div", { class: "pair person" },
              h("span", {},
                h("strong", { text: m.name || m.email || m.username }),
                h("span", { class: "muted", text: m.email || (m.username ? "@" + m.username : "") }),
              ),
              field("Access", sel),
            );
            if (ctrl.reason && ctrl.disabled) row.append(h("p", { class: "hint", text: ctrl.reason }));
            kids.push(row);
          }
          kids.push(btnRow(
            { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
            { label: "Save", kind: "primary", onClick: () => save(members, original, draft, sheet, budget, ctx) },
          ));
          host.replaceChildren(...kids);
        };
        render();
      };
      paint();
    },
  });
}

async function save(members, original, draft, sheet, budget, ctx) {
  const removed = members.filter((m) => original[m.userId] !== "none" && original[m.userId] != null && draft[m.userId] === "none" && !m.locked);
  const apply = async () => {
    const access = {};
    for (const m of members) {
      if (m.locked) continue;
      access[m.userId] = draft[m.userId] === "none" ? null : draft[m.userId];
    }
    try {
      await setBudgetAccess(budget.id, access);
      toast("Access saved");
      sheet.close();
      ctx.render();
    } catch (e) { toast(e.message); }
  };
  if (!removed.length) { await apply(); return; }
  const first = removed[0];
  const message = removed.length === 1
    ? `${first.name} will no longer see ${budget.name}. Data on their devices is removed next time they sync.`
    : removed.map((m) => m.name).join(", ") + ` will no longer see ${budget.name}. Data on their devices is removed next time they sync.`;
  confirmDialog({
    title: "Remove access?",
    message,
    confirm: "Remove access",
    danger: true,
    onConfirm: () => apply(),
  });
}
