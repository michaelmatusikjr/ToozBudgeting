// Activity entry detail: the item as the app shows it, before and after, with what changed struck out or highlighted.
import { h, openSheet } from "../ui.js";
import { detailRows, parse, positionOnly } from "../activitydiff.js";
import { eventLabel } from "../activityfmt.js";

function card(title, rows, side) {
  const el = h("div", { class: "act-card" }, h("div", { class: "act-card-h", text: title }));
  for (const r of rows) {
    if (r.lines) {
      const mine = r.lines[side], other = new Set(r.lines[side === "before" ? "after" : "before"]);
      if (!mine.length) continue;
      el.append(h("div", { class: "act-field" }, h("span", { class: "act-field-l", text: r.label }),
        ...mine.map((n) => h("span", { class: `act-field-v${r.plain || other.has(n) ? "" : side === "before" ? " act-out" : " act-in"}`, plain: n }))));
      continue;
    }
    const mark = side === "before" ? (r.kind === "changed" || r.kind === "removed" ? "out" : "") : (r.kind === "changed" || r.kind === "added" ? "in" : "");
    el.append(h("div", { class: "act-field" },
      h("span", { class: "act-field-l", text: r.label }),
      h("span", { class: `act-field-v${mark ? " act-" + mark : ""}`, plain: r[side] || "—" })));
  }
  return el;
}

export function openEventDetail(ctx, ev, line) {
  const budget = (ctx.state?.budgets || []).find((b) => b.id === ev.budgetId) || ctx.budget();
  const before = parse(ev.before), after = parse(ev.after);
  const moved = positionOnly(before, after);
  const groupName = (id) => (budget.categoryGroups || []).find((g) => g.id === id)?.name || "";
  // A move has nothing to compare except the group, when it changed.
  const rows = !moved ? detailRows(budget, before, after)
    : before.groupId === after.groupId ? []
      : [{ label: "Group", before: groupName(before.groupId), after: groupName(after.groupId), kind: "changed" }];
  openSheet({
    title: eventLabel(ev) || "Activity",
    body: (host) => {
      host.append(h("p", { class: "lede", text: line }));
      if (!rows.length && moved) return;
      if (!rows.length) host.append(h("p", { class: "hint", text: "No more detail was saved for this one." }));
      else if (!before) host.append(card("Added", rows.map((r) => ({ ...r, kind: "added" })), "after"));
      else if (!after) host.append(card("Deleted", rows.map((r) => ({ ...r, kind: "removed" })), "before"));
      else host.append(h("div", { class: "act-cards" }, card("Before", rows, "before"), card("After", rows, "after")));
    },
  });
}
