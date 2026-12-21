// Budget screen: the category sheet, its note and Add Category.
import { withUndo } from "./move.js";
import { h, btn, openSheet, field, textInput, amountInput, btnRow } from "../../ui.js";
import { fmt, monthLabel, monthKey, toTitleCase } from "../../util.js";
import { setCategory, addCategory, archiveCategory, deleteCategory, setMonthNote } from "../../mutate.js";
import { opGoal } from "../../op.js";
import { GOAL_TYPES, ROLLOVER_OPTS, errLine, goalChangeLines, nextGoalChanges, noteOf, optCard, userNote } from "./shared.js";
import { describeGoal } from "../../goalnotes.js";
import { goalFor, goalChangeMonth, goalHistoryLines, withGoalFrom } from "../../goalhistory.js";

export function openCategory(ctx, cat) {
  const budget = ctx.budget();
  const month = ctx.month;
  const today = monthKey();
  const past = month < today;
  let tab = cat.creditCardId ? "note" : "goal";
  let name = cat.name;
  let nameError = "";
  let groupId = cat.groupId;
  let note = userNote(cat);
  const changes = cat.rolloverChanges || [];
  const applicable = changes.filter((c) => c.month <= month).sort((a, b) => b.month.localeCompare(a.month));
  let rollover = applicable[0]?.type || cat.rollover || "rollover";
  let rolloverMax = cat.rolloverMax || 0;
  // A target change counts from the month in view (this month when a past one is in view); earlier months keep theirs.
  const goalMonth = goalChangeMonth(month, today);
  const startGoal = cat.creditCardId ? cat.goal : goalFor(cat, goalMonth);
  let goalType = startGoal?.type || "";
  let goalTarget = startGoal?.target || 0;
  let goalDate = startGoal?.targetDate || "";
  let deleteConfirm = false;
  const used = (budget.transactions || []).some((t) => t.categoryId === cat.id || t.splits?.some((s) => s.categoryId === cat.id));
  const tabs = cat.creditCardId ? [["note", "📝 Note"]] : [["goal", "🎯 Goal"], ["rollover", "🔄 Rollover"], ["note", "📝 Note"]];
  const sheet = openSheet({
    title: cat.name,
    closeLabel: "Discard",
    body: (host) => {
      const paint = () => {
        const nm = textInput({ value: name });
        nm.addEventListener("input", () => { name = nm.value; nameError = ""; });
        const group = h("select", { class: "input", disabled: !!cat.creditCardId });
        for (const g of budget.categoryGroups || []) {
          if (!cat.creditCardId && g.name === "Credit Card Payments") continue;
          if (cat.creditCardId && g.name !== "Credit Card Payments" && g.id !== cat.groupId) continue;
          group.append(h("option", { value: g.id, plain: g.name }));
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
          field("Name", nm),
          errLine(nameError),
          field("Group", group),
        ];
        if (cat.creditCardId) kids.push(h("div", { class: "form-muted", text: "Credit card payment categories can't be moved." }));
        kids.push(tabBar);
        if (cat.creditCardId && tab !== "note") {
          kids.push(h("div", { class: "soft-box", text: "Credit card payment categories automatically roll over their full balance each month and don't support goals. The available amount is cash set aside to pay the card. It goes up when funded card spending is moved here, and down when you pay the card. It can differ from the card balance." }));
        }
        if (tab === "goal" && !cat.creditCardId) {
          if (past) kids.push(h("div", { class: "warn-box", text: `🔒 ${monthLabel(month)} keeps its target: ${describeGoal(goalFor(cat, month))}.` }));
          kids.push(h("div", { class: "form-muted", text: `Changes count from ${monthLabel(goalMonth)} on. Earlier months keep their target.` }));
          const list = h("div", { class: "opt-list" });
          for (const gt of GOAL_TYPES) {
            list.append(optCard({
              name: "goal-type", value: gt.value, checked: goalType === gt.value,
              title: gt.label, desc: gt.desc,
              onChange: (v) => { goalType = v; paint(); },
            }));
          }
          kids.push(field("Goal type", list));
          if (goalType === "savings") kids.push(field("Savings target", amountInput({ value: goalTarget, onCommit: (n) => { goalTarget = n; }, placeholder: "e.g., $1000.00" })));
          if (goalType === "monthly") kids.push(field("Amount each month", amountInput({ value: goalTarget, onCommit: (n) => { goalTarget = n; }, placeholder: "e.g., $500.00" })));
          if (goalType === "date") {
            kids.push(field("Total to save", amountInput({ value: goalTarget, onCommit: (n) => { goalTarget = n; }, placeholder: "e.g., $3000.00" })));
            kids.push(field("Target month", h("input", { class: "input", type: "month", value: goalDate, min: today, onchange: (e) => { goalDate = e.target.value; } })));
          }
        }
        if (tab === "rollover" && !cat.creditCardId) {
          if (goalType === "date") {
            kids.push(h("div", { class: "soft-box", text: "🏁 By-date goal categories automatically roll over up to your target amount each month, and return any excess to Ready to Assign. This can't be changed." }));
          } else {
            const filtered = goalType === "savings" ? ROLLOVER_OPTS.filter((o) => o.value !== "return") : ROLLOVER_OPTS;
            const effectiveMin = goalType === "savings" ? (goalTarget || 0) : 0;
            if (past) kids.push(h("div", { class: "warn-box", text: "🔒 Rollover changes apply from the current month forward. Viewing a past month — rollover shown is read-only." }));
            const label = `What happens to leftover money${(!past && month) ? ` (effective from ${monthLabel(month)})` : ""}`;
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
                "Most to keep" + (effectiveMin > 0 ? " — minimum " + fmt(effectiveMin) : ""),
                amountInput({
                  value: Math.max(rolloverMax, effectiveMin),
                  onCommit: (v) => { rolloverMax = Math.max(v, effectiveMin); },
                  placeholder: "e.g., $200.00",
                }),
              ));
              if (goalType === "savings" && rolloverMax < effectiveMin) {
                kids.push(h("div", { class: "gold-note", text: `Cap can't be less than your savings target (${fmt(effectiveMin)}). It will be set to ${fmt(effectiveMin)}.` }));
              }
            }
          }
        }
        if (tab === "goal" && goalHistoryLines(cat).length) {
          kids.push(h("div", { class: "goal-log" },
            h("div", { class: "goal-log-h", text: "Target history" }),
            h("div", { class: "goal-log-b", text: goalHistoryLines(cat).join("\n") }),
          ));
        }
        if (tab === "goal" && goalChangeLines(cat).length) {
          kids.push(h("div", { class: "goal-log" },
            h("div", { class: "goal-log-h", text: "Earlier changes" }),
            h("div", { class: "goal-log-b", text: goalChangeLines(cat).slice().reverse().join("\n") }),
          ));
        }
        if (tab === "note") {
          const ta = h("textarea", { class: "input note-area", rows: "6", placeholder: "Add a note about this category..." });
          ta.value = note;
          ta.addEventListener("input", () => { note = ta.value; });
          kids.push(field("Note", ta));
        }
        kids.push(btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Save", onClick: () => {
            const titled = toTitleCase(name.trim());
            if (!titled) { nameError = "Category name can't be empty."; paint(); return; }
            if (ctx.budget().categories.some((c) => c.id !== cat.id && c.name.toLowerCase() === titled.toLowerCase())) {
              nameError = `A category named "${name.trim()}" already exists.`;
              paint();
              return;
            }
            const goalObj = cat.creditCardId ? (cat.goal || null) : (goalType ? { type: goalType, target: goalTarget, ...(goalType === "date" ? { targetDate: goalDate } : {}) } : null);
            let rolloverChanges = [...(cat.rolloverChanges || [])];
            const effectiveMonth = past ? today : month;
            const cur = (cat.rolloverChanges || []).filter((c) => c.month <= effectiveMonth).sort((a, b) => b.month.localeCompare(a.month))[0]?.type || cat.rollover || "rollover";
            if (!past && rollover !== cur && goalType !== "date") {
              rolloverChanges = rolloverChanges.filter((c) => c.month !== effectiveMonth);
              rolloverChanges.push({ month: effectiveMonth, type: rollover });
            }
            const max = goalType === "savings" ? Math.max(rolloverMax, goalTarget || 0) : rolloverMax;
            const withGoal = cat.creditCardId ? cat : withGoalFrom(cat, goalMonth, goalObj);
            const goalChanged = withGoal !== cat;
            // The old written change list stays (shown as Earlier changes); new changes go to the month-by-month history.
            const goalChanges = cat.creditCardId ? cat.goalChanges : nextGoalChanges(cat, null, null);
            ctx.updateBudget((b) => setCategory(b, { ...withGoal, name: titled, groupId, note, goalChanges, rollover: cat.rollover || "rollover", rolloverChanges, rolloverMax: rollover === "max" ? max : 0 }), goalChanged ? { op: opGoal(ctx.budget(), cat) } : undefined);
            sheet.close();
          }},
        ));
        const foot = h("div", { class: "cat-foot" });
        foot.append(h("div", { class: "set-sec-h", text: "Remove or reset" }));
        foot.append(btn(cat.archived ? "↩ Restore category" : "🗂 Archive category", { kind: "ghost", block: true, onClick: () => { ctx.updateBudget((b) => archiveCategory(b, cat.id, month)); sheet.close(); } }));
        if (!cat.archived) foot.append(h("div", { class: "form-muted center", text: "Hides it from the budget. Its history stays, and you can restore it." }));
        if (deleteConfirm) {
          foot.append(h("div", { class: "danger-note", text: `Delete "${cat.name}"? You'll lose this category, its goal and its notes. Money assigned to it in any month goes back to Ready to Assign.` }));
          foot.append(h("div", { class: "row gap" },
            btn("Keep it", { kind: "ghost", onClick: () => { deleteConfirm = false; paint(); } }),
            btn("Delete", { kind: "danger", onClick: () => { withUndo(ctx, `Deleted ${cat.name}`, () => ctx.updateBudget((b) => deleteCategory(b, cat.id))); sheet.close(); } }),
          ));
        } else {
          foot.append(btn("🗑 Delete category", { kind: "ghost danger", block: true, disabled: used, onClick: () => { if (used) return; deleteConfirm = true; paint(); } }));
          if (used) foot.append(h("div", { class: "form-muted center", text: "It has transactions, so archive it instead, or move its transactions to another category first." }));
        }
        kids.push(foot);
        host.replaceChildren(...kids.filter(Boolean));
      };
      paint();
    },
  });
}

