/** The + button in the bottom bar and its menu: tap it and the actions pop out above it; or press, slide onto one and let go. */
import { h, artLabel } from "./ui.js";

const SLIDE = 12; // px before a press counts as press-and-slide

let current = null;

export function closeActionMenu() { current?.close(); }
export const actionMenuOpen = () => !!current;

/** items: [{ icon, label, run, tone }], nearest the button first. */
export function openActionMenu({ items, from, top }) {
  current?.close(true);
  if ((!items?.length && !top) || !from?.isConnected) return null;
  const r = from.getBoundingClientRect();
  let hot = null;
  const cells = (items || []).map((it, i) => h("button", {
    type: "button", role: "menuitem",
    class: `am-item pop-in${it.tone ? ` tone-${it.tone}` : ""}`,
    style: `--pop-i:${i}`,
    onclick: (e) => { e.stopPropagation(); run(i); },
  }, h("span", { class: "am-ico", "aria-hidden": "true" }, ...artLabel(it.icon || "").filter((x) => x !== "")), h("span", { class: "am-label", text: it.label })));
  const stack = h("div", { class: "am-stack", role: "menu", "aria-label": "Budget actions" }, ...cells, ...(top ? [top] : []));
  stack.style.bottom = `${window.innerHeight - r.top + 14}px`;
  const shut = h("button", {
    type: "button", class: "am-add am-shut", "aria-label": "Close menu",
    style: `left:${r.left}px;top:${r.top}px`, onclick: () => close(),
  }, h("span", { class: "am-plus", "aria-hidden": "true", text: "＋" }));
  const scrim = h("div", { class: "am-scrim", onclick: () => close() });
  const wrap = h("div", { class: "am-wrap" }, scrim, stack, shut);
  document.body.append(wrap);
  const half = stack.offsetWidth / 2;
  stack.style.left = `${Math.max(12, Math.min(r.left + r.width / 2 - half, window.innerWidth - half * 2 - 12))}px`;
  const onKey = (e) => { if (e.key === "Escape") close(); };
  window.addEventListener("keydown", onKey);

  function light(el) {
    if (el === hot) return;
    hot?.classList.remove("hot");
    hot = el;
    el?.classList.add("hot");
    try { if (el) navigator.vibrate?.(8); } catch { /* not supported */ }
  }
  function close(now) {
    if (current?.wrap !== wrap) return;
    current = null;
    window.removeEventListener("keydown", onKey);
    from.classList.remove("open");
    if (now) { wrap.remove(); return; }
    wrap.classList.add("closing");
    cells.forEach((c, i) => { c.classList.replace("pop-in", "pop-out"); c.style.setProperty("--pop-i", cells.length - 1 - i); });
    setTimeout(() => wrap.remove(), 220);
  }
  function run(i) {
    const it = items[i];
    close();
    if (it?.sync) it.run();
    else if (it) setTimeout(() => it.run(), 60);
  }
  from.classList.add("open");
  current = {
    wrap, close,
    hover(x, y) {
      const el = document.elementFromPoint(x, y)?.closest?.(".am-item");
      light(el && stack.contains(el) ? el : null);
    },
    release() {
      if (hot) run(cells.indexOf(hot));
    },
    focusFirst: () => cells[0]?.focus(),
  };
  return current;
}

export function actionFab({ getItems, getTop }) {
  let press = null;
  const fab = h("button", {
    type: "button", class: "am-add", "aria-label": "Add",
  }, h("span", { class: "am-plus", "aria-hidden": "true", text: "＋" }));
  const open = () => {
    const items = getItems();
    return items ? openActionMenu({ items, from: fab, top: getTop?.() }) : null;
  };
  let quietUntil = 0;
  fab.addEventListener("pointerdown", (e) => {
    quietUntil = 0;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    press = { x: e.clientX, y: e.clientY, slid: false };
    try { fab.setPointerCapture(e.pointerId); } catch { /* already released */ }
  });
  fab.addEventListener("pointermove", (e) => {
    if (!press) return;
    if (!press.slid && fab.dataset.menu && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLIDE) {
      press.slid = true;
      if (!current) open();
    }
    if (press.slid) current?.hover(e.clientX, e.clientY);
  });
  // A tap opens on click, not pointerup: the click that follows a tap would otherwise land on the × and close it.
  fab.addEventListener("pointerup", () => {
    if (!press) return;
    const slid = press.slid;
    press = null;
    if (slid) { quietUntil = performance.now() + 500; current?.release(); }
  });
  fab.addEventListener("pointercancel", () => { press = null; });
  fab.addEventListener("click", (e) => {
    if (performance.now() < quietUntil || current) return;
    const menu = open();
    if (e.detail === 0) menu?.focusFirst();
  });
  return fab;
}
