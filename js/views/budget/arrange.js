// The Edit categories screen: drag categories and groups into order, add either one; Cancel puts the order back.
import { h, btn } from "../../ui.js";
import { orderSnapshot, restoreOrder } from "../../mutate.js";
import { openAddGroup, reorderHandle, sortKey } from "./shared.js";
import { openAddCategory } from "./category.js";

export function startArrange(ctx) {
  ctx.ui.reorderMode = true;
  ctx.ui.arrangeStart = { budgetId: ctx.budget().id, order: orderSnapshot(ctx.budget()) };
  ctx.ui.arrangeFolded = {};
  ctx.render();
  window.scrollTo(0, 0);
}

function finish(ctx, keep) {
  const start = ctx.ui.arrangeStart;
  ctx.ui.reorderMode = false;
  ctx.ui.arrangeStart = null;
  // Only the order is undone: categories and groups added here stay, so Cancel never deletes anything.
  if (!keep && start?.budgetId === ctx.budget().id && restoreOrder(ctx.budget(), start.order) !== ctx.budget()) {
    ctx.updateBudget((b) => restoreOrder(b, start.order), { op: { action: "reorder", label: "Put the category order back" } });
  } else ctx.render();
}

export function renderArrange(root, ctx) {
  const budget = ctx.budget();
  const folded = ctx.ui.arrangeFolded || (ctx.ui.arrangeFolded = {});
  const groups = h("div", { class: "bud-groups" });
  for (const g of [...(budget.categoryGroups || [])].sort(sortKey)) {
    const cats = (budget.categories || []).filter((c) => c.groupId === g.id && !c.archived).sort(sortKey);
    if (!cats.length && g.name === "Uncategorized") continue;
    const sec = h("section", { class: "bud-group", "data-group-id": g.id },
      h("div", { class: "bud-group-h arr-row", "data-dnd-grouphdr": g.id },
        h("button", {
          class: "bud-group-name", type: "button", "aria-expanded": String(!folded[g.id]),
          onclick: () => { folded[g.id] = !folded[g.id]; ctx.render(); },
        }, h("span", { class: "bud-chev", text: folded[g.id] ? "▶" : "▼" }), g.name),
        reorderHandle(ctx, "group", g.id, g.name)));
    if (!folded[g.id]) {
      for (const c of cats) {
        sec.append(h("div", { class: "bud-cat arr-row", "data-dnd-cat": c.id, "data-dnd-group": c.groupId },
          h("span", { class: "arr-name", text: c.name }),
          reorderHandle(ctx, "category", c.id, c.name)));
      }
    }
    groups.append(sec);
  }
  root.append(h("div", { class: "arrange" },
    h("div", { class: "arr-bar" },
      btn("Cancel", { kind: "ghost", onClick: () => finish(ctx, false) }),
      h("h2", { text: "Edit categories" }),
      btn("Done", { onClick: () => finish(ctx, true) })),
    h("div", { class: "arr-add" },
      btn("Add category", { kind: "ghost", onClick: () => openAddCategory(ctx) }),
      btn("Add group", { kind: "ghost", onClick: () => openAddGroup(ctx) })),
    h("p", { class: "arr-hint", text: "Drag ≡ to move a category or a whole group." }),
    groups,
  ));
}
