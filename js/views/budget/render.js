// Budget screen: the month grid, category rows and typing an assigned amount.
import { h, btn, openSheet, toast, isTouchUi, amountInput, bindContextMenu, btnRow, hoverUi, artLabel } from "../../ui.js";
import { deviceGet, deviceSet } from "../../store.js";
import { fmt, fmtSigned, monthLabel, monthKey, prevMonth, round2 } from "../../util.js";
import { budgetSnapshot, getGoalMetrics, catReturned, inflowsOf } from "../../calc.js";
import { setAssigned, planClawback, applyClawback, archiveCategory } from "../../mutate.js";
import { openTx } from "../transactions.js";
import { opAssign, opFreeUp } from "../../op.js";
import { goalBadgeInfo } from "../../goalbadge.js";
import { openFundGoal } from "./fundone.js";
import { askFund, isEmptyCat } from "./emptyrow.js";
import { trackHeight } from "../../app/layout.js";
import { activityClass, availableClass, actionSide, budgetGridClass, fmtActivity, goMonthActivity, noteOf, openAddGroup, openGoalCategories, openNotePeek, reorderHandle, userNote, showActivityCol, sortKey, totalGoalNeeded, underfundedGoalCats } from "./shared.js";
import { maybeOpenExpiredGoals, openCover, openMove } from "./move.js";
import { openAuto } from "./assign.js";
import { openAddCategory, openCategory, openNote } from "./category.js";
import { openFundGoals, openGroup, openLog } from "./sheets.js";
import { openCategorySheet } from "./catsheet.js";
import { openGroupHistory } from "./cathistory.js";
import { firstStepsCard } from "./firststeps.js";
import { monthCard } from "./monthcard.js";
import { actionFab } from "../../actionMenu.js";
import { openSearch } from "../../search/screen.js";
import { applyBudgetLookOnce, spendFill } from "../../budgetlook.js";

