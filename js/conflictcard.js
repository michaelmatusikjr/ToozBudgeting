// The changes-disagree card.
import { h, openSheet, btn, toast } from "./ui.js";
import { subscribe } from "./store.js";
import { canManageBudgetAccess } from "./account.js";
import { settle } from "./conflicts.js";
import { conflictTitle, conflictChoices, consequences } from "./conflicttext.js";

let ctx = null, open = false, later = false, timer = null;
const mine = () => !ctx.account?.token || canManageBudgetAccess(ctx.account, ctx.budget()?.id);
const waiting = () => ctx.budget()?.conflicts || [];

export function startConflicts(context) {
  ctx = context;
  subscribe(() => soon());
  // "Next time an owner opens the budget": coming back to the app counts.
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { later = false; soon(); } });
  soon();
  return () => soon();
}

function soon(ms = 900) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (open || later || !waiting().length || !mine() || ctx.state.pickBudget) return;
    if (document.querySelector(".scrim, .srch, .dock-host, iframe[id^='plaid']")) { soon(3000); return; }
    openConflicts(ctx);
  }, ms);
}

export function openConflicts(context) {
  ctx ||= context;
  if (!waiting().length) return;
  if (!mine()) { toast("A budget owner will decide this."); return; }
  open = true;
  let picked = 0;
  const sheet = openSheet({
    title: "Two changes disagree",
    onClose: () => { open = false; later = true; },
    body: (host) => paint(host),
  });
  function paint(host) {
    const budget = ctx.budget(), list = waiting(), c = list[0];
    if (!c) { sheet?.close(); return; }
    const labels = conflictChoices(budget, c);
    const option = (i, who, lines) => h("button", { type: "button", class: `conf-opt${picked === i ? " on" : ""}`, "aria-pressed": picked === i, onclick: () => { picked = i; paint(host); } },
      h("span", { class: "conf-who", text: who }), h("strong", { text: labels[i] }), ...lines.map((t) => h("span", { class: "conf-does", text: t })));
    host.replaceChildren(
      h("p", { class: "conf-count", text: `1 of ${list.length}` }),
      h("h3", { class: "conf-what", text: conflictTitle(budget, c) }),
      option(0, "As it shows now", ["Nothing changes."]),
      option(1, c.by ? `${c.by}'s other change` : "The other change", consequences(budget, c)),
      btn("Keep this one", { kind: "primary", onClick: () => {
        const other = picked === 1;
        picked = 0;
        ctx.updateBudget((b) => settle(b, c.id, other));
        if (waiting().length) paint(host); else { sheet.close(); later = false; }
      } }),
      btn("Decide later", { kind: "ghost", onClick: () => sheet.close() }),
    );
  }
}