export function openNote(ctx, cat) {
  const month = ctx.month;
  const existing = noteOf(ctx.budget(), month, cat);
  const ta = h("textarea", { class: "input", rows: "4" });
  ta.value = existing;
  const sheet = openSheet({
    title: cat.name,
    body: (host) => {
      host.append(h("p", { class: "hint", text: `Note for ${monthLabel(month)}. Shown beside the category and on transactions in this month.` }));
      host.append(field("Month note", ta));
      if (userNote(cat)) host.append(h("p", { class: "hint", text: userNote(cat) }));
      host.append(btn("Save note", { block: true, onClick: () => { ctx.updateBudget((b) => setMonthNote(b, month, cat.id, ta.value)); sheet.close(); } }));
    },
  });
}

export function openAddCategory(ctx) {
  const budget = ctx.budget();
  let name = "";
  let nameError = "";
  let groupId = (budget.categoryGroups || []).find((g) => g.name !== "Credit Card Payments")?.id || budget.categoryGroups[0]?.id || "";
  let rollover = "rollover";
  let rolloverMax = 0;
  const sheet = openSheet({
    title: "New category",
    closeLabel: "Discard",
    body: (host) => {
      const paint = () => {
        const nm = textInput({ placeholder: "e.g. Coffee", value: name });
        // The Add button follows the name as it's typed (it used to wait for a repaint).
        let addBtn = null;
        const syncAdd = () => { if (addBtn) addBtn.disabled = !name.trim() || !groupId; };
        nm.addEventListener("input", () => { name = nm.value; nameError = ""; syncAdd(); });
        const group = h("select", { class: "input" });
        for (const g of budget.categoryGroups || []) if (g.name !== "Credit Card Payments") group.append(h("option", { value: g.id, plain: g.name }));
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
          field("Rollover behavior", picker),
        ];
        if (rollover === "max") {
          kids.push(field("Most to keep", amountInput({ value: rolloverMax, onCommit: (n) => { rolloverMax = n; }, placeholder: "e.g. 200" })));
        }
        kids.push(btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Add category", kind: "primary purple", disabled: !name.trim() || !groupId, onClick: () => {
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
