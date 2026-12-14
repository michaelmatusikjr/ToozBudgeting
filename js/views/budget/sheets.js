// Budget screen: inbox, change log, group sheet and Fund goals.
import { h, btn, openSheet, field, textInput, toast, btnRow, secHead } from "../../ui.js";
import { formatTime } from "../../time.js";
import { fmt, monthLabel, monthKey, round2 } from "../../util.js";
import { budgetSnapshot } from "../../calc.js";
import { renameGroup, deleteGroup, planGoalFunding, fundGoals } from "../../mutate.js";
import { collectReminders } from "../../notify.js";
import { openMissingSide } from "../transactions.js";
import { errLine, goalMetricsFor, underfundedGoalCats } from "./shared.js";
import { catName, openCover } from "./move.js";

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
    title: `📋 Move history — ${monthLabel(month)}`,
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
  const keep = new Map(); // source key -> what stays in it (its slider)

  const sheet = openSheet({
    title: `Fund goals · ${monthLabel(month)}`,
    body: (host) => {
      const subs = new Map(); // row key -> its small "gets / gives" line, updated while a slider moves
      const foot = h("div");
      const plan = () => planGoalFunding(short.filter((t) => pickT.has(t.id)),
        sources.filter((src) => pickS.has(src.id)).map((src) => ({ ...src, keep: keep.get(key(src.id)) || 0 })));
      // Updates the numbers in place: rebuilding the rows mid-drag would drop the slider out from under the finger.
      const refresh = () => {
        const p = plan();
        const gave = {};
        for (const m of p.moves) gave[key(m.from)] = round2((gave[key(m.from)] || 0) + m.amount);
        for (const t of short) subs.get(`t:${t.id}`).textContent = p.funded[t.id] ? (p.funded[t.id] + 0.005 >= t.need ? "funded" : `gets ${fmt(p.funded[t.id])}`) : "";
        for (const src of sources) subs.get(`s:${key(src.id)}`).textContent = gave[key(src.id)] ? `gives ${fmt(gave[key(src.id)])}` : "";
        const total = p.moves.reduce((s2, m) => s2 + m.amount, 0);
        const need = short.filter((t) => pickT.has(t.id)).reduce((s2, t) => s2 + t.need, 0);
        foot.replaceChildren(
          h("div", { class: "fg-sum" },
            h("span", { text: need < 0.005 ? "Pick a goal to fund" : p.short > 0.005 ? `${fmt(p.short)} still short` : "Covers every picked goal" }),
            h("strong", { text: fmt(total) })),
          btnRow({ label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
            { label: total > 0.005 ? `Move ${fmt(total)}` : "Move", kind: "primary", disabled: total < 0.005, onClick: () => {
              const moves = plan().moves;
              ctx.updateBudget((b) => fundGoals(b, month, moves), { op: { action: "move", label: `Funded ${moves.length === 1 ? "a goal" : "goals"} with ${fmt(total)}` } });
              sheet.close();
              toast(`Moved ${fmt(total)}`);
            } }),
        );
      };
      const row = (subKey, on, toggle, name, right, disabled) => {
        const box = h("input", { type: "checkbox", checked: on, disabled: !!disabled });
        box.addEventListener("change", () => { toggle(box.checked); paint(); });
        const sub = h("small");
        subs.set(subKey, sub);
        return h("label", { class: `fg-row${on ? " on" : ""}${disabled ? " off" : ""}` }, box,
          h("span", { class: "fg-name", text: name }),
          h("span", { class: "fg-amt" }, h("span", { text: right }), sub));
      };
      // Keep-at-least slider: whole dollars, except the far right end keeps exactly everything.
      const keepSlider = (src) => {
        const k = key(src.id);
        const val = h("strong", { text: fmt(keep.get(k) || 0) });
        const slider = h("input", { type: "range", class: "fg-slider", min: "0", max: String(src.amount), step: "any", value: String(keep.get(k) || 0), "aria-label": `Keep in ${src.name}` });
        const speak = (kept) => slider.setAttribute("aria-valuetext", `${fmt(kept)} of ${fmt(src.amount)}`);
        speak(keep.get(k) || 0);
        slider.addEventListener("input", () => {
          const v = Number(slider.value) || 0;
          const kept = v >= src.amount - 0.5 ? src.amount : Math.min(src.amount, Math.round(v));
          keep.set(k, kept);
          val.textContent = fmt(kept);
          speak(kept);
          refresh();
        });
        return h("div", { class: "fg-keep" }, h("span", { class: "fg-keep-t" }, "Keep at least ", val), slider);
      };
      const paint = () => {
        subs.clear();
        const srcRows = [];
        for (const src of sources) {
          const on = pickS.has(src.id);
          srcRows.push(row(`s:${key(src.id)}`, on, (v) => (v ? pickS.add(src.id) : pickS.delete(src.id)), src.name, fmt(src.amount), src.amount < 0.005));
          if (on && src.amount > 0.005) srcRows.push(keepSlider(src));
        }
        host.replaceChildren(
          secHead("Short of goal", { info: "Tick the goals to fund. Each one gets what it still needs this month, as far as the money you pick below goes." }),
          h("div", { class: "fg-list" }, ...short.map((t) => row(`t:${t.id}`, pickT.has(t.id), (v) => (v ? pickT.add(t.id) : pickT.delete(t.id)), t.name, fmt(t.need)))),
          secHead("Take money from", { info: "Ready to Assign and any category with money in it this month. Money is taken from the top of the list down. Slide to choose how much stays in a category." }),
          h("div", { class: "fg-list" }, ...srcRows),
          foot,
        );
        refresh();
      };
      paint();
    },
  });
}
