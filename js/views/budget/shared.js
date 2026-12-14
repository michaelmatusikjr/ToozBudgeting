// Budget screen helpers: goal text, activity colors, note peek, Add Group and the row reorder drag.
import { h, openSheet, field, textInput, isTouchUi, btnRow } from "../../ui.js";
import { deviceGet } from "../../store.js";
import { bindActionMenu, DEFAULT_SIDE } from "../../actionMenu.js";
import { fmt, fmtSigned } from "../../util.js";
import { getGoalMetrics } from "../../calc.js";
import { addGroup, placeGroup, placeCategory } from "../../mutate.js";
import { applyTxNav } from "../transactions.js";

export function noteOf(budget, month, cat) {
  return budget.categoryNotes?.[month]?.[cat.id] || "";
}

const GOAL_HEADING = "--- Goal Changes ---";

function describeGoal(g) {
  if (!g?.type) return "No goal";
  if (g.type === "monthly") return `Monthly: ${fmt(g.target || 0)}`;
  if (g.type === "savings") return `Savings target: ${fmt(g.target || 0)}`;
  if (g.type === "date") return `By ${g.targetDate || "?"}: ${fmt(g.target || 0)}`;
  return "No goal";
}

export function splitGoalNote(full) {
  const text = full || "";
  const i = text.indexOf(GOAL_HEADING);
  if (i < 0) return { editable: text, changes: "" };
  return { editable: text.slice(0, i).trimEnd(), changes: text.slice(i + GOAL_HEADING.length).trim() };
}

export function joinGoalNote(editable, changes) {
  if (!changes) return editable || "";
  const head = (editable || "").trimEnd();
  return (head ? `${head}\n\n` : "") + `${GOAL_HEADING}\n${changes}`;
}

export function withGoalChange(note, oldGoal, newGoal) {
  const oldDesc = describeGoal(oldGoal);
  const newDesc = describeGoal(newGoal);
  if (oldDesc === newDesc) return note || "";
  const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const parts = splitGoalNote(note);
  const changes = parts.changes ? `${parts.changes}\n${oldDesc} → ${newDesc} on ${today}` : `${oldDesc} → ${newDesc} on ${today}`;
  return joinGoalNote(parts.editable, changes);
}

export function showActivityCol() {
  return !isTouchUi();
}

export function budgetGridClass() {
  return showActivityCol() ? "bud-grid has-activity" : "bud-grid";
}

export function goalMetricsFor(cat, snap, month) {
  const avail = Number(snap.available[cat.id] || 0);
  const budgeted = Number(snap.budgeted[cat.id] || 0);
  return getGoalMetrics(cat, avail, budgeted, month);
}

export function openGoalCategories(budget, snap, month) {
  return (budget.categories || []).filter((cat) => {
    if (!cat.goal?.type || cat.archived) return false;
    const m = goalMetricsFor(cat, snap, month);
    if (!m) return false;
    if (m.type === "savings") return !m.complete;
    if (m.type === "monthly") return m.underfunded;
    if (m.type === "date") return !m.onTrack;
    return false;
  });
}

export function underfundedGoalCats(budget, snap, month) {
  return (budget.categories || []).filter((cat) => {
    if (!cat.goal?.type || cat.archived) return false;
    const m = goalMetricsFor(cat, snap, month);
    if (!m || m.complete) return false;
    return (m.type === "monthly" && m.underfunded) || (m.type === "date" && !m.onTrack);
  });
}

export function totalGoalNeeded(cats, snap, month) {
  return cats.reduce((s, cat) => {
    const m = goalMetricsFor(cat, snap, month);
    if (!m) return s;
    if (m.type === "monthly") return s + m.needed;
    if (m.type === "date") return s + Math.max(0, m.monthlyNeeded - Number(snap.budgeted[cat.id] || 0));
    return s;
  }, 0);
}