export function renderBudget(root, ctx) {
  const budget = ctx.budget();
  if (!budget) { root.append(h("p", { text: "No budget selected." })); return; }
  applyBudgetLookOnce();
  const month = ctx.month;
  const today = monthKey();
  const snap = budgetSnapshot(budget, month, today);
  const collapsed = ctx.ui.collapsed;
  if (ctx.ui.flashCatId) {
    const gid = (budget.categories || []).find((c) => c.id === ctx.ui.flashCatId)?.groupId;
    if (gid) collapsed[gid] = false;
  }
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

  // Touch: a + button (js/actionMenu.js). Mouse: a row of buttons under the header.
  const actions = [];
  if (!ro) {
    actions.push(
      { icon: "🗂️", label: "Group", run: () => openAddGroup(ctx) },
      { icon: "🏷️", label: "Category", run: () => openAddCategory(ctx) },
      { icon: "＋", label: "Transaction", run: () => openTx(ctx, null), tone: "accent" },
    );
    if (showAssign) actions.push({ icon: "✨", label: "Auto-Assign", run: () => openAuto(ctx), tone: "accent" });
  } else if (!ctx.txReadOnly(null)) {
    actions.push({ icon: "＋", label: "Transaction", run: () => openTx(ctx, null), tone: "accent" });
  }
  if (showHistory) actions.push({ icon: "📋", label: "History", run: () => openLog(ctx) });
  actions.push({ icon: "🔍", label: "Search", run: () => openSearch(ctx), sync: true });
  actions.sort((a, b) => BAR_ORDER.indexOf(a.label) - BAR_ORDER.indexOf(b.label));
  ctx.ui.budgetActions = actions;
  const actBar = hoverUi() && !reorder && actions.length ? budgetActionBar(actions) : null;
  const fab = !hoverUi() && !reorder && actions.length ? actionFab({ side: actionSide(ctx), getItems: () => (ctx.ui.budgetActions || []).map((x) => ({ ...x, label: BAR[x.label] || x.label })) }) : null;

  // Goals short this month: tap to fund them from Ready to Assign or other categories; × hides it for this month.
  if (!ctx.ui.goalBannerLoaded) {
    ctx.ui.goalBannerLoaded = true;
    ctx.ui.goalBannerHidden = {};
    deviceGet("goalBannerHidden").then((v) => { if (v && typeof v === "object" && Object.keys(v).length) { ctx.ui.goalBannerHidden = v; ctx.render(); } });
  }
  const bannerKey = `${budget.id}:${month}`;
  // With no money anywhere to fund from, the banner says what to do first instead of opening an empty sheet.
  const shortIds = new Set(underfunded.map((c) => c.id));
  const canFund = snap.free > 0.005 || (budget.categories || []).some((c) => !c.archived && !c.creditCardId && !shortIds.has(c.id) && (snap.available[c.id] || 0) > 0.005);
  const bannerText = `${underfunded.length} goal${underfunded.length !== 1 ? "s" : ""} need${underfunded.length === 1 ? "s" : ""} ${fmt(needed)}`;
  const banner = underfunded.length && !ctx.ui.goalBannerHidden?.[bannerKey]
    ? h("div", { class: "bud-underfund" },
      canFund
        ? h("button", { type: "button", class: "bud-underfund-main", disabled: ro, onclick: () => openFundGoals(ctx) },
          h("span", { class: "bud-underfund-t", text: bannerText }),
          ro ? null : h("span", { class: "bud-underfund-go", text: "Fund ›" }))
        : h("div", { class: "bud-underfund-main bud-underfund-none" },
          h("span", { class: "bud-underfund-t", text: `${bannerText}. Assign money first.` })),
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
    h("span", { text: "Assigned" }),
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
    // A positive group total can hide an overspent category inside it, so the row names how many.
    const overN = cats.filter((c) => Number(snap.available[c.id] || 0) < -0.005).length;
    const sec = h("section", { class: "bud-group", "data-group-id": g.id });
    const gHead = h("div", {
      class: "bud-group-h " + budgetGridClass() + (reorder ? " reorder" : ""),
      "data-dnd-grouphdr": g.id,
    });
    const nameBtn = h("button", {
      class: "bud-group-name",
      type: "button",
      onclick: () => { if (reorder) return; collapsed[g.id] = !collapsed[g.id]; ctx.render(); },
    }, h("span", { class: "bud-chev", text: open ? "▼" : "▶" }), g.name,
    overN ? h("span", { class: "bud-over-dot", text: `${overN} overspent` }) : null);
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
      { label: "📈 Group history", onClick: () => openGroupHistory(ctx, g) },
      { label: "✏️ Edit group", edit: true, onClick: () => openGroup(ctx, g) },
      { label: "↕ Reorder", edit: true, onClick: () => setReorder(true) },
    ], { readOnly: ro, moreIn: nameBtn });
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

  const actNet = round2(-totalActivity);
  // The + button rides on the totals bar, so it always sits just above it and never covers it.
  const totals = h("div", { class: "bud-totals" }, fab,
    h("div", { class: "bud-totals-row" },
      h("div", { class: "bud-tot" },
        h("span", { class: "bud-tot-k", text: "Assigned " }),
        h("span", { class: "bud-tot-n", text: fmt(totalBudgeted) }),
      ),
      showAct ? h("div", { class: "bud-tot mid" },
        h("span", { class: "bud-tot-k", text: "Activity " }),
        h("span", { class: `bud-tot-n ${actNet > 0 ? "in" : actNet < 0 ? "out" : "zero"}`, text: fmtSigned(actNet) }),
      ) : null,
      h("div", { class: "bud-tot end" },
        h("span", { class: "bud-tot-k", text: "Available " }),
        h("span", { class: "bud-tot-n", text: fmt(totalAvailable) }),
      ),
    ),
  );

  root.append(h("div", { class: `bud-view${reorder ? " reordering" : ""}` }, actBar, banner, firstStepsCard(ctx), monthCard(ctx), cols, groups, archivedBox, fab ? h("div", { class: "am-fab-room" }) : null, totals, reorderDone));
  if (ctx.ui.focusCat) {
    const id = ctx.ui.focusCat;
    ctx.ui.focusCat = null;
    const cat = (budget.categories || []).find((c) => c.id === id);
    if (cat) openCategory(ctx, cat);
  }
  maybeOpenExpiredGoals(ctx, ro);
}

