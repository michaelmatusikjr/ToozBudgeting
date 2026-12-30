// Budget: inbox, change log, group sheet.
import { h, btn, openSheet, field, textInput, toast, btnRow } from "../../ui.js";
import { formatTime } from "../../time.js";
import { fmt, monthLabel, monthKey, round2 } from "../../util.js";
import { budgetSnapshot } from "../../calc.js";
import { renameGroup, deleteGroup, canUndoMove, undoMove, undoOverspends } from "../../mutate.js";
import { moveLabel, moveRows } from "../../movelog.js";
import { collectReminders } from "../../notify.js";
import { openMissingSide } from "../transactions.js";
import { errLine } from "./shared.js";
import { catName, openCover, undoToast, withUndo } from "./move.js";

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
          const undoBtn = !ro && canUndoMove(budget, entry) ? btn("Undo", { kind: "ghost", onClick: () => {
            const short = undoOverspends(ctx.budget(), entry.id || entry.ts);
            if (short) { toast(`Can't undo: ${catName(ctx.budget(), short.id)} has already used that money in ${monthLabel(short.month)}.`); return; }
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
            box.append(h("div", { class: "danger-note", text: `Delete "${group.name}"?${extra}` }));
            box.append(h("div", { class: "row gap" },
              btn("No, cancel", { kind: "ghost", onClick: () => { deleteConfirm = false; paint(); } }),
              btn("Yes, delete", { kind: "danger", onClick: () => { withUndo(ctx, `Deleted ${group.name}`, () => ctx.updateBudget((b) => deleteGroup(b, group.id))); sheet.close(); } }),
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
