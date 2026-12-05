/**
 * Settings → Budgets → Manage Access for one budget (WU-49).
 */
import { h, btn, openSheet, field, toast, confirmDialog, btnRow } from "../ui.js?v=1120";
import {
  listBudgetAccess, setBudgetAccess, ROLE_LABEL, budgetAccessControl,
} from "../account.js?v=1120";
import { offlineSheet } from "../netui.js?v=1120";

const ACCESS_OPTIONS = [
  ["owner", "Owner"],
  ["member", "Member"],
  ["viewer", "View only"],
  ["none", "No access"],
];

function roleValue(role) {
  if (role == null || role === "" || role === "none") return "none";
  return role;
}

function labelOf(role) {
  const v = roleValue(role);
  if (v === "none") return "No access";
  return ROLE_LABEL[v] || v;
}

export function openManageAccess(ctx, budget) {
  const sheet = openSheet({
    title: `👥 Manage Access — ${budget.name}`,
    body: (host) => {
      host.replaceChildren(h("p", { class: "hint", text: "Loading…" }));
      const paint = async () => {
        if (offlineSheet(host, paint, "Offline · Who can see this budget is kept on the server, so changing it needs a connection. This opens by itself when you’re back online.")) return;
        host.replaceChildren(h("p", { class: "hint", text: "Loading…" }));
        let data;
        try { data = await listBudgetAccess(budget.id); }
        catch (e) { host.replaceChildren(h("p", { class: "error", text: e.message })); return; }
        const members = data.members || [];
        const draft = Object.fromEntries(members.map((m) => [m.userId, roleValue(m.role)]));
        const original = { ...draft };
        const render = () => {
          const kids = [h("p", { class: "hint", text: "Choose Owner, Member, View only, or No access for each person. Household Owners stay Owner." })];
          for (const m of members) {
            const ctrl = budgetAccessControl(m, members, draft);
            const sel = h("select", { class: "input", disabled: ctrl.disabled || null });
            for (const [v, label] of ACCESS_OPTIONS) sel.append(h("option", { value: v, text: label }));
            sel.value = draft[m.userId] || "none";
            if (!ctrl.disabled) {
              sel.addEventListener("change", () => { draft[m.userId] = sel.value; render(); });
            }
            const row = h("div", { class: "pair person" },
              h("span", {},
                h("strong", { text: m.name || m.email }),
                h("span", { class: "muted", text: m.email || "" }),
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
