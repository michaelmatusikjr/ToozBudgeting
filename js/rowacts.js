// Row actions for a mouse: what a phone reaches by swiping a row, as a right-click menu.
import { hoverUi, openContextMenu } from "./ui.js";

const isDelete = (a) => a.danger || a.name === "delete";

/** actions: [{ name, label, icon, run, danger }]. A mouse right-clicks the row for them; a touch screen swipes instead. */
export function rowActions(el, actions) {
  if (!hoverUi() || !actions?.length) return null;
  el.classList.add("has-acts");
  const items = actions.map((a) => ({ label: a.label, danger: isDelete(a), onClick: a.run }));
  el.addEventListener("contextmenu", (e) => { e.preventDefault(); openContextMenu(items, { at: { x: e.clientX, y: e.clientY } }); });
  return el;
}

/** Reading order for a row's swipe actions: right side (Edit, Details), then left (Clear), Select, and Delete last. */
export function rowActionOrder(right = [], left = [], extra = []) {
  const del = left.filter((a) => a.name === "delete");
  return [...right, ...left.filter((a) => a.name !== "delete"), ...extra, ...del];
}
