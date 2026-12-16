// Demo mode: a throwaway budget held only in memory, so nothing in it is saved, synced or kept after the app closes.
import { h, btn } from "./ui.js";
import { setSaveBlocked } from "./store.js";
import { buildDemoBudget } from "./demo/data.js";
import { monthKey } from "./util.js";
import { normalizeBudget } from "./mutate.js";

export function enterDemo(ctx) {
  if (ctx.demo) return;
  // Same loader as a real budget, so new defaults added to the app reach the demo without editing the demo data.
  const budget = normalizeBudget(buildDemoBudget());
  ctx.realState = ctx.state;
  ctx.demo = true;
  setSaveBlocked(true);
  ctx.state = { ...ctx.state, setupComplete: true, pickBudget: false, budgets: [budget], activeBudgetId: budget.id };
  ctx.clearHistory();
  ctx.nav = "budget";
  ctx.month = monthKey();
  ctx.render();
}

export function exitDemo(ctx) {
  if (!ctx.demo) return;
  ctx.demo = false;
  setSaveBlocked(false);
  ctx.state = ctx.realState;
  ctx.realState = null;
  ctx.clearHistory();
  ctx.nav = "settings";
  ctx.month = monthKey();
  ctx.render();
}

/** The strip under the header while the demo is open. */
export function demoBar(ctx) {
  return h("div", { class: "demo-bar" },
    h("span", { class: "demo-tag", text: "Demo" }),
    h("span", { class: "demo-note", text: "Sample data. Nothing here is saved." }),
    btn("Exit demo", { kind: "ghost small", onClick: () => exitDemo(ctx) }),
  );
}

/** Settings › Budgets: the card that opens the demo. */
export function demoCard(ctx) {
  return h("div", { class: "set-budget-card" },
    h("div", { class: "set-budget-info" },
      h("div", { class: "set-budget-name", text: "Demo budget" }),
      h("div", { class: "set-budget-meta", text: "A sample household to show the app. Resets each time and is never saved." }),
    ),
    h("div", { class: "set-budget-actions" }, btn("Open demo", { kind: "primary small", onClick: () => enterDemo(ctx) })),
  );
}
