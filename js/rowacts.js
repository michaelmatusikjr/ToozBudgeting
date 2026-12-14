// Row actions for a mouse: what a phone reaches by swiping a row, as small labeled buttons that show on hover.
import { h, hoverUi } from "./ui.js";
import { swIcon } from "./swipe.js";

const isDelete = (a) => a.danger || a.name === "delete";

/** actions: [{ name, label, icon, run, danger }]. Adds nothing on a touch screen, where the swipe is the way in. */
export function rowActions(el, actions) {
  if (!hoverUi() || !actions?.length) return null;
  el.classList.add("has-acts");
  const bar = h("div", { class: "row-acts", role: "toolbar", "aria-label": "Actions" },
    ...actions.map((a) => h("button", {
      type: "button",
      class: `row-act${isDelete(a) ? " danger" : ""}`,
      "aria-label": a.label,
      title: isDelete(a) ? a.label : null,
      onclick: (e) => { e.preventDefault(); e.stopPropagation(); a.run(); },
    }, swIcon(a.icon), isDelete(a) ? null : h("span", { text: a.label }))));
  // A press on a button must not start the row's long-press (selection) timer.
  bar.addEventListener("pointerdown", (e) => e.stopPropagation());
  el.append(bar);
  return bar;
}

/** Reading order for a row's swipe actions: right side (Edit, Details), then left (Clear), Select, and Delete last. */
export function rowActionOrder(right = [], left = [], extra = []) {
  const del = left.filter((a) => a.name === "delete");
  return [...right, ...left.filter((a) => a.name !== "delete"), ...extra, ...del];
}
