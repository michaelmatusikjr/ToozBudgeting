import { h, clear, btn, openSheet, field, textInput, toast, moneyButton, confirmDialog, openAmountPad, isTouchUi, amountInput, bindContextMenu, btnRow, secHead } from "../ui.js?v=1111";
import { formatTime } from "../time.js?v=1111";
import { deviceGet, deviceSet } from "../store.js?v=1111";
import { bindActionMenu, DEFAULT_SIDE } from "../actionMenu.js?v=1111";
import { fmt, monthLabel, monthLabelShort, monthKey, prevMonth, nextMonth, todayKey, toTitleCase, uid, round2, RTA } from "../util.js?v=1111";
import {
  budgetSnapshot, getGoalMetrics, trailingAvg, monthAccessible, budgetStart, furthestMonth, readyToAssign,
  overspentMonths, available, globalFree, catReturned, inflowsOf,
} from "../calc.js?v=1111";
import {
  setAssigned, moveMoney, coverOverspending, planClawback, applyClawback,
  computeMonthAssignments, applyAssignments, setCategory, addCategory, archiveCategory,
  deleteCategory, setMonthNote, addGroup, renameGroup, deleteGroup, moveGroup, moveCategory,
  placeGroup, placeCategory, expiredDateGoals, validateNewDateGoal, applyExpiredGoalResolutions,
  planGoalFunding, fundGoals,
} from "../mutate.js?v=1111";
import { collectReminders } from "../notify.js?v=1111";
import { openMissingSide, openTx, applyTxNav } from "./transactions.js?v=1111";
import { opAssign, opMove, opCover, opAutoAssign, opFreeUp, opGoal } from "../op.js?v=1111";

