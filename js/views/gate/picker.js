// Budget picker: after a fresh sign-in on a device, choose which budget to open (when there are two or more).
import { h } from "../../ui.js";
import { fmt, monthKey } from "../../util.js";
import { globalFree } from "../../calc.js";
import { BUDGET_ROLE_LABEL } from "../../account.js";
import { budgetChoices, pickerKey } from "../../pickbudget.js";
import { newBudget } from "../settings/data.js";

function roleOf(account, id) {
  if (!account?.token) return "";
  const r = account.me?.householdRole === "owner" ? "owner" : account.me?.access?.[id];
  return BUDGET_ROLE_LABEL[r] || "";
}

export function renderPicker(root, ctx) {
  const choices = budgetChoices(ctx.state, ctx.account);
  const open = (b) => {
    ctx.nav = "budget";
    ctx.commit({ ...ctx.state, activeBudgetId: b.id, setupComplete: true, pickBudget: false }, { undo: false });
  };
  const u = ctx.account?.me?.user || {};
  const who = u.displayName || u.name || u.email || "";
  const card = (b) => {
    const free = globalFree(b, monthKey());
    const meta = [roleOf(ctx.account, b.id), `Ready to Assign ${fmt(free)}`].filter(Boolean).join(" · ");
    return h("button", { class: "pick-card", type: "button", onclick: () => open(b) },
      h("span", { class: "pick-info" },
        h("span", { class: "pick-name", text: b.name }),
        h("span", { class: `pick-meta${free < -0.005 ? " neg" : ""}`, text: meta }),
      ),
      h("span", { class: "pick-go", "aria-hidden": "true", text: "›" }),
    );
  };
  root.append(h("main", { class: "gate gate-pick", "data-key": pickerKey(ctx.state, ctx.account) },
    h("div", { class: "gate-inner" },
      h("div", { class: "gate-brand" },
        h("img", { class: "gate-logo", src: "./icons/icon-192.png", alt: "", width: "64", height: "64" }),
        h("h1", { class: "pick-title", text: "Which budget?" }),
        h("p", { class: "gate-hint", text: `${who ? `Signed in as ${who}. ` : ""}You can switch any time in Settings.` }),
      ),
      h("div", { class: "pick-list" }, ...choices.map(card)),
      h("button", { class: "pick-new", type: "button", onclick: () => newBudget(ctx), text: "+ Start a new budget" }),
    ),
  ));
}
