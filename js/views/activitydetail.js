// Activity entry detail: the item as the app shows it, before and after, with what changed struck out or highlighted.
import { h, openSheet } from "../ui.js";
import { hasIcon, iconSvg } from "../icons/library.js";
import { positionOnly } from "../activitydiff.js";
import { describeEvent } from "../activitytext.js";
import { moveEntryOf } from "../movelog.js";

// The drawing itself, beside its name.
function drawing(r, side) {
  const name = r.label === "Drawing" ? r[side].toLowerCase().replace(/ /g, "-") : "";
  return hasIcon(name) ? h("span", { class: "act-drawing" }, iconSvg(name)) : null;
}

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
      drawing(r, side),
      h("span", { class: `act-field-v${mark ? " act-" + mark : ""}`, plain: r[side] || "—" })));
  }
  return el;
}

function cards(ctx, budget, c) {
  const { before, after } = c;
  const moved = positionOnly(before, after);
  const groupName = (id) => (budget.categoryGroups || []).find((g) => g.id === id)?.name || "";
  // A move has nothing to compare except the group, when it changed.
  const rows = !moved ? c.rows
    : before.groupId === after.groupId ? []
      : [{ label: "Group", before: groupName(before.groupId), after: groupName(after.groupId), kind: "changed" }];
  if (!rows.length) return null;
  if (!before) return card("Added", rows.map((r) => ({ ...r, kind: "added" })), "after");
  if (!after) return card("Deleted", rows.map((r) => ({ ...r, kind: "removed" })), "before");
  return h("div", { class: "act-cards" }, card("Before", rows, "before"), card("After", rows, "after"));
}

export function openEventDetail(ctx, ev, line) {
  const budget = (ctx.state?.budgets || []).find((b) => b.id === ev.budgetId) || ctx.budget();
  const { text, changes, incomplete } = describeEvent(ev, budget);
  openSheet({
    title: "Activity",
    body: (host) => {
      host.append(h("p", { class: "lede", text: line }));
      for (const c of changes) {
        // Several items changed together each get their own heading.
        if (changes.length > 1) host.append(h("p", { class: "act-change", text: c.text }));
        const el = cards(ctx, budget, c);
        if (el) host.append(el);
      }
      if (incomplete) host.append(h("p", { class: "hint", text: "This older entry changed more than one thing, and the app only saved the detail shown here." }));
      else if (!changes.length && !moveEntryOf(ev.after)) host.append(h("p", { class: "hint", text: `${text}.` }));
    },
  });
}