const BAR = { Transaction: "Add transaction", "Auto-Assign": "Auto-Assign", Category: "Add category", Group: "Add group", History: "History", Search: "Search" };
const BAR_ORDER = Object.keys(BAR);

/** With a mouse, the swipe menu's actions sit in one row of buttons pinned under the header. */
function budgetActionBar(actions) {
  const bar = h("div", { class: "bud-actbar", role: "toolbar", "aria-label": "Budget actions" }, ...actions.map((a) => h("button", {
    type: "button",
    class: `bud-abtn${a.label === "Transaction" ? " primary" : ""}`,
    onclick: () => a.run(),
  }, h("span", { class: "bud-abtn-ico", "aria-hidden": "true" }, ...artLabel(a.icon || "").filter((x) => x !== "")), h("span", { text: BAR[a.label] || a.label }))));
  trackHeight(bar, "--act-h"); // the sticky column and group headers sit below this bar
  return bar;
}

function commitAssigned(ctx, cat, month, val, inp) {
  if (!Number.isFinite(val)) return;
  const old = Number((ctx.budget().monthlyBudgets?.[month] || {})[cat.id] || 0);
  const plan = planClawback(ctx.budget(), month, cat.id, val);
  if (plan.direct) {
    ctx.updateBudget((b) => setAssigned(b, month, cat.id, val), { op: opAssign(ctx.budget(), cat.id, val) });
    return;
  }
  if (plan.insufficient) {
    // Nothing changed, so the box goes back to the old amount and one message says what is possible.
    inp?.setAmount?.(old);
    const steps = plan.plan || [];
    const most = round2(old + Math.max(0, plan.free) + Math.max(0, plan.available || 0));
    const more = round2(most - old);
    const rowEl = inp?.closest?.(".bud-cat");
    if (!rowEl) { toast(`You have ${fmt(Math.max(0, more))} to assign.`); return; }
    rowEl.parentElement.querySelector(".bud-short-msg")?.remove();
    const recap = steps.length ? h("div", { class: "bud-short-recap" },
      plan.free > 0.005 ? h("div", { class: "line" }, h("span", { text: "Ready to Assign" }), h("span", { class: "money", text: fmt(plan.free) })) : null,
      ...steps.map((st) => h("div", { class: "line" }, h("span", { text: `${st.categoryName} · ${monthLabel(st.month)}` }), h("span", { class: "money", text: fmt(st.amount) })))) : null;
    const msg = h("div", { class: "bud-short-msg", role: "alert" },
      h("span", { text: more > 0.005
        ? `${cat.name} can get ${fmt(more)} more${steps.length ? ", using money freed from future months:" : ". That's all Ready to Assign has."}`
        : "There's no money left to assign, here or in future months." }),
      recap,
      more > 0.005 ? btn(`Assign the ${fmt(more)} you can`, { kind: "primary", onClick: () => {
        msg.remove();
        if (steps.length) ctx.updateBudget((b) => applyClawback(b, month, steps, cat.id, most), { op: opFreeUp(ctx.budget(), cat.id, more) });
        else ctx.updateBudget((b) => setAssigned(b, month, cat.id, most), { op: opAssign(ctx.budget(), cat.id, most) });
        if (round2(val - most) > 0.005) toast(`${cat.name} is still ${fmt(val - most)} short. Move Money can bring it from another category.`);
      } }) : null,
      h("button", { type: "button", class: "link-btn", text: "Close", onclick: () => msg.remove() }));
    rowEl.after(msg);
    return;
  }
  if (plan.ok && plan.plan) {
    let freed = false;
    const sheet = openSheet({
      title: "💎 Free up money from future months?",
      onClose: () => { if (!freed) inp?.setAmount?.(old); },
      body: (host) => {
        host.append(h("p", { class: "lede" }, "This change to ", h("strong", { text: cat.name }), " needs ", h("strong", { class: "neg", text: fmt(plan.shortfall) }), " more than Ready to Assign has right now. That much is already assigned in future months."));
        host.append(h("p", { class: "kicker", text: "Unassign to cover it:" }));
        for (const step of plan.plan) {
          host.append(h("div", { class: "line" },
            h("span", { text: `${step.categoryName} · ${monthLabel(step.month)}` }),
            h("span", { class: "money neg", text: `−${fmt(step.amount)}` }),
          ));
        }
        host.append(h("div", { class: "line" }, h("strong", { text: "Total unassigned" }), h("strong", { text: fmt(plan.shortfall) })));
        host.append(btnRow(
          { label: "No, cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Yes, free it up", kind: "primary purple", onClick: () => {
            freed = true;
            ctx.updateBudget((b) => applyClawback(b, month, plan.plan, cat.id, val), { op: opFreeUp(ctx.budget(), cat.id, round2(val - old)) });
            sheet.close();

          }},
        ));
      },
    });
    return;
  }
  ctx.updateBudget((b) => setAssigned(b, month, cat.id, val), { op: opAssign(ctx.budget(), cat.id, val) });
}