let actionsBound = false;
/** One page-wide listener: a sideways swipe anywhere on the Budget page (not the tab bar, not over a sheet) opens the menu. */
export function bindBudgetActionsOnce(ctx) {
  if (!ctx.ui.actionSideLoaded) {
    ctx.ui.actionSideLoaded = true;
    deviceGet("actionSide").then((v) => { ctx.ui.actionSide = v === "right" || v === "left" ? v : DEFAULT_SIDE; });
  }
  if (actionsBound) return;
  actionsBound = true;
  bindActionMenu(document, {
    getSide: () => ctx.ui.actionSide || DEFAULT_SIDE,
    getItems: () => ctx.ui.budgetActions || [],
    blocked: (t) => ctx.nav !== "budget" || !!ctx.ui.reorderMode || document.body.classList.contains("modal-open")
      || !!document.querySelector(".sheet, .modal, .pad-overlay") || !!(t instanceof Element && t.closest(".tabs, input, textarea, select")),
  });
}

export const ROLLOVER_OPTS = [
  { value: "rollover", title: "Keep it", desc: "Leftover money stays in this category next month" },
  { value: "return", title: "Send it back to Ready to Assign", desc: "Leftover money is ready to budget again next month" },
  { value: "max", title: "Keep up to a limit", desc: "Anything over the limit goes back to Ready to Assign" },
];
export const GOAL_TYPES = [
  { value: "", label: "No goal", desc: "" },
  { value: "savings", label: "💰 Save toward a total", desc: "Build up to an amount, no deadline" },
  { value: "monthly", label: "📅 Same amount each month", desc: "Set aside a fixed amount every month" },
  { value: "date", label: "🏁 Total by a month", desc: "Reach an amount by the end of a month you pick" },
];

export function optCard({ name, value, checked, disabled, title, desc, onChange }) {
  return h("label", { class: `opt-card${checked ? " on" : ""}${disabled ? " disabled" : ""}` },
    h("input", { type: "radio", name, value, checked: !!checked, disabled: !!disabled, onchange: () => { if (!disabled) onChange(value); } }),
    h("div", {},
      h("div", { class: "opt-title", text: title }),
      desc ? h("div", { class: "opt-desc", text: desc }) : null,
    ),
  );
}

export function errLine(text) {
  return text ? h("div", { class: "form-error", text }) : null;
}

