// Budget screen: inbox, change log, group sheet and Fund goals.
import { h, btn, openSheet, field, textInput, toast, btnRow } from "../../ui.js";
import { formatTime } from "../../time.js";
import { fmt, monthLabel, monthKey, round2 } from "../../util.js";
import { budgetSnapshot } from "../../calc.js";
import { renameGroup, deleteGroup, fundGoals, canUndoMove, undoMove } from "../../mutate.js";
import { moveLabel, moveRows } from "../../movelog.js";
import { collectReminders } from "../../notify.js";
import { openMissingSide } from "../transactions.js";
import { errLine, goalMetricsFor, underfundedGoalCats } from "./shared.js";
import { catName, openCover, undoToast } from "./move.js";
import { openAllocate } from "./allocate.js";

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

export function openLog(ctx) {
  const month = ctx.month;
  const typeClass = (type) => (type === "cover" || type === "cover-future") ? "cover" : type === "assign" ? "assign" : "move";
  const sheet = openSheet({
    title: `Money moves · ${monthLabel(month)}`,
    body: (host) => {
      const paint = () => {
        const budget = ctx.budget();
        const log = [...(budget.moneyMoveLog || [])].filter((e) => e.month === month).reverse();
        host.replaceChildren();
        if (!log.length) host.append(h("p", { class: "empty", text: `No money moves in ${monthLabel(month)}.` }));
        const ro = ctx.readOnly();
        for (const entry of log) {
          const at = formatTime(entry.ts, { year: undefined });
          const undoBtn = !ro && canUndoMove(entry) ? btn("Undo", { kind: "ghost", onClick: () => {
            ctx.updateBudget((b) => undoMove(b, entry.id || entry.ts), { op: { action: "move", label: `Undid: ${moveLabel(entry.type)}` } });
            toast("Move undone.");
            paint();
          } }) : null;
          const box = h("div", { class: "mlog-entry" },
            h("div", { class: "mlog-head" },
              h("span", { class: `mlog-type ${typeClass(entry.type)}`, text: moveLabel(entry.type) }),
              h("span", { class: "mlog-when", text: entry.undone ? `${at} · undone` : at }),
              undoBtn,
            ),
          );
          for (const r of moveRows(budget, entry)) {
            box.append(h("div", { class: "mlog-row" + (entry.undone ? " undone" : "") },
              h("span", { text: r.from }),
              h("span", { class: "mlog-arrow", text: "→" }),
              h("span", { text: r.to }),
              h("span", { class: "mlog-amt", text: fmt(r.amount) }),
            ));
          }
          host.append(box);
        }
        host.append(btn("Close", { kind: "ghost", block: true, onClick: () => sheet.close() }));
      };
      paint();
    },
  });
}

export function openGroup(ctx, group) {
  const budget = ctx.budget();
  let name = group.name;
  let nameError = "";
  let deleteConfirm = false;
  const locked = group.name === "Credit Card Payments";
  const isUncategorized = group.name === "Uncategorized";
  const catCount = (budget.categories || []).filter((c) => c.groupId === group.id).length;
  const sheet = openSheet({
    title: "Edit group",
    closeLabel: "Discard",
    body: (host) => {
      const paint = () => {
        const input = textInput({ value: name });
        input.disabled = locked;
        input.addEventListener("input", () => { name = input.value; nameError = ""; });
        const kids = [field("Group name", input), errLine(nameError)];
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
              btn("No, cancel", { kind: "ghost", onClick: () => { deleteConfirm = false; paint(); } }),
              btn("Yes, delete", { kind: "danger", onClick: () => { ctx.updateBudget((b) => deleteGroup(b, group.id)); sheet.close(); } }),
            ));
          } else {
            box.append(btn("Delete group", { kind: "ghost danger", onClick: () => { deleteConfirm = true; paint(); } }));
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
  let short = underfundedGoalCats(budget, snap, month).map((c) => ({ id: c.id, name: c.name, need: round2(goalNeed(c, snap, month)) })).filter((t) => t.need > 0.005);
  if (!short.length) { toast("Every goal is funded this month"); return; }
  // The order you dragged the goals into last time (this device) comes first.
  const saved = ctx.ui.goalFundOrder || [];
  short = [...short].sort((a, b) => ((saved.indexOf(a.id) + 1 || 1e6) - (saved.indexOf(b.id) + 1 || 1e6)));
  const shortIds = new Set(short.map((t) => t.id));
  const groupOrder = new Map((budget.categoryGroups || []).map((g, i) => [g.id, i]));
  const sources = [{ id: null, name: "Ready to Assign", amount: round2(Math.max(0, snap.free)) }]
    .concat((budget.categories || [])
      .filter((c) => !c.archived && !c.creditCardId && !shortIds.has(c.id) && Number(snap.available[c.id] || 0) > 0.005)
      .sort((a, b) => (groupOrder.get(a.groupId) ?? 0) - (groupOrder.get(b.groupId) ?? 0))
      .map((c) => ({ id: c.id, name: c.name, amount: round2(Number(snap.available[c.id] || 0)) })));
  openAllocate({
    title: `Fund goals · ${monthLabel(month)}`,
    targets: short,
    sources,
    reorder: true,
    onReorder: (ids) => { ctx.ui.goalFundOrder = ids; },
    targetHead: "Short of goal",
    targetInfo: "Tick the goals to fund. Each gets what it still needs this month, filling from the top, as far as the money you pick goes. Slide a goal down to give it less; the rest goes to the next goal.",
    sourceInfo: "Ready to Assign and any category with money in it this month. Money is taken from the top of the list down. Slide to choose how much stays in a category.",
    empty: "Nothing has money to give right now. Assign money first.",
    applyLabel: "Move",
    onApply: (moves, total) => {
      ctx.updateBudget((b) => fundGoals(b, month, moves), { op: { action: "move", label: `Funded ${moves.length === 1 ? "a goal" : "goals"} with ${fmt(total)}` } });
      undoToast(ctx, `Moved ${fmt(total)} to your goals`);
    },
  });
}