/** One style for every goal: a thin progress ring, plus the amount still needed this month (savings goals: ring only). */
function goalBadgeEl(b, onTap) {
  const r = 6, c = 2 * Math.PI * r;
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("class", "goal-ring");
  svg.setAttribute("aria-hidden", "true");
  const track = document.createElementNS(ns, "circle");
  const arc = document.createElementNS(ns, "circle");
  for (const el of [track, arc]) { el.setAttribute("cx", "8"); el.setAttribute("cy", "8"); el.setAttribute("r", String(r)); }
  track.setAttribute("class", "goal-ring-track");
  arc.setAttribute("class", "goal-ring-arc");
  arc.setAttribute("stroke-dasharray", `${(b.progress * c).toFixed(2)} ${c.toFixed(2)}`);
  svg.append(track, arc);
  const label = b.complete ? "Goal met" : b.need > 0.005 ? `Goal needs ${fmt(b.need)} this month` : `Goal ${Math.round(b.progress * 100)}% there`;
  const tap = onTap && b.need > 0.005;
  return h(tap ? "button" : "span", { class: `bud-goal ${b.complete ? "ok" : b.need > 0.005 ? "need" : "prog"}`, "aria-label": tap ? `${label}. Tap to fund it` : label, title: label,
    type: tap ? "button" : undefined, onclick: tap ? (e) => { e.stopPropagation(); onTap(); } : undefined },
    svg, b.need > 0.005 ? h("span", { class: "bud-goal-n", text: fmt(b.need) }) : null);
}

