// Move money: the source stays on top, an arrow points down to the categories that get it (tick, slide, apply).
import { h, setText, openSheet, btnRow, secHead, toast, openAmountPad } from "../../ui.js";
import { fmt, monthLabel, round2 } from "../../util.js";
import { budgetSnapshot, accountBalances, cardWaiting } from "../../calc.js";
import { fundGoals, moveMoney } from "../../mutate.js";
import { goalNeedOf } from "../../fundone.js";
import { opMove } from "../../op.js";
import { undoToast, catName } from "./move.js";

/** picks: id -> wanted amount (null = what it needs). Filled in tick order, never more than the source holds. */
export function moveAmounts(picks, needs, avail) {
  const out = new Map();
  let left = round2(Math.max(0, avail));
  for (const [id, wanted] of picks) {
    const n = round2(Math.max(0, Math.min(wanted ?? needs.get(id) ?? 0, left)));
    out.set(id, n);
    left = round2(left - n);
  }
  return out;
}

/** `want` is what `toId` starts with, instead of what its goal needs. */
export function openMove(ctx, fromId, toId, want = null) {
  const budget = ctx.budget();
  const month = ctx.month;
  const snap = budgetSnapshot(budget, month);
  const cats = (budget.categories || []).filter((c) => !c.archived);
  const availOf = (id) => round2(id === "rta" ? snap.free : snap.available[id] || 0);
  // What a destination is short by: overspending, or what its goal still asks for this month.
  const needs = new Map(cats.map((c) => [c.id, round2(Math.max(-availOf(c.id), goalNeedOf(c, snap, month), 0))]));
  let from = fromId || "rta";
  const picks = new Map(toId && toId !== from ? [[toId, want]] : []);
  let active = null; // the slider under the finger: refresh() must not move it

  const sheet = openSheet({
    title: want ? `Move money in ${monthLabel(month).split(" ")[0]}` : "Move or assign money",
    body: (host) => {
      const live = new Map(); // destination id -> { sub, slider, val }
      const left = h("span", { class: "mv-left" });
      const cardShort = h("p", { class: "warn-line" });
      const foot = h("div", { class: "fg-foot" });
      const nameOf = (id) => catName(budget, id);
      const held = () => Math.max(0, availOf(from));
      const amounts = () => moveAmounts(picks, needs, held());
      const total = (m) => round2([...m.values()].reduce((n, v) => n + v, 0));
      // The most one destination can take: what it has plus what nothing else took.
      const reachOf = (id) => { const m = amounts(); return round2(held() - total(m) + (m.get(id) || 0)); };

      const apply = () => {
        const moves = [...amounts()].filter(([, n]) => n > 0.005).map(([id, n]) => ({ from: from === "rta" ? null : from, to: id === "rta" ? null : id, amount: n }));
        if (!moves.length) return;
        const sum = round2(moves.reduce((n, m) => n + m.amount, 0));
        const to = moves.length === 1 ? nameOf(moves[0].to) : `${moves.length} categories`;
        if (moves.length === 1) {
          const [m] = moves;
          ctx.updateBudget((b) => moveMoney(b, month, m.from, m.to, m.amount), { op: opMove(budget, m.from, m.to, m.amount) });
        } else {
          ctx.updateBudget((b) => fundGoals(b, month, moves), { op: { action: "move", label: `Moved ${fmt(sum)} from ${nameOf(from)} to ${to}` } });
        }
        sheet.close();
        undoToast(ctx, `Moved ${fmt(sum)} to ${to}`);
      };

      const refresh = () => {
        const m = amounts();
        const sum = total(m);
        const rest = round2(availOf(from) - sum);
        setText(left, `${fmt(rest)} left`);
        left.classList.toggle("neg", rest < -0.005);
        for (const [id, L] of live) {
          const got = m.get(id) || 0;
          const need = needs.get(id) || 0;
          L.sub.textContent = picks.has(id) ? `will have ${fmt(availOf(id) + got)}` : need > 0.005 ? `needs ${fmt(need)}` : "";
          if (!L.slider) continue;
          if (active !== L.slider) { L.slider.value = String(got); L.slider.disabled = reachOf(id) < 0.005; }
          L.slider.setAttribute("aria-valuetext", `${fmt(got)} of ${fmt(held())}`);
          L.val.textContent = fmt(got);
        }
        const card = (budget.creditCards || []).find((c) => c.id === cats.find((x) => x.id === from)?.creditCardId);
        const short = card ? round2(Math.max(0, (Number(accountBalances(budget)[card.id]) || 0) - cardWaiting(budget, card.id)) - rest) : 0;
        setText(cardShort, sum > 0.005 && short > 0.005 ? `${card.name} will be ${fmt(short)} short for its payment.` : "");
        foot.replaceChildren(
          h("div", { class: "fg-sum" },
            h("span", { text: !picks.size ? "Tick where it goes" : held() < 0.005 ? "Nothing here to move" : "Moving" }),
            h("strong", { text: fmt(sum) })),
          btnRow({ label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
            { label: sum > 0.005 ? `Move ${fmt(sum)}` : "Move", kind: "primary", disabled: sum < 0.005, onClick: apply }),
        );
      };

      const source = () => {
        const sel = h("select", { class: "input", "data-no-keyboard": true, "aria-label": "Move money from" });
        const note = (n) => ({ "data-note": fmt(n), "data-note-class": n < -0.005 ? "neg" : "" });
        sel.append(h("option", { value: "rta", text: `Ready to Assign (${fmt(Math.max(0, snap.free))})`, "data-label": "Ready to Assign", ...note(snap.free) }));
        for (const g of budget.categoryGroups || []) {
          const og = h("optgroup", { label: g.name });
          for (const c of cats.filter((c) => c.groupId === g.id)) {
            const av = availOf(c.id);
            og.append(h("option", { value: c.id, text: `${c.name} (${fmt(av)})`, "data-label": c.name, ...note(av), disabled: av <= 0 && c.id !== from }));
          }
          if (og.children.length) sel.append(og);
        }
        sel.value = from;
        sel.addEventListener("change", () => { from = sel.value; picks.delete(from); paint(); });
        return h("div", { class: "mv-from" },
          h("div", { class: "mv-card" },
            h("div", { class: "mv-top" }, h("span", { class: "field-label", text: "From" }), left),
            sel, cardShort),
          h("div", { class: "mv-arrow", "aria-hidden": "true" }));
      };

      const row = (id, list) => {
        const on = picks.has(id);
        const box = h("input", { type: "checkbox", checked: on });
        box.addEventListener("change", () => { if (box.checked) picks.set(id, null); else picks.delete(id); paint(); });
        const sub = h("small");
        list.append(h("label", { class: `fg-row${on ? " on" : ""}` }, box,
          h("span", { class: "fg-name", text: nameOf(id) }),
          h("span", { class: "fg-amt" }, h("span", { class: availOf(id) < -0.005 ? "neg" : "", text: fmt(availOf(id)) }), sub)));
        live.set(id, { sub });
        if (!on) return;
        const val = h("button", { type: "button", class: "mv-val", "aria-label": `Type the amount for ${nameOf(id)}` });
        val.addEventListener("click", () => openAmountPad({ title: nameOf(id), value: amounts().get(id) || 0, onCommit: (n) => {
          const reach = reachOf(id);
          if (n > reach + 0.001) toast(`Only ${fmt(reach)} can go to ${nameOf(id)}`);
          picks.set(id, round2(Math.max(0, Math.min(n, reach))));
          refresh();
        } }));
        const sl = h("input", { type: "range", class: "fg-give", min: "0", max: String(held()), step: "any", value: "0", "aria-label": `Amount for ${nameOf(id)}` });
        const done = () => { active = null; refresh(); };
        sl.addEventListener("pointerdown", () => { active = sl; });
        sl.addEventListener("pointerup", done);
        sl.addEventListener("change", done);
        sl.addEventListener("input", () => {
          const v = Number(sl.value) || 0;
          const reach = reachOf(id);
          // Whole dollars, except the end of the reach means exactly all of it.
          const n = v >= reach - 0.5 ? reach : Math.max(0, Math.round(v));
          picks.set(id, n);
          if (v > reach) sl.value = String(reach);
          refresh();
        });
        live.set(id, { sub, slider: sl, val });
        list.append(h("div", { class: "fg-keep" }, h("span", { class: "fg-keep-t" }, "Gets ", val), sl));
      };

      // The category the sheet was opened for comes first, so it isn't lost down a long list.
      const paint = () => {
        live.clear();
        const out = [source(), secHead("Move to", { info: "Tick one or more. Slide to choose how much each gets, or tap the amount to type it. A category that is short starts with what it needs." })];
        const section = (label, ids) => {
          if (!ids.length) return;
          const list = h("div", { class: "fg-list" });
          for (const id of ids) row(id, list);
          if (label) out.push(h("div", { class: "mv-group", text: label }));
          out.push(list);
        };
        const first = toId && toId !== from ? [toId] : [];
        section("", [...first, ...(from !== "rta" && toId !== "rta" ? ["rta"] : [])]);
        for (const g of budget.categoryGroups || []) {
          section(g.name, cats.filter((c) => c.groupId === g.id && c.id !== from && c.id !== toId).map((c) => c.id));
        }
        host.replaceChildren(...out, foot);
        refresh();
      };
      paint();
    },
  });
}
