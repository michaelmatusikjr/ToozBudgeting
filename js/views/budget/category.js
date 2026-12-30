// Budget: category sheet, note, Add Category.
import { toggleArchive, withUndo } from "./move.js";
import { h, btn, openSheet, field, textInput, amountInput, btnRow } from "../../ui.js";
import { iconField } from "../../ui/iconfield.js";
import { fmt, monthLabel, monthKey, toTitleCase } from "../../util.js";
import { addCategory, cardKeeps, deleteCategory, setMonthNote } from "../../mutate.js";
import { categorySettings, saveCategory } from "./catsave.js";
import { CARD_KEEPS, GOAL_TYPES, ROLLOVER_OPTS, errLine, goalChangeLines, noteOf, optCard, userNote } from "./shared.js";
import { describeGoal } from "../../goalnotes.js";
import { goalFor, goalChangeMonth, goalHistoryLines } from "../../goalhistory.js";

export function openCategory(ctx, cat) {
  const sheet = openSheet({ title: cat.name, closeLabel: "Discard", noKeyboard: true, body: (host) => categoryForm(ctx, cat, host, () => sheet.close()) });
}

/** The category's settings, drawn into `host`; `close` closes the sheet that holds it. */
export function categoryForm(ctx, cat, host, close) {
  const budget = ctx.budget();
  const month = ctx.month;
  const today = monthKey();
  const past = month < today;
  let tab = cat.creditCardId ? "note" : "goal";
  let { name, groupId, icon, note, rollover, rolloverMax, bufferAlways, goal: startGoal } = categorySettings(cat, month, today);
  let nameError = "";
  // A target change counts from the month in view (this month when a past one is in view); earlier months keep theirs.
  const goalMonth = goalChangeMonth(month, today);
  let goalType = startGoal?.type || "";
  let goalTarget = startGoal?.target || 0;
  let goalDate = startGoal?.targetDate || "";
  let deleteConfirm = false;
  let checkGoal = () => {};
  const target = (n) => { goalTarget = Math.abs(n); checkGoal(); };
  const used = (budget.transactions || []).some((t) => t.categoryId === cat.id || t.splits?.some((s) => s.categoryId === cat.id));
  const tabs = cat.creditCardId ? [["note", "📝 Note"]] : [["goal", "🎯 Goal"], ["rollover", "🔄 Rollover"], ["note", "📝 Note"]];
  // What a goal still needs before it can be saved; one saved that way before doesn't hold up other changes.
  const was = { rollover, rolloverMax };
  const missing = () => {
    if (!past && rollover === "max" && !(rolloverMax > 0) && !["date", "savings"].includes(goalType) && (was.rollover !== "max" || was.rolloverMax > 0)) return "Enter the most to keep.";
    if (!goalType || (goalType === startGoal?.type && goalTarget === (startGoal.target || 0) && goalDate === (startGoal.targetDate || ""))) return "";
    if (goalType === "date") return goalTarget && goalDate ? "" : `${goalTarget ? "Pick a month" : goalDate ? "Enter a total" : "Enter a total and a month"} to save this goal.`;
    return goalTarget ? "" : "Enter an amount to save this goal.";
  };
  const paint = () => {
    const goalLine = h("div", { class: "form-error" });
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
      iconField(icon, (v) => { icon = v; }),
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
      if (goalType === "savings") kids.push(field("Savings target", amountInput({ value: goalTarget, onChange: target, onCommit: target, placeholder: "e.g., $1000.00" })));
      if (goalType === "monthly") kids.push(field("Amount each month", amountInput({ value: goalTarget, onChange: target, onCommit: target, placeholder: "e.g., $500.00" })));
      if (goalType === "date") {
        kids.push(field("Total to save", amountInput({ value: goalTarget, onChange: target, onCommit: target, placeholder: "e.g., $3000.00" })));
        kids.push(field("Target month", h("input", { class: "input", type: "month", value: goalDate, min: today, onchange: (e) => { goalDate = e.target.value; checkGoal(); } })));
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
              onCommit: (v) => { rolloverMax = Math.max(v, effectiveMin); checkGoal(); },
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
    if (!cat.creditCardId) {
      const box = h("input", { type: "checkbox", checked: bufferAlways });
      box.addEventListener("change", () => { bufferAlways = box.checked; });
      kids.push(h("label", { class: "ins-check" }, h("span", { text: "Always count in days of buffer" }), box));
    }
    kids.push(goalLine);
    const actions = btnRow(
      { label: "Cancel", kind: "ghost", onClick: () => close() },
      { label: "Save", onClick: () => {
        const goal = cat.creditCardId ? (cat.goal || null) : (goalType ? { type: goalType, target: goalTarget, ...(goalType === "date" ? { targetDate: goalDate } : {}) } : null);
        const error = saveCategory(ctx, cat, { name, groupId, icon, note, rollover, rolloverMax, bufferAlways, goal });
        if (error) { nameError = error; paint(); return; }
        close();
      }},
    );
    // Pinned while the sheet scrolls, although "Remove or reset" follows it.
    actions.classList.add("pin-actions");
    checkGoal = () => { goalLine.textContent = missing(); goalLine.hidden = !goalLine.textContent; actions.lastElementChild.disabled = !!goalLine.textContent; };
    checkGoal();
    kids.push(actions);
    const foot = h("div", { class: "cat-foot" });
    const keeps = cardKeeps(ctx.budget(), cat);
    if (!keeps.archive || cat.archived) foot.append(h("div", { class: "set-sec-h", text: "Remove or reset" }), btn(cat.archived ? "↩ Restore category" : "🗂 Archive category", { kind: "ghost", block: true, onClick: () => { close(); toggleArchive(ctx, cat); } }));
    else foot.append(h("div", { class: "form-muted center", text: CARD_KEEPS }));
    if (!cat.archived && !keeps.archive) foot.append(h("div", { class: "form-muted center", text: "Hides it from the budget. Its history stays, and you can restore it." }));
    if (keeps.delete) { /* goes with its card */ } else if (deleteConfirm) {
      foot.append(h("div", { class: "danger-note", text: `Delete "${cat.name}"? You'll lose this category, its goal and its notes. Money assigned to it in any month goes back to Ready to Assign.` }));
      foot.append(h("div", { class: "row gap" },
        btn("Keep it", { kind: "ghost", onClick: () => { deleteConfirm = false; paint(); } }),
        btn("Delete", { kind: "danger", onClick: () => { withUndo(ctx, `Deleted ${cat.name}`, () => ctx.updateBudget((b) => deleteCategory(b, cat.id))); close(); } }),
      ));
    } else {
      foot.append(btn("🗑 Delete category", { kind: "ghost danger", block: true, disabled: used, onClick: () => { if (used) return; deleteConfirm = true; paint(); } }));
      if (used) foot.append(h("div", { class: "form-muted center", text: "It has transactions, so archive it instead, or move its transactions to another category first." }));
    }
    kids.push(foot);
    host.replaceChildren(...kids.filter(Boolean));
  };
  paint();
}

export function openNote(ctx, cat) {
  const month = ctx.month;
  const existing = noteOf(ctx.budget(), month, cat);
  const ta = h("textarea", { class: "input", rows: "4" });
  ta.value = existing;
  const sheet = openSheet({
    title: cat.name,
    closeLabel: "Discard",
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
  let icon = "";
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
          iconField(icon, (v) => { icon = v; }),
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
            const res = addCategory(ctx.budget(), { name, groupId, icon, rollover, rolloverMax: rollover === "max" ? rolloverMax : 0 });
            if (res.error) { nameError = res.error; paint(); return; }
            ctx.updateBudget(() => res.budget);
            sheet.close();
          }},
        ));
        host.replaceChildren(...kids.filter(Boolean));
        addBtn = [...host.querySelectorAll("button")].find((b) => b.textContent.trim() === "Add category") || null;
        syncAdd();
        nm.focus();
      };
      paint();
    },
  });
}