function noteOf(budget, month, cat) {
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

function splitGoalNote(full) {
  const text = full || "";
  const i = text.indexOf(GOAL_HEADING);
  if (i < 0) return { editable: text, changes: "" };
  return { editable: text.slice(0, i).trimEnd(), changes: text.slice(i + GOAL_HEADING.length).trim() };
}

function joinGoalNote(editable, changes) {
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


function showActivityCol() {
  return !isTouchUi();
}

function budgetGridClass() {
  return showActivityCol() ? "bud-grid has-activity" : "bud-grid";
}

function goalMetricsFor(cat, snap, month) {
  const avail = Number(snap.available[cat.id] || 0);
  const budgeted = Number(snap.budgeted[cat.id] || 0);
  return getGoalMetrics(cat, avail, budgeted, month);
}

function openGoalCategories(budget, snap, month) {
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

function underfundedGoalCats(budget, snap, month) {
  return (budget.categories || []).filter((cat) => {
    if (!cat.goal?.type || cat.archived) return false;
    const m = goalMetricsFor(cat, snap, month);
    if (!m || m.complete) return false;
    return (m.type === "monthly" && m.underfunded) || (m.type === "date" && !m.onTrack);
  });
}

function totalGoalNeeded(cats, snap, month) {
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
function bindBudgetActionsOnce(ctx) {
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

const ROLLOVER_OPTS = [
  { value: "rollover", title: "Roll Over", desc: "Leftover carries into next month" },
  { value: "return", title: "Return to Ready to Assign", desc: "Leftover returns to your unassigned pool" },
  { value: "max", title: "Roll Over up to a Maximum", desc: "Excess above the limit returns to Ready to Assign" },
];
const GOAL_TYPES = [
  { value: "", label: "No goal", desc: "" },
  { value: "savings", label: "💰 Savings Target", desc: "Save toward a total amount" },
  { value: "monthly", label: "📅 Monthly Funding", desc: "Fund by a set amount each month" },
  { value: "date", label: "🏁 Target by Date", desc: "Reach a total amount by a specific date" },
];

function optCard({ name, value, checked, disabled, title, desc, onChange }) {
  return h("label", { class: `opt-card${checked ? " on" : ""}${disabled ? " disabled" : ""}` },
    h("input", { type: "radio", name, value, checked: !!checked, disabled: !!disabled, onchange: () => { if (!disabled) onChange(value); } }),
    h("div", {},
      h("div", { class: "opt-title", text: title }),
      desc ? h("div", { class: "opt-desc", text: desc }) : null,
    ),
  );
}

function errLine(text) {
  return text ? h("div", { class: "form-error", text }) : null;
}

function openAddGroup(ctx) {
  const budget = ctx.budget();
  let name = "";
  let nameError = "";
  const sheet = openSheet({
    title: "New Category Group",
    closeLabel: "Discard",
    body: (host) => {
      const paint = () => {
        const nm = textInput({ placeholder: "e.g. Kids, Business, Medical...", value: name });
        nm.addEventListener("input", () => { name = nm.value; nameError = ""; });
        host.replaceChildren(
          field("Group Name", nm),
          errLine(nameError),
          btnRow(
            { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
            { label: "Add Group", onClick: () => {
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

function fmtActivity(activity) {
  const n = Number(activity) || 0;
  const sign = n > 0 ? "-" : n < 0 ? "+" : "";
  return sign + fmt(Math.abs(n));
}

function activityClass(activity) {
  const n = Number(activity) || 0;
  if (n > 0.005) return "neg";
  if (n < -0.005) return "pos";
  return "zero";
}

function availableClass(avail) {
  if (avail < -0.005) return "neg";
  if (avail > 0.005) return "pos";
  return "zero";
}

function goMonthActivity(ctx, extra) {
  applyTxNav(ctx, { month: ctx.month, ...(extra || {}) });
  ctx.go("transactions");
}

function openNotePeek(ctx, cat, monthNote, persistentNote) {
  const touch = window.matchMedia?.("(hover: none)")?.matches || isTouchUi();
  if (touch) {
    openSheet({
      title: `📝 ${cat.name}`,
      closeLabel: "Discard",
      body: (host) => {
        if (monthNote) {
          host.append(h("div", { class: "bud-note-k", text: "This Month" }));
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


function sortKey(a, b) {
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

function reorderHandle(ctx, kind, id, name) {
  const el = h("span", { class: "bud-handle", role: "button", "aria-label": `Drag to move ${name}`, title: "Drag to move", text: "≡" });
  bindReorderHandle(ctx, el, kind, id);
  return el;
}

export function renderBudget(root, ctx) {
  const budget = ctx.budget();
  if (!budget) { root.append(h("p", { text: "No budget selected." })); return; }
  const month = ctx.month;
  const today = monthKey();
  const snap = budgetSnapshot(budget, month, today);
  const collapsed = ctx.ui.collapsed;
  const reorder = !!ctx.ui.reorderMode && !ctx.readOnly();
  const ro = ctx.readOnly();
  const showAct = showActivityCol();
  const showAssign = snap.free > 0 && openGoalCategories(budget, snap, month).length > 0;
  const showHistory = (budget.moneyMoveLog || []).some((e) => e.month === month);
  const underfunded = underfundedGoalCats(budget, snap, month);
  const needed = totalGoalNeeded(underfunded, snap, month);
  const totalBudgeted = Object.values(snap.budgeted).reduce((s, v) => s + Number(v), 0);
  const totalActivity = Object.values(snap.activity).reduce((s, v) => s + Number(v), 0);
  const totalAvailable = (budget.categories || []).reduce((s, c) => s + Number(snap.available[c.id] || 0), 0);

  // Actions live in the swipe menu (js/actionMenu.js): swipe sideways anywhere on the Budget page.
  const actions = [];
  if (!ro) {
    actions.push(
      { icon: "🗂️", label: "Group", run: () => openAddGroup(ctx) },
      { icon: "🏷️", label: "Category", run: () => openAddCategory(ctx) },
      { icon: "＋", label: "Transaction", run: () => openTx(ctx, null), tone: "accent" },
    );
    if (showAssign) actions.push({ icon: "✨", label: "Assign", run: () => openAuto(ctx), tone: "accent" });
  }
  if (showHistory) actions.push({ icon: "📋", label: "History", run: () => openLog(ctx) });
  ctx.ui.budgetActions = actions;
  bindBudgetActionsOnce(ctx);

  // Goals short this month: tap to fund them from Ready to Assign or other categories; × hides it for this month.
  if (!ctx.ui.goalBannerLoaded) {
    ctx.ui.goalBannerLoaded = true;
    ctx.ui.goalBannerHidden = {};
    deviceGet("goalBannerHidden").then((v) => { if (v && typeof v === "object" && Object.keys(v).length) { ctx.ui.goalBannerHidden = v; ctx.render(); } });
  }
  const bannerKey = `${budget.id}:${month}`;
  const banner = underfunded.length && !ctx.ui.goalBannerHidden?.[bannerKey]
    ? h("div", { class: "bud-underfund" },
      h("button", { type: "button", class: "bud-underfund-main", disabled: ro, onclick: () => openFundGoals(ctx) },
        h("span", { class: "bud-underfund-t", text: `${underfunded.length} goal${underfunded.length !== 1 ? "s" : ""} need${underfunded.length === 1 ? "s" : ""} ${fmt(needed)}` }),
        ro ? null : h("span", { class: "bud-underfund-go", text: "Fund ›" }),
      ),
      h("button", { type: "button", class: "bud-underfund-x", "aria-label": "Hide for this month", text: "✕", onclick: () => {
        // Keep only this and recent months, so the stored list never grows.
        const keep = Object.fromEntries(Object.entries(ctx.ui.goalBannerHidden || {}).filter(([k]) => k.slice(-7) >= prevMonth(prevMonth(monthKey()))));
        ctx.ui.goalBannerHidden = { ...keep, [bannerKey]: true };
        deviceSet("goalBannerHidden", ctx.ui.goalBannerHidden);
        ctx.render();
        toast("Hidden for this month");
      } }),
    )
    : null;

  const setReorder = (on) => {
    ctx.ui.reorderMode = on;
    ctx.ui.avgHintCatId = null;
    ctx.render();
  };
  // Reorder lives in the column header (↕) and in each row's long-press menu; while on, Done floats above the tabs.
  const reorderDone = reorder ? h("button", { class: "bud-reorder-done", type: "button", text: "✓ Done reordering", onclick: () => setReorder(false) }) : null;

  const cols = h("div", { class: budgetGridClass() + " bud-cols" },
    h("span", { class: "bud-cols-cat" }, "Category", ro ? null : h("button", {
      class: `bud-reorder-ico${reorder ? " on" : ""}`,
      type: "button",
      "aria-label": reorder ? "Done reordering" : "Reorder categories and groups",
      title: reorder ? "Done reordering" : "Reorder",
      text: "↕",
      onclick: () => setReorder(!reorder),
    })),
    h("span", { text: "Budgeted" }),
    showAct ? h("span", { text: "Activity" }) : null,
    h("span", { text: "Available" }),
  );

  const groups = h("div", { class: "bud-groups" });
  for (const g of [...(budget.categoryGroups || [])].sort(sortKey)) {
    const cats = (budget.categories || []).filter((c) => c.groupId === g.id && !c.archived).sort(sortKey);
    if (!cats.length && g.name === "Uncategorized") continue;
    const open = !collapsed[g.id];
    const gB = cats.reduce((s, c) => s + Number(snap.budgeted[c.id] || 0), 0);
    const gA = cats.reduce((s, c) => s + Number(snap.activity[c.id] || 0), 0);
    const gAv = cats.reduce((s, c) => s + Number(snap.available[c.id] || 0), 0);
    const sec = h("section", { class: "bud-group", "data-group-id": g.id });
    const gHead = h("div", {
      class: "bud-group-h " + budgetGridClass() + (reorder ? " reorder" : ""),
      "data-dnd-grouphdr": g.id,
    });
    const nameBtn = h("button", {
      class: "bud-group-name",
      type: "button",
      onclick: () => { if (reorder) return; collapsed[g.id] = !collapsed[g.id]; ctx.render(); },
    }, h("span", { class: "bud-chev", text: open ? "▼" : "▶" }), g.name);
    gHead.append(nameBtn);
    gHead.append(h("div", { class: `bud-gval ${gB ? "" : "zero"}`, text: fmt(gB) }));
    if (showAct) {
      const actEl = h("div", {
        class: `bud-gval ${activityClass(gA)}`,
        text: fmtActivity(gA),
      });
      if (Math.abs(gA) > 0.005 && !reorder) {
        actEl.classList.add("linkish");
        actEl.addEventListener("click", (e) => { e.stopPropagation(); goMonthActivity(ctx, { groupId: g.id }); });
      }
      gHead.append(actEl);
    }
    gHead.append(h("div", { class: `bud-gval avail ${availableClass(gAv)}`, text: fmt(gAv) }));
    if (reorder) gHead.append(reorderHandle(ctx, "group", g.id, g.name));
    else bindContextMenu(gHead, () => [
      { label: "✏️ Edit Group", edit: true, onClick: () => openGroup(ctx, g) },
      { label: "↕ Reorder", edit: true, onClick: () => setReorder(true) },
    ], { readOnly: ro });
    sec.append(gHead);
    if (open) {
      for (const cat of cats) sec.append(categoryRow(ctx, cat, snap, month, today));
    }
    groups.append(sec);
  }

  const archivedCats = (budget.categories || []).filter((c) => c.archived);
  const archivedBox = h("div", { class: "bud-archived" });
  if (archivedCats.length) {
    archivedBox.append(h("button", {
      class: "bud-archived-h",
      type: "button",
      onclick: () => { ctx.ui.showArchived = !ctx.ui.showArchived; ctx.render(); },
    }, h("span", { class: "bud-chev", text: ctx.ui.showArchived ? "▼" : "▶" }), `🗂️ Archived (${archivedCats.length})`));
    if (ctx.ui.showArchived) {
      for (const cat of archivedCats) {
        archivedBox.append(h("div", { class: "bud-archived-row" },
          h("span", { text: cat.name }),
          ro ? null : h("button", {
            class: "bud-restore",
            type: "button",
            text: "↩ Restore",
            onclick: () => ctx.updateBudget((b) => archiveCategory(b, cat.id, month)),
          }),
        ));
      }
    }
  }

  const actSign = totalActivity < 0 ? "+" : "-";
  const totals = h("div", { class: "bud-totals" },
    h("div", { class: "bud-totals-row" },
      h("div", { class: "bud-tot" },
        h("span", { class: "bud-tot-k", text: "Budgeted " }),
        h("span", { class: "bud-tot-n", text: fmt(totalBudgeted) }),
      ),
      showAct ? h("div", { class: "bud-tot mid" },
        h("span", { class: "bud-tot-k", text: "Activity " }),
        h("span", { class: `bud-tot-n ${totalActivity < 0 ? "in" : "out"}`, text: `${actSign}${fmt(Math.abs(totalActivity))}` }),
      ) : null,
      h("div", { class: "bud-tot end" },
        h("span", { class: "bud-tot-k", text: "Available " }),
        h("span", { class: "bud-tot-n", text: fmt(totalAvailable) }),
      ),
    ),
  );

  root.append(h("div", { class: `bud-view${reorder ? " reordering" : ""}` }, banner, cols, groups, archivedBox, totals, reorderDone));
  if (ctx.ui.focusCat) {
    const id = ctx.ui.focusCat;
    ctx.ui.focusCat = null;
    const cat = (budget.categories || []).find((c) => c.id === id);
    if (cat) openCategory(ctx, cat);
  }
  maybeOpenExpiredGoals(ctx, ro);
}

function commitAssigned(ctx, cat, month, val) {
  if (!Number.isFinite(val)) return;
  const plan = planClawback(ctx.budget(), month, cat.id, val);
  if (plan.direct) {
    ctx.updateBudget((b) => setAssigned(b, month, cat.id, val), { op: opAssign(ctx.budget(), cat.id, val) });
    return;
  }
  if (plan.insufficient) {
    const sheet = openSheet({
      title: "🚫 Not Enough Money",
      body: (host) => {
        host.append(h("p", { class: "lede" }, "That change needs ", h("strong", { class: "neg", text: fmt(plan.shortfall) }), " more than is truly free right now, but only ", h("strong", { text: fmt(plan.available) }), " is assigned in future months that could be freed up."));
        host.append(h("p", { class: "hint", text: "This change can't be made — you'd be assigning money you don't have." }));
        host.append(btn("OK", { block: true, onClick: () => sheet.close() }));
      },
    });
    return;
  }
  if (plan.ok && plan.plan) {
    const sheet = openSheet({
      title: "💎 Free Up Money From Future Months?",
      body: (host) => {
        host.append(h("p", { class: "lede" }, "This change to ", h("strong", { text: cat.name }), " needs ", h("strong", { class: "neg", text: fmt(plan.shortfall) }), " more than is truly free right now — that much is already assigned in future months."));
        host.append(h("p", { class: "kicker", text: "Unassign to cover it:" }));
        for (const step of plan.plan) {
          host.append(h("div", { class: "line" },
            h("span", { text: `${step.categoryName} · ${monthLabel(step.month)}` }),
            h("span", { class: "money neg", text: `−${fmt(step.amount)}` }),
          ));
        }
        host.append(h("div", { class: "line" }, h("strong", { text: "Total Unassigned" }), h("strong", { text: fmt(plan.shortfall) })));
        host.append(btnRow(
          { label: "No, Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Yes, Free It Up", kind: "primary purple", onClick: () => {
            ctx.updateBudget((b) => applyClawback(b, month, plan.plan, cat.id, val, plan.shortfall), { op: opFreeUp(plan.shortfall) });
            sheet.close();

          }},
        ));
      },
    });
    return;
  }
  ctx.updateBudget((b) => setAssigned(b, month, cat.id, val), { op: opAssign(ctx.budget(), cat.id, val) });
}

function categoryRow(ctx, cat, snap, month, today) {
  const budget = ctx.budget();
  const budgeted = Number(snap.budgeted[cat.id] || 0);
  const activity = Number(snap.activity[cat.id] || 0);
  const avail = Number(snap.available[cat.id] || 0);
  const metrics = getGoalMetrics(cat, avail, budgeted, month);
  const monthNote = noteOf(budget, month, cat);
  const persistentNote = cat.note || "";
  const hasNote = !!(monthNote || persistentNote);
  const returned = catReturned(budget, cat, month, budget.monthlyBudgets || {}, inflowsOf(budget));
  const ro = ctx.readOnly();
  const showAct = showActivityCol();
  const hintOn = ctx.ui.avgHintCatId === cat.id;
  const reorder = !!ctx.ui.reorderMode;

  const wrap = h("div", {
    class: "bud-cat" + (reorder ? " reorder" : ""),
    "data-dnd-cat": cat.id,
    "data-dnd-group": cat.groupId,
  });
  const row = h("div", { class: "bud-cat-row " + budgetGridClass() });

  const nameCell = h("div", { class: "bud-cat-name" });
  const nameBtn = h("button", {
    class: "bud-cat-label",
    type: "button",
    text: cat.name,
    onclick: () => {
      if (reorder || cat.creditCardId) return;
      ctx.ui.avgHintCatId = hintOn ? null : cat.id;
      ctx.render();
    },
  });
  nameCell.append(nameBtn);
  if (hasNote) {
    const ico = h("span", { class: "bud-note-ico", text: "📝", role: "button", tabindex: "0" });
    const showTip = () => {
      if (window.matchMedia?.("(hover: none)")?.matches || isTouchUi()) {
        openNotePeek(ctx, cat, monthNote, persistentNote);
        return;
      }
      ico.querySelector(".bud-note-tip")?.remove();
      const tip = h("div", { class: "bud-note-tip" });
      if (monthNote) {
        tip.append(h("div", { class: "bud-note-k", text: "THIS MONTH" }));
        tip.append(h("div", { class: "bud-note-v", text: monthNote }));
      }
      if (persistentNote) {
        tip.append(h("div", { class: "bud-note-k", text: "CATEGORY" }));
        tip.append(h("div", { class: "bud-note-v", text: persistentNote }));
      }
      ico.append(tip);
    };
    const hideTip = (e) => {
      if (e && e.relatedTarget && ico.contains(e.relatedTarget)) return;
      ico.querySelector(".bud-note-tip")?.remove();
    };
    ico.addEventListener("click", (e) => { e.stopPropagation(); showTip(); });
    ico.addEventListener("mouseenter", () => { if (!(window.matchMedia?.("(hover: none)")?.matches || isTouchUi())) showTip(); });
    ico.addEventListener("mouseleave", hideTip);
    nameCell.append(ico);
  }
  if (cat.goal?.type && !metrics?.complete) nameCell.append(h("span", { class: "bud-ico", text: "🎯" }));
  if (metrics?.complete) nameCell.append(h("span", { class: "bud-ico", text: "✅" }));
  if (metrics?.type === "monthly") {
    nameCell.append(h("span", { class: `bud-goal-m ${metrics.underfunded ? "warn" : "ok"}`, text: metrics.underfunded ? `⚠️ ${fmt(metrics.needed)}` : "✓" }));
  }
  if (metrics?.type === "date" && !metrics.complete) {
    nameCell.append(h("span", { class: `bud-goal-m ${metrics.onTrack ? "ok" : "warn"}`, text: metrics.onTrack ? "✓" : `⚠️ ${fmt(metrics.monthlyNeeded)}/mo` }));
  }
  if (metrics?.type === "savings" && !metrics.complete) {
    nameCell.append(h("span", { class: "bud-goal-m sav", text: `${Math.round(metrics.progress)}%` }));
  }
  if (returned > 0.005) nameCell.append(h("span", { class: "bud-returned", text: `↩ ${fmt(returned)}` }));
  row.append(nameCell);

  const amtCell = h("div", { class: "bud-cell right", onclick: (e) => e.stopPropagation() });
  const built = amountInput({
    value: budgeted,
    allowNegative: true,
    disabled: ro || reorder,
    label: cat.name,
    onCommit: (val) => commitAssigned(ctx, cat, month, val),
  });
  const inp = built.matches?.("input.amount-input") ? built : (built.querySelector?.("input") || built);
  inp.classList.add("bud-amt");
  if (!budgeted) inp.classList.add("zero");
  amtCell.append(inp);
  row.append(amtCell);

  if (showAct) {
    const hasA = Math.abs(activity) > 0.005;
    const act = h(hasA ? "button" : "div", {
      class: `bud-cell right bud-act ${activityClass(activity)}`,
      type: hasA ? "button" : undefined,
      text: fmtActivity(activity),
      onclick: hasA ? (e) => { e.stopPropagation(); goMonthActivity(ctx, { categoryId: cat.id }); } : undefined,
    });
    row.append(act);
  }

  const isPos = avail > 0.005, isNeg = avail < -0.005;
  const av = h((isPos || isNeg) && !ro ? "button" : "div", {
    class: `bud-cell right bud-avail ${availableClass(avail)}`,
    type: (isPos || isNeg) && !ro ? "button" : undefined,
    text: fmt(avail),
    onclick: (isPos || isNeg) && !ro ? (e) => {
      e.stopPropagation();
      if (isPos) openMove(ctx, cat.id, null);
      else openMove(ctx, null, cat.id);
    } : undefined,
  });
  row.append(av);
  wrap.append(row);

  if (hintOn && !cat.creditCardId) {
    const ta = trailingAvg(budget, cat.id, month);
    if (ta) {
      const over = ta.avg > budgeted + 0.005;
      wrap.append(h("div", { class: "bud-hint" },
        h("span", { text: `📊 ${ta.monthsUsed}-mo avg spend:` }),
        h("span", { class: over ? "warn" : "ok", text: `${fmt(ta.avg)}/mo` }),
        h("span", { class: "muted", text: `· budgeted ${fmt(budgeted)}` }),
        over ? h("span", { class: "warn", text: `⚠️ under by ${fmt(ta.avg - budgeted)}` }) : null,
      ));
    }
  }

  if (reorder) wrap.append(reorderHandle(ctx, "category", cat.id, cat.name));
  else bindContextMenu(wrap, () => [
    { label: "↕ Reorder", edit: true, onClick: () => { ctx.ui.reorderMode = true; ctx.ui.avgHintCatId = null; ctx.render(); } },
    { label: "⚙️ Category Settings", edit: true, onClick: () => openCategory(ctx, cat) },
    { label: cat.archived ? "↩ Restore Category" : "🗂 Archive Category", edit: true, onClick: () => ctx.updateBudget((b) => archiveCategory(b, cat.id, month)) },
    { label: "📝 Add Note for This Month", edit: true, onClick: () => openNote(ctx, cat) },
    { label: "📊 View Activity", onClick: () => goMonthActivity(ctx, { categoryId: cat.id }) },
  ], { readOnly: ro });
  return wrap;
}

function openMove(ctx, fromId, toId) {
  const budget = ctx.budget();
  const month = ctx.month;
  const snap = budgetSnapshot(budget, month);
  let from = fromId || "rta";
  let to = toId || "";
  let amount = 0;
  if (toId && fromId == null) {
    const av = snap.available[toId] || 0;
    if (av < -0.005) amount = round2(Math.abs(av));
  }
  const sheet = openSheet({
    title: "Move Money",
    body: (host) => {
      const paint = () => {
        const fromAvail = from === "rta" ? Math.max(0, snap.free) : Math.max(0, snap.available[from] || 0);
        const fromSel = h("select", { class: "input" });
        const toSel = h("select", { class: "input" });
        fromSel.append(h("option", { value: "rta", text: `Ready to Assign (${fmt(Math.max(0, snap.free))})` }));
        toSel.append(h("option", { value: "", text: "Select destination..." }), h("option", { value: "rta", text: "Ready to Assign" }));
        for (const g of budget.categoryGroups || []) {
          const og1 = h("optgroup", { label: g.name });
          const og2 = h("optgroup", { label: g.name });
          let n1 = 0;
          let n2 = 0;
          for (const c of budget.categories.filter((c) => c.groupId === g.id && !c.archived)) {
            const av = snap.available[c.id] || 0;
            og1.append(h("option", { value: c.id, text: `${c.name} (${fmt(av)})`, disabled: av <= 0 }));
            n1++;
            if (c.id !== from) { og2.append(h("option", { value: c.id, text: c.name })); n2++; }
          }
          if (n1) fromSel.append(og1);
          if (n2) toSel.append(og2);
        }
        fromSel.value = from;
        toSel.value = to;
        fromSel.addEventListener("change", () => { from = fromSel.value; if (to === from) to = ""; paint(); });
        toSel.addEventListener("change", () => { to = toSel.value; paint(); });
        const err = h("p", { class: "error", text: "" });
        const can = to && from !== to && amount > 0.005;
        host.replaceChildren(
          field("From", fromSel),
          field("To", toSel),
          field(`Amount (max ${fmt(fromAvail)})`, amountInput({ value: amount, onCommit: (n) => { amount = round2(n); paint(); }, onChange: (n) => { amount = round2(n); } })),
          err,
          btnRow(
            { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
            { label: "Move Money", kind: "primary purple", disabled: !can, onClick: () => {
              const avail = from === "rta" ? Math.max(0, snap.free) : Math.max(0, snap.available[from] || 0);
              if (!to || from === to || !(amount > 0.005)) return;
              if (amount > avail + 0.001) { err.textContent = `Only ${fmt(avail)} available.`; return; }
              ctx.updateBudget((b) => moveMoney(b, month, from === "rta" ? null : from, to === "rta" ? null : to, amount), { op: opMove(ctx.budget(), from === "rta" ? null : from, to === "rta" ? null : to, amount) });
              sheet.close();

            }},
          ),
        );
      };
      paint();
    },
  });
}

function catName(budget, id) {
  if (!id || id === "rta") return "Ready to Assign";
  return budget.categories?.find((c) => c.id === id)?.name || "Unknown";
}

export function openCover(ctx, month, note) {
  const budget = ctx.budget();
  const snap = budgetSnapshot(budget, month);
  const overs = (budget.categories || []).filter((c) => !c.archived && !c.creditCardId && (snap.available[c.id] || 0) < -0.005);
  if (!overs.length) { toast("Nothing overspent this month"); return; }
  const total = overs.reduce((s, c) => s + Math.abs(snap.available[c.id] || 0), 0);
  const rta = Math.max(0, snap.free);
  const availOf = (id) => (id === "rta" ? rta : (snap.available[id] || 0));
  const sources = [];
  const before = new Set(overspentMonths(budget, monthKey()).map((o) => o.month));
  const sheet = openSheet({
    title: `Cover Overspending — ${monthLabel(month)}`,
    body: (host) => {
      const paint = () => {
        const covered = sources.reduce((s, src) => s + src.amount, 0);
        const gap = Math.max(0, round2(total - covered));
        const used = new Set(sources.map((s) => s.id));
        const options = [];
        if (rta > 0.005 && !used.has("rta")) options.push({ id: "rta", name: "Ready to Assign", available: rta, group: "" });
        for (const g of budget.categoryGroups || []) {
          for (const c of budget.categories || []) {
            if (c.groupId !== g.id || c.archived || c.creditCardId || used.has(c.id)) continue;
            const av = snap.available[c.id] || 0;
            if (av > 0.005) options.push({ id: c.id, name: c.name, available: av, group: g.name });
          }
        }
        const pool = options.reduce((s, o) => s + o.available, 0) + sources.reduce((s, src) => s + availOf(src.id), 0);
        const noMoney = pool < 0.005 && sources.length === 0;
        const kids = [];
        if (note) kids.push(h("p", { class: "lede", text: note }));
        kids.push(h("p", { class: "kicker", text: "Overspent Categories" }));
        for (const c of overs) {
          kids.push(h("div", { class: "line" }, h("span", { text: c.name }), h("span", { class: "money neg", text: fmt(snap.available[c.id]) })));
        }
        kids.push(h("div", { class: "line" }, h("strong", { text: "Total to Cover" }), h("span", { class: "money neg", text: fmt(-total) })));
        if (noMoney) {
          kids.push(h("p", { class: "hint", text: "There are no available funds in any category or Ready to Assign to cover this overspending. Add income or reduce spending in another category first." }));
        } else {
          if (sources.length) {
            kids.push(h("p", { class: "kicker", text: "Pulling from" }));
            for (const src of sources) {
              kids.push(h("div", { class: "line" },
                h("span", { text: catName(budget, src.id) }),
                h("span", { class: "muted", text: `Available ${fmt(availOf(src.id))}` }),
                h("button", { class: "text-link", type: "button", text: "Remove", onclick: () => {
                  const i = sources.findIndex((s) => s.id === src.id);
                  if (i >= 0) sources.splice(i, 1);
                  paint();
                } }),
              ));
              kids.push(moneyButton(src.amount, (n) => {
                const avail = availOf(src.id);
                const coveredNow = sources.reduce((s, x) => s + x.amount, 0);
                const room = Math.max(0, total - coveredNow) + src.amount;
                src.amount = round2(Math.min(Math.max(0, n), Math.min(avail, room)));
                paint();
              }, { label: catName(budget, src.id) }));
            }
            kids.push(h("div", { class: "line" },
              h("strong", { text: "Remaining gap" }),
              h("span", { class: gap < 0.005 ? "money pos" : "money neg", text: gap < 0.005 ? "Covered" : fmt(-gap) }),
            ));
          }
          if (options.length && gap > 0.005) {
            const sel = h("select", { class: "input" });
            sel.append(h("option", { value: "", text: "Select a category to add..." }));
            let last = null;
            let group = null;
            for (const o of options) {
              if (o.group !== last) {
                if (group) sel.append(group);
                last = o.group;
                group = o.group ? h("optgroup", { label: o.group }) : null;
              }
              const opt = h("option", { value: o.id, text: `${o.name} (${fmt(o.available)} available)` });
              if (group) group.append(opt);
              else sel.append(opt);
            }
            if (group) sel.append(group);
            sel.addEventListener("change", () => {
              const id = sel.value;
              if (!id || sources.some((s) => s.id === id)) return;
              const avail = availOf(id);
              if (avail <= 0.005) return;
              const coveredNow = sources.reduce((s, x) => s + x.amount, 0);
              const rem = Math.max(0, total - coveredNow);
              sources.push({ id, amount: round2(Math.min(avail, rem)) });
              paint();
            });
            kids.push(field("Pull from", sel));
          }
          if (!options.length && gap > 0.005) {
            kids.push(h("p", { class: "hint", text: "No more sources available. You can partially cover and return later." }));
          }
        }
        const canApply = !noMoney && sources.some((s) => s.amount > 0.005);
        kids.push(btn("Apply", { block: true, disabled: !canApply, onClick: () => {
          if (!canApply) return;
          const use = sources.filter((s) => s.amount > 0.005).map((s) => ({ id: s.id, amount: s.amount }));
          const coverAmt = use.reduce((s, x) => s + Number(x.amount || 0), 0);
          ctx.updateBudget((b) => coverOverspending(b, month, use), { op: opCover(coverAmt) });
          sheet.close();
          const b = ctx.budget();
          const today = monthKey();
          const next = overspentMonths(b, today).find((o) => o.month > month);
          if (next) {
            const created = !before.has(next.month);
            ctx.setMonth(next.month);
            openCover(ctx, next.month, created ? `Covering overspending in ${monthLabel(month)} created overspending in ${monthLabel(next.month)}. Please cover it below.` : null);
            return;
          }
          const stillHere = (b.categories || []).some((c) => !c.archived && !c.creditCardId && available(b, c.id, month) < -0.005);

        }}));
        host.replaceChildren(...kids);
      };
      paint();
    },
  });
}

export function maybeOpenExpiredGoals(ctx, ro) {
  if (ro || !expiredDateGoals(ctx.budget()).length) {
    ctx.ui.expiredGoalsOpen = false;
    return;
  }
  if (ctx.ui.expiredGoalsOpen || document.querySelector(".scrim")) return;
  ctx.ui.expiredGoalsOpen = true;
  queueMicrotask(() => openExpiredGoals(ctx));
}

function openExpiredGoals(ctx) {
  const cats = expiredDateGoals(ctx.budget());
  if (!cats.length) { ctx.ui.expiredGoalsOpen = false; return; }
  const resolutions = Object.fromEntries(cats.map((c) => [c.id, null]));
  let subId = null;
  let newDate = "";
  let newAmount = 0;
  let subError = "";

  const sheet = openSheet({
    title: "🏁 Goals Past Their Date",
    blocking: true,
    body: (host) => paint(host),
    onClose: () => { ctx.ui.expiredGoalsOpen = false; },
  });

  function setTitle(text, host) {
    const root = host?.closest?.(".sheet") || document.querySelector(".scrim:last-of-type .sheet");
    const el = root?.querySelector(".sheet-title");
    if (el) el.textContent = text;
  }

  function paint(host = sheet.content) {
    host.replaceChildren();
    if (subId) {
      const cat = cats.find((c) => c.id === subId);
      setTitle(`Set New Goal — ${cat.name}`, host);
      host.append(h("p", { class: "eg-lede", text: "Enter a new target amount and date. Both are required." }));
      const amount = amountInput({
        label: "New Target Amount ($)",
        value: newAmount || undefined,
        placeholder: "e.g. 2000",
        onCommit: (v) => {
          newAmount = v;
          subError = "";
          paint();
        },
      });
      const date = h("input", {
        class: "input",
        type: "month",
        min: nextMonth(monthKey()),
        value: newDate,
        oninput: (e) => {
          newDate = e.target.value;
          subError = "";
          const confirmBtn = host.querySelector("[data-eg-confirm]");
          if (confirmBtn) confirmBtn.disabled = !newDate || !newAmount;
        },
      });
      host.append(amount, field("New Target Date", date));
      if (subError) host.append(h("div", { class: "eg-err", text: subError }));
      const confirm = btn("Confirm", {
        kind: "good",
        disabled: !newDate || !newAmount,
        onClick: () => {
          const err = validateNewDateGoal({ date: newDate, amount: newAmount, todayMonth: monthKey() });
          if (err) { subError = err; paint(); return; }
          resolutions[subId] = { date: newDate, amount: newAmount };
          subId = null;
          newDate = "";
          newAmount = 0;
          subError = "";
          paint();
        },
      });
      confirm.dataset.egConfirm = "1";
      host.append(h("div", { class: "btn-row" },
        btn("← Back", { kind: "ghost", onClick: () => { subId = null; newDate = ""; newAmount = 0; subError = ""; paint(); } }),
        confirm,
      ));
      return;
    }

    setTitle("🏁 Goals Past Their Date", host);
    host.append(h("p", { class: "eg-lede", text: "The following categories had target-by-date goals that have passed. Please set a new goal or remove the goal for each one before continuing." }));
    for (const cat of cats) {
      const res = resolutions[cat.id];
      const card = h("div", { class: "eg-card" + (res ? " resolved" : "") });
      card.append(h("div", { class: "eg-card-h" },
        h("div", {},
          h("div", { class: "eg-name", text: cat.name }),
          h("div", { class: "eg-meta", text: `Goal: ${fmt(cat.goal.target)} by ${cat.goal.targetDate}` }),
        ),
        res ? h("div", { class: "eg-check", text: "✅" }) : null,
      ));
      if (res) {
        card.append(h("div", { class: "eg-plan", text: res === "remove"
          ? "Goal will be removed. Rollover set to Roll Over."
          : `New goal: ${fmt(res.amount)} by ${res.date}` }));
      }
      const setBtn = btn(res && res !== "remove" ? "✏️ Change Goal" : "Set New Goal", {
        onClick: () => { subId = cat.id; newDate = ""; newAmount = 0; subError = ""; paint(); },
      });
      const removeBtn = btn(res === "remove" ? "✓ Removing" : "Remove Goal", {
        kind: "ghost danger",
        onClick: () => { resolutions[cat.id] = "remove"; paint(); },
      });
      setBtn.classList.add("small");
      removeBtn.classList.add("small");
      card.append(h("div", { class: "eg-actions" }, setBtn, removeBtn));
      host.append(card);
    }
    const remaining = cats.filter((c) => !resolutions[c.id]).length;
    const allResolved = remaining === 0;
    host.append(btn(
      allResolved ? "✅ Done — Apply Changes" : `Resolve all ${remaining} remaining to continue`,
      {
        kind: "good",
        block: true,
        disabled: !allResolved,
        onClick: () => {
          if (!allResolved) return;
          ctx.updateBudget((b) => applyExpiredGoalResolutions(b, resolutions));
          ctx.ui.expiredGoalsOpen = false;
          sheet.close();
        },
      },
    ));
  }
}

function openAuto(ctx) {
  const expired = expiredDateGoals(ctx.budget());
  if (expired.length) {
    const sheet = openSheet({
      title: "⚠️ Expired Goals",
      body: (host) => {
        host.append(h("p", { class: "eg-lede", text: "Auto-Assign can't run until all expired target-by-date goals are resolved. Please update or remove them first." }));
        host.append(btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Resolve Goals →", onClick: () => { sheet.close(); ctx.ui.expiredGoalsOpen = true; openExpiredGoals(ctx); } },
        ));
      },
    });
    return;
  }
  runAuto(ctx, ctx.month, null);
}

function stillUnderfunded(budget, mk) {
  return (budget.categories || []).some((cat) => {
    if (!cat.goal?.type || cat.archived) return false;
    const avail = available(budget, cat.id, mk);
    const budgeted = (budget.monthlyBudgets?.[mk] || {})[cat.id] || 0;
    const m = getGoalMetrics(cat, avail, budgeted, mk);
    if (!m || m.complete) return false;
    return (m.type === "monthly" && m.underfunded) || (m.type === "date" && !m.onTrack);
  });
}

function runAuto(ctx, month, carried) {
  const budget = ctx.budget();
  const result = computeMonthAssignments(budget, month, budget.monthlyBudgets || {}, inflowsOf(budget));
  const all = carried ? carried.map((b) => ({ ...b, assignments: [...(b.assignments || [])] })) : [];
  if (!result.assignments.length) {
    if (!all.length) { toast("Nothing to assign. Goals are funded, or Ready to Assign is empty."); return; }
    proceedAfter(ctx, month, all);
    return;
  }
  openAssignPreview(ctx, month, result, all);
}

function openAssignPreview(ctx, month, result, all) {
  const budget = ctx.budget();
  const amounts = {};
  result.assignments.forEach((a) => { amounts[a.categoryId] = a.amount; });
  const sheet = openSheet({
    title: `✨ Auto-Assign — ${monthLabel(month)}`,
    body: (host) => {
      const paint = () => {
        const total = Object.values(amounts).reduce((s, v) => s + (Number(v) || 0), 0);
        const remaining = globalFree(ctx.budget(), month) - total;
        const kids = [h("p", { class: "lede", text: "Review the suggested amounts below. Tap any amount to adjust it before confirming." })];
        for (const a of result.assignments) {
          const cat = budget.categories.find((c) => c.id === a.categoryId);
          kids.push(h("div", { class: "line" }, h("span", { text: cat?.name || "Category" }), moneyButton(amounts[a.categoryId] || 0, (n) => {
            amounts[a.categoryId] = round2(Math.max(0, n));
            paint();
          })));
        }
        kids.push(h("div", { class: "line" },
          h("span", { text: "Remaining RTA after assignment" }),
          h("span", { class: remaining < -0.001 ? "money neg" : "money pos", text: fmt(remaining) }),
        ));
        if (remaining < -0.001) kids.push(h("p", { class: "error", text: "Total exceeds your Ready to Assign — reduce one or more amounts." }));
        const ok = remaining >= -0.001 && total > 0.005;
        kids.push(h("div", { class: "row gap" },
          btn("Cancel", { kind: "ghost", onClick: () => sheet.close() }),
          btn("Confirm & Assign", { kind: "primary good", block: true, disabled: !ok, onClick: () => {
            if (!ok) return;
            const autoAmt = Object.values(amounts).reduce((s, v) => s + (Number(v) || 0), 0);
            ctx.updateBudget((b) => applyAssignments(b, month, amounts), { op: opAutoAssign(autoAmt) });
            sheet.close();
            const applied = result.assignments.map((a) => ({ categoryId: a.categoryId, amount: amounts[a.categoryId] || 0 })).filter((a) => a.amount > 0.005);
            const next = [...all];
            if (applied.length) next.push({ month, assignments: applied });
            proceedAfter(ctx, month, next);
          }}),
        ));
        host.replaceChildren(...kids);
      };
      paint();
    },
  });
}

function proceedAfter(ctx, month, all) {
  const budget = ctx.budget();
  const left = globalFree(budget, month);
  if (stillUnderfunded(budget, month) || !(left > 0.005)) { openRecap(ctx, all); return; }
  const goals = (budget.categories || []).filter((c) => {
    if (c.goal?.type !== "savings" || c.archived) return false;
    const cur = available(budget, c.id, month);
    return (c.goal.target || 0) - cur > 0.001;
  }).map((c) => {
    const current = available(budget, c.id, month);
    const target = c.goal.target || 0;
    return { id: c.id, name: c.name, current, target, need: Math.max(0, target - current) };
  });
  if (goals.length) openSavings(ctx, month, all, goals, left);
  else if ((budget.categories || []).some((c) => c.goal?.type && !c.archived)) openCascade(ctx, month, all, left);
  else openRecap(ctx, all);
}

function openSavings(ctx, month, all, goals, left) {
  const amounts = {};
  const sheet = openSheet({
    title: "💰 Fund Savings Goals?",
    body: (host) => {
      const paint = () => {
        const allocated = Object.values(amounts).reduce((s, v) => s + (Number(v) || 0), 0);
        const after = left - allocated;
        const kids = [h("p", { class: "lede", text: `You have ${fmt(left)} left over after funding this month's other goals. Enter how much to put toward any savings goals below — these aren't filled automatically.` })];
        for (const g of goals) {
          kids.push(h("div", { class: "pair" },
            h("div", { class: "line" },
              h("strong", { text: g.name }),
              h("span", { class: "muted", text: `${fmt(g.current)} of ${fmt(g.target)} · needs ${fmt(g.need)}` }),
            ),
            moneyButton(amounts[g.id] || 0, (n) => {
              amounts[g.id] = round2(Math.max(0, Math.min(n, g.need)));
              paint();
            }),
          ));
        }
        kids.push(h("div", { class: "line" },
          h("span", { text: "Remaining after allocations" }),
          h("span", { class: after < -0.001 ? "money neg" : "money pos", text: fmt(after) }),
        ));
        if (after < -0.001) kids.push(h("p", { class: "error", text: "You've allocated more than what's available — reduce one or more amounts." }));
        const ok = after >= -0.001 && allocated > 0.005;
        kids.push(h("div", { class: "row gap" },
          btn("Skip", { kind: "ghost", onClick: () => { sheet.close(); afterSavings(ctx, month, all, left); } }),
          btn("Assign & Continue", { kind: "primary good", block: true, disabled: !ok, onClick: () => {
            if (!ok) return;
            const autoAmt = Object.values(amounts).reduce((s, v) => s + (Number(v) || 0), 0);
            ctx.updateBudget((b) => applyAssignments(b, month, amounts), { op: opAutoAssign(autoAmt) });
            sheet.close();
            const applied = Object.entries(amounts).filter(([, n]) => n > 0.005).map(([categoryId, amount]) => ({ categoryId, amount }));
            const next = all.map((b) => ({ ...b, assignments: [...(b.assignments || [])] }));
            const bucket = next.find((a) => a.month === month);
            if (applied.length && bucket) bucket.assignments.push(...applied);
            else if (applied.length) next.push({ month, assignments: applied });
            afterSavings(ctx, month, next, globalFree(ctx.budget(), month));
          }}),
        ));
        host.replaceChildren(...kids);
      };
      paint();
    },
  });
}

function afterSavings(ctx, month, all, left) {
  const budget = ctx.budget();
  if (left > 0.005 && (budget.categories || []).some((c) => c.goal?.type && !c.archived)) openCascade(ctx, month, all, left);
  else openRecap(ctx, all);
}

function openCascade(ctx, month, all, left) {
  const nxt = nextMonth(month);
  const sheet = openSheet({
    title: "🎉 This Month's Goals Funded!",
    body: (host) => {
      host.append(h("p", { class: "lede" }, "All goals for ", h("strong", { text: monthLabel(month) }), " are fully funded. You still have ", h("strong", { text: fmt(left) }), " left to assign."));
      host.append(btn("🚀 Fund All Future Months", { kind: "primary good", block: true, onClick: () => {
        ctx.updateBudget((b) => {
          let cur = b;
          let mk = nxt;
          const extra = [];
          for (let i = 0; i < 24; i++) {
            const res = computeMonthAssignments(cur, mk, cur.monthlyBudgets || {}, inflowsOf(cur));
            if (!res.assignments.length) break;
            extra.push({ month: mk, assignments: res.assignments.map((a) => ({ categoryId: a.categoryId, amount: a.amount })) });
            const am = {};
            res.assignments.forEach((a) => { am[a.categoryId] = a.amount; });
            cur = applyAssignments(cur, mk, am);
            mk = nextMonth(mk);
          }
          sheet._extra = extra;
          return cur;
        });
        sheet.close();
        openRecap(ctx, [...all, ...(sheet._extra || [])]);
      }}));
      host.append(btn(`Continue → ${monthLabel(nxt)} Only`, { kind: "ghost", block: true, onClick: () => {
        sheet.close();
        runAuto(ctx, nxt, all);
      }}));
      host.append(btn("Stop Here", { kind: "ghost", block: true, onClick: () => { sheet.close(); openRecap(ctx, all); } }));
    },
  });
}

function openRecap(ctx, all) {
  const budget = ctx.budget();
  const blocks = (all || []).map((block) => ({
    month: block.month,
    items: (block.assignments || []).filter((a) => a.amount > 0.005).map((a) => ({
      name: budget.categories.find((c) => c.id === a.categoryId)?.name || "Category",
      amount: a.amount,
    })),
  })).filter((b) => b.items.length);
  if (!blocks.length) { toast("Assigned"); return; }
  const grand = blocks.reduce((s, b) => s + b.items.reduce((t, i) => t + i.amount, 0), 0);
  const sheet = openSheet({
    title: "✨ Auto-Assign Recap",
    body: (host) => {
      host.append(h("p", { class: "lede", text: "Here's everything that was assigned:" }));
      for (const block of blocks) {
        host.append(h("p", { class: "kicker", text: monthLabel(block.month) }));
        for (const item of block.items) {
          host.append(h("div", { class: "line" }, h("span", { text: item.name }), h("span", { class: "money pos", text: `+${fmt(item.amount)}` })));
        }
        const sub = block.items.reduce((s, i) => s + i.amount, 0);
        host.append(h("div", { class: "line" }, h("span", { class: "muted", text: "Subtotal" }), h("span", { text: fmt(sub) })));
      }
      host.append(h("div", { class: "line" }, h("strong", { text: "Total Assigned" }), h("strong", { text: fmt(grand) })));
      host.append(btn("Done", { block: true, onClick: () => sheet.close() }));
    },
  });
}

function openCategory(ctx, cat) {
  const budget = ctx.budget();
  const month = ctx.month;
  const today = monthKey();
  const past = month < today;
  let tab = cat.creditCardId ? "note" : "goal";
  let name = cat.name;
  let nameError = "";
  let groupId = cat.groupId;
  let note = cat.note || "";
  const changes = cat.rolloverChanges || [];
  const applicable = changes.filter((c) => c.month <= month).sort((a, b) => b.month.localeCompare(a.month));
  let rollover = applicable[0]?.type || cat.rollover || "rollover";
  let rolloverMax = cat.rolloverMax || 0;
  let goalType = cat.goal?.type || "";
  let goalTarget = cat.goal?.target || 0;
  let goalDate = cat.goal?.targetDate || "";
  let deleteConfirm = false;
  const used = (budget.transactions || []).some((t) => t.categoryId === cat.id || t.splits?.some((s) => s.categoryId === cat.id));
  const tabs = cat.creditCardId ? [["note", "📝 Note"]] : [["goal", "🎯 Goal"], ["rollover", "🔄 Rollover"], ["note", "📝 Note"]];
  const sheet = openSheet({
    title: "Category Settings",
    closeLabel: "Discard",
    body: (host) => {
      const paint = () => {
        const nm = textInput({ value: name });
        nm.addEventListener("input", () => { name = nm.value; nameError = ""; });
        const group = h("select", { class: "input", disabled: !!cat.creditCardId });
        for (const g of budget.categoryGroups || []) {
          if (!cat.creditCardId && g.name === "Credit Card Payments") continue;
          if (cat.creditCardId && g.name !== "Credit Card Payments" && g.id !== cat.groupId) continue;
          group.append(h("option", { value: g.id, text: g.name }));
        }
        group.value = groupId;
        group.addEventListener("change", () => { groupId = group.value; });
        const tabBar = h("div", { class: "cat-tabs" });
        for (const [id, lbl] of tabs) {
          tabBar.append(h("button", {
            type: "button",
            class: tab === id ? "cat-tab on" : "cat-tab",
            text: lbl,
            onclick: () => { tab = id; paint(); },
          }));
        }
        const kids = [
          field("Category Name", nm),
          errLine(nameError),
          field("Group", group),
        ];
        if (cat.creditCardId) kids.push(h("div", { class: "form-muted", text: "Credit card payment categories can't be moved." }));
        kids.push(tabBar);
        if (cat.creditCardId && tab !== "note") {
          kids.push(h("div", { class: "soft-box", text: "Credit card payment categories automatically roll over their full balance each month and don't support goals. The available amount is cash set aside to pay the card. It goes up when funded card spending is moved here, and down when you pay the card. It can differ from the card balance." }));
        }
        if (tab === "goal" && !cat.creditCardId) {
          const list = h("div", { class: "opt-list" });
          for (const gt of GOAL_TYPES) {
            list.append(optCard({
              name: "goal-type", value: gt.value, checked: goalType === gt.value,
              title: gt.label, desc: gt.desc,
              onChange: (v) => { goalType = v; paint(); },
            }));
          }
          kids.push(field("Goal Type", list));
          if (goalType === "savings") kids.push(field("Savings Target ($)", amountInput({ value: goalTarget, onCommit: (n) => { goalTarget = n; }, placeholder: "e.g. 1000" })));
          if (goalType === "monthly") kids.push(field("Monthly Amount ($)", amountInput({ value: goalTarget, onCommit: (n) => { goalTarget = n; }, placeholder: "e.g. 500" })));
          if (goalType === "date") {
            kids.push(field("Total Target ($)", amountInput({ value: goalTarget, onCommit: (n) => { goalTarget = n; }, placeholder: "e.g. 3000" })));
            kids.push(field("Target Date", h("input", { class: "input", type: "month", value: goalDate, min: today, onchange: (e) => { goalDate = e.target.value; } })));
          }
        }
        if (tab === "rollover" && !cat.creditCardId) {
          if (goalType === "date") {
            kids.push(h("div", { class: "soft-box", text: "🏁 By-date goal categories automatically roll over up to your target amount each month, and return any excess to Ready to Assign. This can't be changed." }));
          } else {
            const filtered = goalType === "savings" ? ROLLOVER_OPTS.filter((o) => o.value !== "return") : ROLLOVER_OPTS;
            const effectiveMin = goalType === "savings" ? (goalTarget || 0) : 0;
            if (past) kids.push(h("div", { class: "warn-box", text: "🔒 Rollover changes apply from the current month forward. Viewing a past month — rollover shown is read-only." }));
            const label = `Rollover Behavior${(!past && month) ? ` (effective from ${monthLabel(month)})` : ""}`;
            const list = h("div", { class: "opt-list" });
            for (const opt of filtered) {
              list.append(optCard({
                name: "roll", value: opt.value, checked: rollover === opt.value, disabled: past,
                title: opt.title, desc: opt.desc,
                onChange: (v) => { rollover = v; paint(); },
              }));
            }
            kids.push(field(label, list));
            if (!past && rollover === "max") {
              kids.push(field(
                "Maximum rollover ($)" + (effectiveMin > 0 ? " — minimum " + fmt(effectiveMin) : ""),
                amountInput({
                  value: Math.max(rolloverMax, effectiveMin),
                  onCommit: (v) => { rolloverMax = Math.max(v, effectiveMin); },
                  placeholder: "e.g. 200",
                }),
              ));
              if (goalType === "savings" && rolloverMax < effectiveMin) {
                kids.push(h("div", { class: "gold-note", text: `Cap can't be less than your savings target (${fmt(effectiveMin)}). It will be set to ${fmt(effectiveMin)}.` }));
              }
            }
          }
        }
        if (tab === "note") {
          const parts = splitGoalNote(note);
          const ta = h("textarea", { class: "input note-area", rows: "6", placeholder: "Add a note about this category..." });
          ta.value = parts.editable;
          ta.addEventListener("input", () => { note = joinGoalNote(ta.value, parts.changes); });
          kids.push(field("Note", ta));
          if (parts.changes) {
            kids.push(h("div", { class: "goal-log" },
              h("div", { class: "goal-log-h", text: "Goal Changes (auto-recorded)" }),
              h("div", { class: "goal-log-b", text: parts.changes }),
            ));
          }
        }
        kids.push(btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Save Changes", onClick: () => {
            const titled = toTitleCase(name.trim());
            if (!titled) { nameError = "Category name can't be empty."; paint(); return; }
            if (ctx.budget().categories.some((c) => c.id !== cat.id && c.name.toLowerCase() === titled.toLowerCase())) {
              nameError = `A category named "${name.trim()}" already exists.`;
              paint();
              return;
            }
            const goalObj = cat.creditCardId ? (cat.goal || null) : (goalType ? { type: goalType, target: goalTarget, ...(goalType === "date" ? { targetDate: goalDate } : {}) } : null);
            const nextNote = cat.creditCardId ? note : withGoalChange(note, cat.goal, goalObj);
            let rolloverChanges = [...(cat.rolloverChanges || [])];
            const effectiveMonth = past ? today : month;
            const cur = (cat.rolloverChanges || []).filter((c) => c.month <= effectiveMonth).sort((a, b) => b.month.localeCompare(a.month))[0]?.type || cat.rollover || "rollover";
            if (!past && rollover !== cur && goalType !== "date") {
              rolloverChanges = rolloverChanges.filter((c) => c.month !== effectiveMonth);
              rolloverChanges.push({ month: effectiveMonth, type: rollover });
            }
            const max = goalType === "savings" ? Math.max(rolloverMax, goalTarget || 0) : rolloverMax;
            const goalChanged = JSON.stringify(cat.goal || null) !== JSON.stringify(goalObj || null);
            ctx.updateBudget((b) => setCategory(b, { ...cat, name: titled, groupId, note: nextNote, rollover: cat.rollover || "rollover", rolloverChanges, rolloverMax: rollover === "max" ? max : 0, goal: goalObj }), goalChanged ? { op: opGoal(ctx.budget(), cat) } : undefined);
            sheet.close();
          }},
        ));
        const foot = h("div", { class: "cat-foot" });
        foot.append(btn(cat.archived ? "↩ Restore Category" : "🗂 Archive Category", { kind: "ghost amber", onClick: () => { ctx.updateBudget((b) => archiveCategory(b, cat.id, month)); sheet.close(); } }));
        if (!cat.archived) foot.append(h("div", { class: "form-muted center", text: "Archiving moves this to \"Uncategorized\" and tags the name with today's date" }));
        if (deleteConfirm) {
          foot.append(h("div", { class: "danger-note", text: `Delete "${cat.name}"? Any money assigned to it (in any month) returns to Ready to Assign. This cannot be undone.` }));
          foot.append(h("div", { class: "row gap" },
            btn("Cancel", { kind: "ghost", onClick: () => { deleteConfirm = false; paint(); } }),
            btn("Confirm Delete", { kind: "danger", onClick: () => { ctx.updateBudget((b) => deleteCategory(b, cat.id)); sheet.close(); } }),
          ));
        } else {
          foot.append(btn("🗑 Delete Category", { kind: "ghost danger", disabled: used, onClick: () => { if (used) return; deleteConfirm = true; paint(); } }));
          if (used) foot.append(h("div", { class: "form-muted center", text: "Has transactions (incl. splits) — archive instead, or move its transactions to another category first" }));
        }
        kids.push(foot);
        host.replaceChildren(...kids.filter(Boolean));
      };
      paint();
    },
  });
}

function openNote(ctx, cat) {
  const month = ctx.month;
  const existing = noteOf(ctx.budget(), month, cat);
  const ta = h("textarea", { class: "input", rows: "4" });
  ta.value = existing;
  const sheet = openSheet({
    title: cat.name,
    body: (host) => {
      host.append(h("p", { class: "hint", text: `Note for ${monthLabel(month)}. Shown beside the category and on transactions in this month.` }));
      host.append(field("Month note", ta));
      if (cat.note) host.append(h("p", { class: "hint", text: cat.note }));
      host.append(btn("Save note", { block: true, onClick: () => { ctx.updateBudget((b) => setMonthNote(b, month, cat.id, ta.value)); sheet.close(); } }));
    },
  });
}

function openAddCategory(ctx) {
  const budget = ctx.budget();
  let name = "";
  let nameError = "";
  let groupId = (budget.categoryGroups || []).find((g) => g.name !== "Credit Card Payments")?.id || budget.categoryGroups[0]?.id || "";
  let rollover = "rollover";
  let rolloverMax = 0;
  const sheet = openSheet({
    title: "New Category",
    closeLabel: "Discard",
    body: (host) => {
      const paint = () => {
        const nm = textInput({ placeholder: "e.g. Coffee", value: name });
        // The Add button follows the name as it's typed (it used to wait for a repaint).
        let addBtn = null;
        const syncAdd = () => { if (addBtn) addBtn.disabled = !name.trim() || !groupId; };
        nm.addEventListener("input", () => { name = nm.value; nameError = ""; syncAdd(); });
        const group = h("select", { class: "input" });
        for (const g of budget.categoryGroups || []) if (g.name !== "Credit Card Payments") group.append(h("option", { value: g.id, text: g.name }));
        group.value = groupId || "";
        group.addEventListener("change", () => { groupId = group.value; syncAdd(); });
        const picker = h("div");
        for (const opt of ROLLOVER_OPTS) {
          picker.append(optCard({
            name: "new-roll", value: opt.value, checked: rollover === opt.value,
            title: opt.title, desc: opt.desc,
            onChange: (v) => { rollover = v; paint(); },
          }));
        }
        const kids = [
          h("div", { class: "two-col" }, field("Name", nm), field("Group", group)),
          errLine(nameError),
          field("Rollover Behavior", picker),
        ];
        if (rollover === "max") {
          kids.push(field("Maximum rollover ($)", amountInput({ value: rolloverMax, onCommit: (n) => { rolloverMax = n; }, placeholder: "e.g. 200" })));
        }
        kids.push(btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Add Category", kind: "primary purple", disabled: !name.trim() || !groupId, onClick: () => {
            if (!name.trim() || !groupId) return;
            if ((ctx.budget().categories || []).some((c) => c.name.toLowerCase() === name.trim().toLowerCase())) {
              nameError = `A category named "${name.trim()}" already exists. Choose a different name.`;
              paint();
              return;
            }
            const res = addCategory(ctx.budget(), { name, groupId, rollover, rolloverMax: rollover === "max" ? rolloverMax : 0 });
            if (res.error) { nameError = res.error; paint(); return; }
            ctx.updateBudget(() => res.budget);
            sheet.close();
          }},
        ));
        host.replaceChildren(...kids.filter(Boolean));
        addBtn = [...host.querySelectorAll("button")].find((b) => b.textContent.trim() === "Add Category") || null;
        syncAdd();
        nm.focus();
      };
      paint();
    },
  });
}


function svgEl(tag, attrs = {}, ...kids) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "text") el.textContent = String(v);
    else el.setAttribute(k, String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid);
  }
  return el;
}

function axisMoney(v) {
  const n = Math.round(v);
  const s = Math.abs(n).toLocaleString("en-US");
  return (n < 0 ? "-$" : "$") + s;
}

function budgetHistoryData(budget, today = monthKey()) {
  const start = budgetStart(budget) || today;
  const end = [furthestMonth(budget, today), today].sort().pop();
  const months = [];
  let mk = start;
  let guard = 0;
  while (mk <= end && guard < 600) {
    months.push(mk);
    mk = nextMonth(mk);
    guard++;
  }
  const mb = budget.monthlyBudgets || {};
  const inf = inflowsOf(budget);
  return months.map((mk) => {
    const income = Number(inf[mk] || 0);
    const budgeted = Object.values(mb[mk] || {}).reduce((s, v) => s + Number(v || 0), 0);
    const spent = (budget.transactions || []).filter((tx) => tx.date && tx.date.startsWith(mk) && tx.type === "expense" && tx.categoryId !== RTA).reduce((s, tx) => s + Number(tx.amount || 0), 0);
    const trulyFree = readyToAssign(budget, mk, mb, inf, today);
    return { month: mk, label: monthLabelShort(mk), income, budgeted, spent, trulyFree };
  });
}

export const HISTORY_RANGES = [["6", "6M"], ["12", "1Y"], ["24", "2Y"], ["all", "All"]];

/**
 * The months the chart shows: the last `range` months up to today, plus any future months already planned.
 * By "year", each bar is a calendar year: income, budgeted and spent add up; Truly Free is the year's last month.
 */
export function historyView(series, { range = "12", by = "month", today = monthKey() } = {}) {
  let rows = series;
  if (range !== "all") {
    const n = Number(range) || 12;
    let from = today;
    for (let i = 1; i < n; i++) from = prevMonth(from);
    rows = series.filter((r) => r.month >= from);
  }
  if (by !== "year") {
    return rows.map((r, i) => ({ ...r, label: monthShortName(r.month, i === 0 || r.month.endsWith("-01")) }));
  }
  const years = [];
  for (const r of rows) {
    const y = r.month.slice(0, 4);
    let g = years[years.length - 1];
    if (!g || g.year !== y) { g = { year: y, month: r.month, label: y, income: 0, budgeted: 0, spent: 0, trulyFree: 0 }; years.push(g); }
    g.income += r.income;
    g.budgeted += r.budgeted;
    g.spent += r.spent;
    g.trulyFree = r.trulyFree;
    g.month = r.month;
  }
  return years.map((g) => ({ ...g, income: round2(g.income), budgeted: round2(g.budgeted), spent: round2(g.spent) }));
}

function monthShortName(mk, withYear) {
  const [y, m] = mk.split("-").map(Number);
  const name = new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "short" });
  return withYear ? `${name} ’${String(y).slice(2)}` : name;
}

function niceAxisStep(span, intervals) {
  const raw = Math.max(span, 1) / intervals;
  const exp = Math.floor(Math.log10(raw));
  const base = 10 ** exp;
  const frac = raw / base;
  const nice = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10;
  return nice * base;
}

function nextNiceStep(step) {
  const exp = Math.floor(Math.log10(step));
  const base = 10 ** exp;
  const frac = step / base;
  if (frac <= 1) return 2 * base;
  if (frac <= 2) return 5 * base;
  return 10 * base;
}

function historyChart(series) {
  const W = 320, H = 200;
  const L = 40, R = 312, T = 8, B = 176;
  const plotW = R - L, plotH = B - T;
  const dataMin = Math.min(0, ...series.map((s) => s.trulyFree));
  const dataMax = Math.max(1, ...series.map((s) => Math.max(s.income, s.spent, s.trulyFree, 0)));
  let step = niceAxisStep(dataMax - dataMin, 4);
  let yMin = dataMin < 0 ? Math.floor(dataMin / step) * step : 0;
  let yMax = yMin + step * 4;
  while (yMax < dataMax) {
    step = nextNiceStep(step);
    yMin = dataMin < 0 ? Math.floor(dataMin / step) * step : 0;
    yMax = yMin + step * 4;
  }
  const span = yMax - yMin || 1;
  const y = (v) => B - ((v - yMin) / span) * plotH;
  const n = series.length;
  const slot = plotW / n;
  const barW = Math.min(14, slot * 0.28);
  const labelEvery = Math.max(1, Math.ceil(n / 6));
  const ticks = 4;
  const kids = [];
  for (let i = 0; i <= ticks; i++) {
    const val = yMin + (step * i);
    const yy = y(val);
    kids.push(svgEl("line", { x1: L, x2: R, y1: yy, y2: yy, stroke: "var(--line)", "stroke-width": "1", "stroke-dasharray": "3 3" }));
    kids.push(svgEl("text", { x: L - 4, y: yy + 3, "text-anchor": "end", "font-size": "10", fill: "var(--ink-2)", text: axisMoney(val) }));
  }
  if (yMin < -0.005) {
    const z = y(0);
    kids.push(svgEl("line", { x1: L, x2: R, y1: z, y2: z, stroke: "var(--ink-2)", "stroke-width": "1" }));
  }
  series.forEach((s, i) => {
    const cx = L + (i + 0.5) * slot;
    const iy = y(Math.max(0, s.income));
    const sy = y(Math.max(0, s.spent));
    kids.push(svgEl("rect", { x: cx - barW - 1, y: iy, width: barW, height: Math.max(0, B - iy), fill: "var(--good)" }));
    kids.push(svgEl("rect", { x: cx + 1, y: sy, width: barW, height: Math.max(0, B - sy), fill: "var(--danger)" }));
    // Only every few labels when there are many bars, always including the last one.
    if ((n - 1 - i) % labelEvery === 0) kids.push(svgEl("text", { x: cx, y: H - 8, "text-anchor": "middle", "font-size": "10", fill: "var(--ink-2)", text: s.label }));
  });
  const pts = series.map((s, i) => {
    const cx = L + (i + 0.5) * slot;
    return `${cx},${y(s.trulyFree)}`;
  }).join(" ");
  kids.push(svgEl("polyline", { points: pts, fill: "none", stroke: "var(--navy)", "stroke-width": "2", "stroke-linejoin": "round", "stroke-linecap": "round" }));
  return svgEl("svg", {
    class: "hist-chart",
    viewBox: `0 0 ${W} ${H}`,
    width: "100%",
    height: "200",
    role: "img",
    "aria-label": "Budget history: income, spent, and truly free",
  }, ...kids);
}

export function openHistory(ctx) {
  const budget = ctx.budget();
  const today = monthKey();
  const series = budgetHistoryData(budget, today);
  const ranges = HISTORY_RANGES.map(([v]) => v);
  let range = ranges.includes(ctx.ui.historyRange) ? ctx.ui.historyRange : "12";
  let by = ctx.ui.historyBy === "year" ? "year" : "month";
  let repaint = null;
  if (ctx.ui.historyRange === undefined) {
    // First open since the app started: use the choice saved on this device.
    Promise.all([deviceGet("historyRange"), deviceGet("historyBy")]).then(([r, b]) => {
      ctx.ui.historyRange = ranges.includes(r) ? r : "12";
      ctx.ui.historyBy = b === "year" ? "year" : "month";
      if (ctx.ui.historyRange !== range || ctx.ui.historyBy !== by) { range = ctx.ui.historyRange; by = ctx.ui.historyBy; repaint?.(); }
    }).catch(() => {});
  }
  openSheet({
    title: "📈 Budget History",
    body: (host) => {
      const paint = () => {
        clear(host);
        // Jump to Today opens this month's budget.
        host.append(btn(`📍 Jump to Today (${monthLabelShort(today)})`, {
          kind: "primary",
          block: true,
          onClick: () => ctx.setMonth(today),
        }));
        const tabs = (opts, cur, set, label) => h("div", { class: "seg hist-seg", role: "tablist", "aria-label": label },
          ...opts.map(([v, text]) => h("button", {
            type: "button",
            role: "tab",
            class: `seg-btn${v === cur ? " on" : ""}`,
            "aria-selected": v === cur ? "true" : "false",
            text,
            onclick: () => { set(v); paint(); },
          })));
        host.append(h("div", { class: "hist-controls" },
          tabs(HISTORY_RANGES, range, (v) => { range = v; ctx.ui.historyRange = v; deviceSet("historyRange", v); }, "How far back"),
          tabs([["month", "Month"], ["year", "Year"]], by, (v) => { by = v; ctx.ui.historyBy = v; deviceSet("historyBy", v); }, "Group by"),
        ));
        const shown = historyView(series, { range, by, today });
        if (shown.length > 1) {
          host.append(
            h("div", { class: "hist-chart-wrap" }, historyChart(shown)),
            h("div", { class: "legend" },
              h("span", {}, h("i", { style: "background:var(--good)" }), "Income"),
              h("span", {}, h("i", { style: "background:var(--danger)" }), "Spent"),
              h("span", {}, h("i", { style: "background:var(--navy)" }), by === "year" ? "Truly Free (year end)" : "Truly Free"),
            ),
          );
        }
        for (const row of [...historyView(series, { range, by: "month", today })].reverse()) {
          const isToday = row.month === today;
          host.append(h("button", {
            class: "hist-card" + (isToday ? " today" : ""),
            type: "button",
            onclick: () => ctx.setMonth(row.month),
          },
            h("div", { class: "hist-card-h" },
              h("span", { text: monthLabel(row.month) + (isToday ? " (Today)" : "") }),
              h("span", { class: "hist-free", text: fmt(row.trulyFree) }),
            ),
            h("div", { class: "hist-card-meta" },
              h("span", { text: `Income: ${fmt(row.income)}` }),
              h("span", { text: `Budgeted: ${fmt(row.budgeted)}` }),
              h("span", { text: `Spent: ${fmt(row.spent)}` }),
            ),
          ));
        }
      };
      repaint = () => { if (host.isConnected) paint(); };
      paint();
    },
  });
}

void uid;

export function openInbox(ctx) {
  const notes = collectReminders(ctx.budget(), ctx.month);
  const sheet = openSheet({
    title: notes.length ? `${notes.length} notice${notes.length === 1 ? "" : "s"}` : "Notices",
    body: (host) => {
      if (!notes.length) host.append(h("p", { class: "empty", text: "Nothing needs you right now." }));
      for (const n of notes) {
        host.append(h("button", { class: "notice", type: "button", onclick: () => {
          sheet.close();
          if (n.kind === "overspend") {
            const mk = String(n.id || "").split(":")[1];
            if (mk) ctx.setMonth(mk);
            openCover(ctx, mk || ctx.month);
            return;
          }
          if (n.kind === "payment") {
            const id = String(n.id || "").slice("payment:".length);
            const tx = (ctx.budget().transactions || []).find((t) => t.id === id);
            if (tx) openMissingSide(ctx, tx);
            else toast("That payment is already matched");
            return;
          }
          if (n.kind === "reconcile") {
            const id = String(n.id || "").split(":")[1];
            ctx.ui.focusAccount = id;
            ctx.go("accounts");
            return;
          }
          if (n.kind === "cc" || n.kind === "goal" || n.kind === "bill" || n.kind === "rta") {
            ctx.go("budget");
            return;
          }
          const hash = String(n.url || "").replace(/^\.\//, "");
          if (hash) location.hash = hash.startsWith("#") ? hash : `#${hash}`;
        } }, h("strong", { text: n.title }), h("span", { text: n.body || "" })));
      }
    },
  });
}

function openLog(ctx) {
  const budget = ctx.budget();
  const month = ctx.month;
  const label = (type) => type === "cover" ? "Cover Overspending" : type === "cover-future" ? "Cover from Future Months" : type === "assign" ? "Budget Assignment" : "Move Money";
  const typeClass = (type) => (type === "cover" || type === "cover-future") ? "cover" : type === "assign" ? "assign" : "move";
  const when = (ts) => {
    const s = formatTime(ts, { year: undefined });
    return s ? `Moved on: ${s}` : "";
  };
  const log = [...(budget.moneyMoveLog || [])].filter((e) => e.month === month).reverse();
  const sheet = openSheet({
    title: `📋 Move History — ${monthLabel(month)}`,
    body: (host) => {
      if (!log.length) host.append(h("p", { class: "empty", text: `No moves recorded for ${monthLabel(month)}.` }));
      for (const entry of log) {
        const box = h("div", { class: "mlog-entry" },
          h("div", { class: "mlog-head" },
            h("span", { class: `mlog-type ${typeClass(entry.type)}`, text: label(entry.type) }),
            h("span", { class: "mlog-when", text: when(entry.ts) }),
          ),
        );
        for (const e of entry.entries || []) {
          box.append(h("div", { class: "mlog-row" },
            h("span", { text: catName(budget, e.from) }),
            h("span", { class: "mlog-arrow", text: "→" }),
            h("span", { text: catName(budget, e.to) }),
            h("span", { class: "mlog-amt", text: fmt(e.amount) }),
          ));
        }
        host.append(box);
      }
      host.append(btn("Close", { kind: "ghost", block: true, onClick: () => sheet.close() }));
    },
  });
}

function openGroup(ctx, group) {
  const budget = ctx.budget();
  let name = group.name;
  let nameError = "";
  let deleteConfirm = false;
  const locked = group.name === "Credit Card Payments";
  const isUncategorized = group.name === "Uncategorized";
  const catCount = (budget.categories || []).filter((c) => c.groupId === group.id).length;
  const sheet = openSheet({
    title: "Edit Group",
    closeLabel: "Discard",
    body: (host) => {
      const paint = () => {
        const input = textInput({ value: name });
        input.disabled = locked;
        input.addEventListener("input", () => { name = input.value; nameError = ""; });
        const kids = [field("Group Name", input), errLine(nameError)];
        kids.push(btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Save", disabled: locked || !name.trim(), onClick: () => {
            if (locked || !name.trim()) return;
            if ((ctx.budget().categoryGroups || []).some((g) => g.id !== group.id && g.name.toLowerCase() === name.trim().toLowerCase())) {
              nameError = `A group named "${name.trim()}" already exists. Choose a different name.`;
              paint();
              return;
            }
            ctx.updateBudget((b) => renameGroup(b, group.id, name));
            sheet.close();
          }},
        ));
        if (!isUncategorized && !locked) {
          const box = h("div", { class: "cat-foot" });
          if (deleteConfirm) {
            const extra = catCount > 0 ? ` Its ${catCount} categor${catCount !== 1 ? "ies" : "y"} will move to "Uncategorized".` : "";
            box.append(h("div", { class: "danger-note", text: `Delete "${group.name}"?${extra} This cannot be undone.` }));
            box.append(h("div", { class: "row gap" },
              btn("No, Cancel", { kind: "ghost", onClick: () => { deleteConfirm = false; paint(); } }),
              btn("Yes, Delete", { kind: "danger", onClick: () => { ctx.updateBudget((b) => deleteGroup(b, group.id)); sheet.close(); } }),
            ));
          } else {
            box.append(btn("Delete Group", { kind: "ghost danger", onClick: () => { deleteConfirm = true; paint(); } }));
          }
          kids.push(box);
        }
        host.replaceChildren(...kids.filter(Boolean));
        if (!locked) input.focus();
      };
      paint();
    },
  });
}


/** What each short goal still needs this month (same rule as the banner's total). */
function goalNeed(cat, snap, month) {
  const m = goalMetricsFor(cat, snap, month);
  if (!m) return 0;
  if (m.type === "monthly") return Math.max(0, m.needed);
  if (m.type === "date") return Math.max(0, m.monthlyNeeded - Number(snap.budgeted[cat.id] || 0));
  return 0;
}

/**
 * Fund goals: the goals short this month, and where the money comes from. Ready to Assign and any category with
 * money can be a source. Unlike Auto-Assign (Ready to Assign only, every goal), you pick both sides; the money moves
 * as one step (one undo, one History entry).
 */
export function openFundGoals(ctx) {
  const month = ctx.month;
  const budget = ctx.budget();
  const snap = budgetSnapshot(budget, month, monthKey());
  const short = underfundedGoalCats(budget, snap, month).map((c) => ({ id: c.id, name: c.name, need: round2(goalNeed(c, snap, month)) })).filter((t) => t.need > 0.005);
  if (!short.length) { toast("Every goal is funded this month"); return; }
  const shortIds = new Set(short.map((t) => t.id));
  const groupOrder = new Map((budget.categoryGroups || []).map((g, i) => [g.id, i]));
  const sources = [{ id: null, name: "Ready to Assign", amount: round2(Math.max(0, snap.free)) }]
    .concat((budget.categories || [])
      .filter((c) => !c.archived && !c.creditCardId && !shortIds.has(c.id) && Number(snap.available[c.id] || 0) > 0.005)
      .sort((a, b) => (groupOrder.get(a.groupId) ?? 0) - (groupOrder.get(b.groupId) ?? 0))
      .map((c) => ({ id: c.id, name: c.name, amount: round2(Number(snap.available[c.id] || 0)) })));
  const pickT = new Set(short.map((t) => t.id));
  const pickS = new Set(sources[0].amount > 0.005 ? [null] : []);
  const key = (id) => (id === null ? "__rta__" : id);

  const sheet = openSheet({
    title: `Fund goals · ${monthLabel(month)}`,
    body: (host) => {
      const paint = () => {
        const targets = short.filter((t) => pickT.has(t.id));
        const from = sources.filter((src) => pickS.has(src.id));
        const plan = planGoalFunding(targets, from);
        const gave = {};
        for (const m of plan.moves) gave[key(m.from)] = round2((gave[key(m.from)] || 0) + m.amount);
        const total = plan.moves.reduce((s2, m) => s2 + m.amount, 0);
        const need = targets.reduce((s2, t) => s2 + t.need, 0);
        const row = (on, toggle, name, right, sub, disabled) => {
          const box = h("input", { type: "checkbox", checked: on, disabled: !!disabled });
          box.addEventListener("change", () => { toggle(box.checked); paint(); });
          return h("label", { class: `fg-row${on ? " on" : ""}${disabled ? " off" : ""}` }, box,
            h("span", { class: "fg-name", text: name }),
            h("span", { class: "fg-amt" }, h("span", { text: right }), sub ? h("small", { text: sub }) : null));
        };
        const kids = [
          secHead("Short of goal", { info: "Tick the goals to fund. Each one gets what it still needs this month, as far as the money you pick below goes." }),
          h("div", { class: "fg-list" }, ...short.map((t) => row(pickT.has(t.id), (v) => (v ? pickT.add(t.id) : pickT.delete(t.id)), t.name,
            fmt(t.need), plan.funded[t.id] ? (plan.funded[t.id] + 0.005 >= t.need ? "funded" : `gets ${fmt(plan.funded[t.id])}`) : null))),
          secHead("Take money from", { info: "Ready to Assign and any category with money in it this month. Money is taken from the top of the list down." }),
          h("div", { class: "fg-list" }, ...sources.map((src) => row(pickS.has(src.id), (v) => (v ? pickS.add(src.id) : pickS.delete(src.id)), src.name,
            fmt(src.amount), gave[key(src.id)] ? `gives ${fmt(gave[key(src.id)])}` : null, src.amount < 0.005))),
          h("div", { class: "fg-sum" },
            h("span", { text: need < 0.005 ? "Pick a goal to fund" : plan.short > 0.005 ? `${fmt(plan.short)} still short` : "Covers every picked goal" }),
            h("strong", { text: fmt(total) })),
          btnRow({ label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
            { label: total > 0.005 ? `Move ${fmt(total)}` : "Move", kind: "primary", disabled: total < 0.005, onClick: () => {
              ctx.updateBudget((b) => fundGoals(b, month, plan.moves), { op: { action: "move", label: `Funded ${plan.moves.length === 1 ? "a goal" : "goals"} with ${fmt(total)}` } });
              sheet.close();
              toast(`Moved ${fmt(total)}`);
            } }),
        ];
        host.replaceChildren(...kids);
      };
      paint();
    },
  });
}