export function openAddGroup(ctx) {
  const budget = ctx.budget();
  let name = "";
  let nameError = "";
  const sheet = openSheet({
    title: "New category group",
    closeLabel: "Discard",
    body: (host) => {
      const paint = () => {
        const nm = textInput({ placeholder: "e.g. Kids, Business, Medical...", value: name });
        nm.addEventListener("input", () => { name = nm.value; nameError = ""; });
        host.replaceChildren(
          field("Group name", nm),
          errLine(nameError),
          btnRow(
            { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
            { label: "Add group", onClick: () => {
              if (!name.trim()) return;
              if ((ctx.budget().categoryGroups || []).some((g) => g.name.toLowerCase() === name.trim().toLowerCase())) {
                nameError = `A group named "${name.trim()}" already exists. Choose a different name.`;
                paint();
                return;
              }
              ctx.updateBudget((b) => addGroup(b, name));
              sheet.close();
            }, disabled: !name.trim() },
          ),
        );
        nm.focus();
      };
      paint();
    },
  });
}

function monthDateRange(mk) {
  const [y, m] = mk.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${mk}-01`, to: `${mk}-${String(last).padStart(2, "0")}` };
}

export function fmtActivity(activity) {
  return fmtSigned(-(Number(activity) || 0));
}

export function activityClass(activity) {
  const n = Number(activity) || 0;
  if (n > 0.005) return "neg";
  if (n < -0.005) return "pos";
  return "zero";
}

export function availableClass(avail) {
  if (avail < -0.005) return "neg";
  if (avail > 0.005) return "pos";
  return "zero";
}

export function goMonthActivity(ctx, extra) {
  applyTxNav(ctx, { month: ctx.month, ...(extra || {}) });
  ctx.go("transactions");
}

export function openNotePeek(ctx, cat, monthNote, persistentNote) {
  const touch = window.matchMedia?.("(hover: none)")?.matches || isTouchUi();
  if (touch) {
    openSheet({
      title: `📝 ${cat.name}`,
      closeLabel: "Discard",
      body: (host) => {
        if (monthNote) {
          host.append(h("div", { class: "bud-note-k", text: "This month" }));
          host.append(h("div", { class: "bud-note-v", text: monthNote }));
        }
        if (persistentNote) {
          host.append(h("div", { class: "bud-note-k", text: "Category" }));
          host.append(h("div", { class: "bud-note-v", text: persistentNote }));
        }
      },
    });
    return;
  }
}

export function sortKey(a, b) {
  const as = Number.isFinite(a.sort) ? a.sort : 0;
  const bs = Number.isFinite(b.sort) ? b.sort : 0;
  if (as !== bs) return as - bs;
  return String(a.id || "").localeCompare(String(b.id || ""));
}

/*
 * Reorder (drag handles). Nothing is re-rendered while a finger is down: the row (or group) itself floats with the
 * finger, a placeholder moves through the list to show where it will land, and the page scrolls near the edges.
 * The budget is changed once, when the finger lifts.
 */
const SLIDE_MS = 150;
const visible = (el) => el.getClientRects().length > 0;

function slideFrom(items, before) {
  for (const el of items) {
    const was = before.get(el);
    if (was == null) continue;
    const d = was - el.getBoundingClientRect().top;
    if (Math.abs(d) < 1) continue;
    el.style.transition = "none";
    el.style.transform = `translateY(${d}px)`;
    void el.offsetHeight;
    el.style.transition = `transform ${SLIDE_MS}ms ease`;
    el.style.transform = "";
  }
}

function bindReorderHandle(ctx, handle, kind, id) {
  handle.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    startReorderDrag(ctx, e, handle, kind, id);
  });
  handle.addEventListener("click", (e) => e.stopPropagation());
}

function startReorderDrag(ctx, e, handle, kind, id) {
  const groupsEl = handle.closest(".bud-groups");
  const item = kind === "category" ? handle.closest(".bud-cat") : handle.closest(".bud-group");
  if (!groupsEl || !item) return;
  if (kind === "group") groupsEl.classList.add("dragging-groups");
  const startParent = item.parentNode;
  const startNext = item.nextElementSibling;
  const rect = item.getBoundingClientRect();
  const ph = h("div", { class: kind === "category" ? "bud-ph cat" : "bud-ph group" });
  ph.style.height = `${rect.height}px`;
  startParent.insertBefore(ph, item);
  // Folding the groups moves the dragged one, so it is put back under the finger.
  const offsetY = kind === "group" ? rect.height / 2 : e.clientY - rect.top;
  Object.assign(item.style, { position: "fixed", left: `${rect.left}px`, top: `${e.clientY - offsetY}px`, width: `${rect.width}px`, zIndex: "60" });
  item.classList.add("bud-lifted");
  document.documentElement.classList.add("bud-dragging");
  try { handle.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  try { navigator.vibrate?.(10); } catch { /* not supported */ }
  let lastY = e.clientY;
  let raf = 0;
  let done = false;

  const candidates = () => (kind === "category"
    ? [...groupsEl.querySelectorAll(".bud-cat, .bud-group-h")].filter((el) => el !== item && !item.contains(el) && visible(el))
    : [...groupsEl.children].filter((el) => el !== item && el.matches(".bud-group")));

  const place = () => {
    const list = candidates();
    const before = new Map(list.map((el) => [el, el.getBoundingClientRect().top]));
    const hit = list.find((el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2 > lastY; });
    let parent;
    let next;
    if (kind === "group") {
      parent = groupsEl;
      next = hit || null;
    } else if (!hit) {
      parent = [...groupsEl.querySelectorAll(".bud-group")].filter((g) => g !== item).pop();
      next = null;
    } else if (hit.matches(".bud-cat")) {
      parent = hit.parentNode;
      next = hit;
    } else {
      // Just above a group header: the end of the group before it (or the top of the first group).
      const sec = hit.closest(".bud-group");
      const prev = sec.previousElementSibling?.matches(".bud-group") ? sec.previousElementSibling : null;
      if (prev) { parent = prev; next = null; } else { parent = sec; next = hit.nextElementSibling; }
    }
    if (next === ph) return;
    if (ph.parentNode === parent && (next ? ph.nextElementSibling === next : !ph.nextElementSibling)) return;
    if (next === item) next = item.nextElementSibling;
    parent.insertBefore(ph, next);
    slideFrom(list, before);
  };

  const edgeSpeed = () => {
    const top = (document.querySelector(".topbar")?.getBoundingClientRect().bottom || 0) + 70;
    const tabs = document.querySelector("nav.tabs");
    const bottom = (tabs && visible(tabs) ? tabs.getBoundingClientRect().top : window.innerHeight) - 70;
    if (lastY < top) return -Math.min(16, (top - lastY) / 4 + 2);
    if (lastY > bottom) return Math.min(16, (lastY - bottom) / 4 + 2);
    return 0;
  };
  const tick = () => {
    raf = 0;
    if (done) return;
    const v = edgeSpeed();
    if (v) {
      window.scrollBy(0, v);
      place();
      raf = requestAnimationFrame(tick);
    }
  };

  const onMove = (ev) => {
    if (ev.pointerId !== e.pointerId) return;
    ev.preventDefault();
    lastY = ev.clientY;
    item.style.top = `${lastY - offsetY}px`;
    place();
    if (!raf && edgeSpeed()) raf = requestAnimationFrame(tick);
  };

  const finish = (commit) => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    handle.removeEventListener("pointermove", onMove);
    handle.removeEventListener("pointerup", onUp);
    handle.removeEventListener("pointercancel", onCancel);
    let target = null;
    if (commit) {
      if (kind === "category") {
        const sec = ph.closest(".bud-group");
        let next = ph.nextElementSibling;
        while (next && (next === item || !next.matches(".bud-cat"))) next = next.nextElementSibling;
        target = { groupId: sec?.dataset.groupId, beforeId: next?.dataset.dndCat || null };
      } else {
        let next = ph.nextElementSibling;
        while (next && (next === item || !next.matches(".bud-group"))) next = next.nextElementSibling;
        target = { beforeGroupId: next?.dataset.groupId || null };
      }
    }
    const moved = !(ph.parentNode === startParent && (ph.nextElementSibling === item ? item.nextElementSibling : ph.nextElementSibling) === startNext);
    ph.remove();
    item.classList.remove("bud-lifted");
    for (const k of ["position", "left", "top", "width", "zIndex"]) item.style[k] = "";
    groupsEl.classList.remove("dragging-groups");
    document.documentElement.classList.remove("bud-dragging");
    if (commit && moved && target) {
      if (kind === "category" && target.groupId) ctx.updateBudget((b) => placeCategory(b, id, target.groupId, target.beforeId));
      else if (kind === "group") ctx.updateBudget((b) => placeGroup(b, id, target.beforeGroupId));
      else ctx.render();
    } else {
      ctx.render();
    }
  };
  const onUp = (ev) => { if (ev.pointerId === e.pointerId) finish(true); };
  const onCancel = (ev) => { if (ev.pointerId === e.pointerId) finish(false); };
  handle.addEventListener("pointermove", onMove);
  handle.addEventListener("pointerup", onUp);
  handle.addEventListener("pointercancel", onCancel);
}

export function reorderHandle(ctx, kind, id, name) {
  const el = h("span", { class: "bud-handle", role: "button", "aria-label": `Drag to move ${name}`, title: "Drag to move", text: "≡" });
  bindReorderHandle(ctx, el, kind, id);
  return el;
}