function categoryRow(ctx, cat, snap, month, today) {
  const budget = ctx.budget();
  const budgeted = Number(snap.budgeted[cat.id] || 0);
  const activity = Number(snap.activity[cat.id] || 0);
  const avail = Number(snap.available[cat.id] || 0);
  const metrics = getGoalMetrics(cat, avail, budgeted, month);
  const monthNote = noteOf(budget, month, cat);
  const persistentNote = userNote(cat);
  const hasNote = !!(monthNote || persistentNote);
  const returned = catReturned(budget, cat, month, budget.monthlyBudgets || {}, inflowsOf(budget));
  const ro = ctx.readOnly();
  const showAct = showActivityCol();
  const reorder = !!ctx.ui.reorderMode;

  const wrap = h("div", {
    class: "bud-cat" + (reorder ? " reorder" : "") + (isEmptyCat(budgeted, avail, activity) ? " no-money" : "") + (ctx.ui.flashCatId === cat.id ? " flash" : ""),
    "data-dnd-cat": cat.id,
    "data-dnd-group": cat.groupId,
  });
  if (ctx.ui.flashCatId === cat.id) {
    ctx.ui.flashCatId = null;
    requestAnimationFrame(() => wrap.scrollIntoView?.({ block: "center", behavior: "smooth" }));
  }
  const row = h("div", { class: "bud-cat-row " + budgetGridClass() });

  const nameCell = h("div", { class: "bud-cat-name" });
  const nameBtn = h("button", {
    class: "bud-cat-label",
    type: "button",
    text: cat.name,
    onclick: () => {
      if (reorder) return;
      const open = () => openCategorySheet(ctx, cat, { openCategory, openNote });
      if (!ro && isEmptyCat(budgeted, avail, activity)) askFund(ctx, cat, open); else open();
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
  const badge = goalBadgeInfo(metrics, budgeted);
  if (badge) nameCell.append(goalBadgeEl(badge, ro || reorder ? null : () => openFundGoal(ctx, cat)));
  if (returned > 0.005) nameCell.append(h("span", { class: "bud-returned", text: `↩ ${fmt(returned)}` }));
  // Phone has no Activity column, so show money spent under the name (activity > 0 is outflow).
  if (!showAct && activity > 0.005) nameCell.append(h("div", { class: "bud-spent", text: `${fmt(activity)} spent` }));
  row.append(nameCell);

  const amtCell = h("div", { class: "bud-cell right", onclick: (e) => e.stopPropagation() });
  const built = amountInput({
    value: budgeted,
    allowNegative: true,
    disabled: ro || reorder,
    label: cat.name,
    onCommit: (val) => commitAssigned(ctx, cat, month, val, inp),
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
  const short = !isNeg && badge && badge.need > 0.005;
  const av = h((isPos || isNeg) && !ro ? "button" : "div", {
    class: `bud-cell right bud-avail ${availableClass(avail)}${short ? " short" : ""}`,
    type: (isPos || isNeg) && !ro ? "button" : undefined,
    text: fmt(avail),
    onclick: (isPos || isNeg) && !ro ? (e) => {
      e.stopPropagation();
      if (isPos) openMove(ctx, cat.id, null);
      else if (cat.creditCardId) openMove(ctx, null, cat.id);
      else openCover(ctx, month, null, cat.id);
    } : undefined,
  });
  row.append(av);
  wrap.append(row);
  // Spending bar (Settings › Appearance); always built, shown only while that setting is on.
  const fill = spendFill(activity, avail);
  if (fill != null) wrap.append(h("div", { class: `bud-bar${isNeg ? " neg" : short ? " short" : ""}`, "aria-hidden": "true" }, h("i", { style: `width:${Math.round(fill * 100)}%` })));

  if (reorder) wrap.append(reorderHandle(ctx, "category", cat.id, cat.name));
  else bindContextMenu(wrap, () => [
    { label: "↕ Reorder", edit: true, onClick: () => { ctx.ui.reorderMode = true; ctx.render(); } },
    { label: "⚙️ Category settings", edit: true, onClick: () => openCategory(ctx, cat) },
    { label: cat.archived ? "↩ Restore Category" : "🗂 Archive Category", edit: true, onClick: () => ctx.updateBudget((b) => archiveCategory(b, cat.id, month)) },
    { label: "📝 Add note for this month", edit: true, onClick: () => openNote(ctx, cat) },
    { label: "📊 View activity", onClick: () => goMonthActivity(ctx, { categoryId: cat.id }) },
  ], { readOnly: ro, title: cat.name, moreIn: nameCell });
  return wrap;
}
