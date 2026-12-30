// The sheet for moving money into goals that are short: tick, slide, apply. Covering has its own (coversheet.js).
// With `autoPick` it shows only where the money comes from, and the full source list is a second view.
import { h, btn, openSheet, btnRow, secHead } from "../../ui.js";
import { fmt, round2 } from "../../util.js";
import { planGoalFunding } from "../../mutate.js";

const RTA_KEY = "__rta__";
const keyOf = (id) => (id === null || id === "rta" ? RTA_KEY : id);
// Whole dollars, except the far right end means exactly all of it.
const snapDollar = (v, max) => (v >= max - 0.5 ? max : Math.min(max, Math.max(0, Math.round(v))));

/** Targets fill from the top; a target's cap only lowers what it gets, and the rest goes to the next one down. */
export function allocationPlan(targets, sources, { pickT, pickS, cap = new Map(), keep = new Map() }) {
  const ts = targets.filter((t) => pickT.has(t.id)).map((t) => ({ ...t, need: Math.min(t.need, cap.has(t.id) ? cap.get(t.id) : t.need) }));
  const ss = sources.filter((s) => pickS.has(keyOf(s.id))).map((s) => ({ ...s, keep: keep.get(keyOf(s.id)) || 0 }));
  return planGoalFunding(ts, ss);
}

/** One category to tick, with its amount and a line under it (`sub`) for what it gets or gives. */
export function tickLine({ on, name, right, disabled, handle, onTick }) {
  const box = h("input", { type: "checkbox", checked: on, disabled: !!disabled });
  box.addEventListener("change", () => onTick(box.checked));
  const sub = h("small");
  return { sub, el: h("label", { class: `fg-row${on ? " on" : ""}${disabled ? " off" : ""}` }, handle, box,
    h("span", { class: "fg-name", text: name }),
    h("span", { class: "fg-amt" }, h("span", { text: right }), sub)) };
}

/** targets: [{ id, name, need }] in fill order; sources: [{ id (null = Ready to Assign), name, amount }]. */
export function openAllocate({ title, targets, sources, targetHead, targetInfo, sourceInfo, applyLabel = "Move", cancelLabel = "Cancel", onCancel, reorder = false, pickTargets, keepStart, empty, onApply, onReorder, autoPick }) {
  const order = [...targets];
  const pickT = new Set(pickTargets || targets.map((t) => t.id));
  // Ready to Assign starts ticked; with nothing there, the first category that has money does, so the sheet does something.
  const first = sources.find((s) => s.amount > 0.005);
  const pickS = new Set(first ? [keyOf(first.id)] : []);
  const cap = new Map();
  const keep = new Map(keepStart ? [...keepStart].map(([id, v]) => [keyOf(id), v]).filter(([, v]) => v > 0.005) : []);
  // Picks follow the ticked goals until the sources are changed by hand.
  let byHand = false;
  let choosing = false;
  let active = null; // the slider under the finger: refresh() must not move it

  const sheet = openSheet({
    title,
    body: (host) => {
      const live = new Map(); // row key -> { sub, slider, val, kind }
      const foot = h("div", { class: "fg-foot" });
      const follow = () => {
        if (!autoPick || byHand) return;
        const ts = order.filter((t) => pickT.has(t.id)).map((t) => ({ ...t, need: Math.min(t.need, cap.has(t.id) ? cap.get(t.id) : t.need) }));
        pickS.clear();
        for (const id of autoPick(ts)) pickS.add(keyOf(id));
      };
      let paying = null; // the "Paying from" box
      const plan = () => allocationPlan(order, sources, { pickT, pickS, cap, keep });
      const pool = () => sources.filter((s) => pickS.has(keyOf(s.id))).reduce((n, s) => n + Math.max(0, s.amount - (keep.get(keyOf(s.id)) || 0)), 0);

      const refresh = () => {
        if (active) follow();
        const p = plan();
        const gave = {};
        for (const m of p.moves) gave[keyOf(m.from)] = round2((gave[keyOf(m.from)] || 0) + m.amount);
        let left = round2(pool());
        for (const t of order) {
          const L = live.get(`t:${t.id}`);
          if (!L) continue;
          const got = p.funded[t.id] || 0;
          L.sub.textContent = pickT.has(t.id) ? `will get ${fmt(got)}` : "";
          if (L.slider) {
            // The track always spans the full need, so the thumb shows how much of it the money covers.
            const reach = round2(Math.min(t.need, left));
            if (active !== L.slider) { L.slider.max = String(t.need); L.slider.value = String(got); L.slider.disabled = reach < 0.005; }
            L.slider.setAttribute("aria-valuetext", `${fmt(got)} of ${fmt(t.need)}`);
            L.val.textContent = fmt(got);
          }
          if (pickT.has(t.id)) left = round2(left - got);
        }
        // Sources: the track spans the whole balance; keeping less than the targets leave untouched changes nothing, so the thumb stops there.
        const need = order.filter((t) => pickT.has(t.id)).reduce((n, t) => n + Math.min(t.need, cap.has(t.id) ? cap.get(t.id) : t.need), 0);
        let above = 0;
        for (const s of sources) {
          const k = keyOf(s.id);
          const L = live.get(`s:${k}`);
          if (!L) continue;
          L.sub.textContent = gave[k] ? `gives ${fmt(gave[k])}` : "";
          if (!pickS.has(k)) continue;
          const min = round2(Math.max(0, s.amount - Math.max(0, need - above)));
          if (L.slider) {
            const kept = Math.max(keep.get(k) || 0, min);
            if (active !== L.slider) { L.slider.min = "0"; L.slider.value = String(kept); L.slider.disabled = min >= s.amount - 0.005; }
            L.slider.setAttribute("aria-valuetext", `${fmt(kept)} of ${fmt(s.amount)}`);
            L.val.textContent = fmt(kept);
          }
          above += Math.max(0, s.amount - Math.max(keep.get(k) || 0, min));
        }
        const total = round2(p.moves.reduce((n, m) => n + m.amount, 0));
        if (paying) {
          const rows = sources.filter((s) => gave[keyOf(s.id)]).map((s) => h("div", { class: "line" },
            h("span", { text: s.tag ? `${s.name} (${s.tag})` : s.name }), h("strong", { text: fmt(gave[keyOf(s.id)]) })));
          paying.replaceChildren(...(rows.length ? rows : [h("p", { class: "hint", text: sources.some((s) => s.amount > 0.005) ? "Nothing picked yet." : empty })]),
            h("button", { type: "button", class: "fg-change", text: "Change where it comes from ›", onclick: () => { choosing = true; paint(); } }));
        }
        const want = order.filter((t) => pickT.has(t.id)).reduce((n, t) => n + t.need, 0);
        if (choosing) {
          foot.replaceChildren(btn("Done", { block: true, onClick: () => { choosing = false; paint(); } }));
          return;
        }
        foot.replaceChildren(
          h("div", { class: "fg-sum" },
            h("span", { text: want < 0.005 ? "Tick at least one" : round2(want - total) > 0.005 ? `${fmt(want - total)} still short` : "Covers everything ticked" }),
            h("strong", { text: fmt(total) })),
          btnRow({ label: cancelLabel, kind: "ghost", onClick: () => { sheet.close(); onCancel?.(); } },
            { label: total > 0.005 ? `${applyLabel} ${fmt(total)}` : applyLabel, kind: "primary", disabled: total < 0.005, onClick: () => {
              const moves = plan().moves.filter((m) => m.amount > 0.005);
              sheet.close();
              onApply(moves, total);
            } }),
        );
      };

      const tickRow = (set, k, name, right, disabled, handle) => tickLine({ on: set.has(k), name, right, disabled, handle, onTick: (on) => {
        if (on) set.add(k); else set.delete(k);
        if (set === pickS) byHand = true; else follow();
        paint();
      } });
      const slider = ({ cls, max, min = 0, value, label, onMove }) => {
        const el = h("input", { type: "range", class: cls, min: String(min), max: String(max), step: "any", value: String(value), "aria-label": label });
        el.addEventListener("pointerdown", () => { active = el; });
        el.addEventListener("pointerup", () => { active = null; refresh(); });
        el.addEventListener("change", () => { active = null; refresh(); });
        el.addEventListener("input", () => { onMove(Number(el.value) || 0, Number(el.min) || 0, Number(el.max) || 0); refresh(); });
        return el;
      };

      const dragHandle = (t, list) => {
        const hd = h("span", { class: "fg-drag", role: "button", "aria-label": `Move ${t.name} up or down`, text: "⠿" });
        hd.addEventListener("click", (e) => e.preventDefault());
        hd.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          hd.setPointerCapture?.(e.pointerId);
          const rows = [...list.querySelectorAll(":scope > .fg-row")];
          const done = (ev) => {
            hd.removeEventListener("pointerup", done);
            hd.removeEventListener("pointercancel", done);
            const y = ev.clientY;
            let to = rows.findIndex((r) => y < r.getBoundingClientRect().top + r.getBoundingClientRect().height / 2);
            if (to < 0) to = rows.length;
            const from = order.findIndex((x) => x.id === t.id);
            if (to > from) to--;
            if (to !== from && to >= 0) {
              order.splice(to, 0, ...order.splice(from, 1));
              onReorder?.(order.map((x) => x.id));
              paint();
            }
          };
          hd.addEventListener("pointerup", done);
          hd.addEventListener("pointercancel", done);
        });
        hd.addEventListener("keydown", (e) => {
          const from = order.findIndex((x) => x.id === t.id);
          const to = e.key === "ArrowUp" ? from - 1 : e.key === "ArrowDown" ? from + 1 : -1;
          if (to < 0 || to >= order.length) return;
          e.preventDefault();
          order.splice(to, 0, ...order.splice(from, 1));
          onReorder?.(order.map((x) => x.id));
          paint();
        });
        hd.tabIndex = 0;
        return hd;
      };

      const paint = () => {
        live.clear();
        paying = null;
        const tList = h("div", { class: "fg-list" });
        for (const t of order) {
          const r = tickRow(pickT, t.id, t.name, fmt(t.need), false, reorder && order.length > 1 ? dragHandle(t, tList) : null);
          live.set(`t:${t.id}`, { sub: r.sub });
          tList.append(r.el);
          if (pickT.has(t.id)) {
            const val = h("strong");
            const sl = slider({ cls: "fg-give", max: t.need, value: 0, label: `Amount for ${t.name}`, onMove: (v, _min, max) => { if (v >= max - 0.5) cap.delete(t.id); else cap.set(t.id, Math.max(0, Math.round(v))); } });
            live.set(`t:${t.id}`, { sub: r.sub, slider: sl, val });
            tList.append(h("div", { class: "fg-keep" }, h("span", { class: "fg-keep-t" }, "Gets ", val), sl));
          }
        }
        const sList = h("div", { class: "fg-list" });
        let group;
        for (const s of sources) {
          const k = keyOf(s.id);
          // A lone goal's own later-month money can't fund it, so don't offer it.
          if (pickT.size === 1 && s.catId && pickT.has(s.catId)) continue;
          if (s.group && s.group !== group) { group = s.group; sList.append(h("p", { class: "fg-group", text: group })); }
          const r = tickRow(pickS, k, s.name, fmt(s.amount), s.amount < 0.005);
          live.set(`s:${k}`, { sub: r.sub });
          sList.append(r.el);
          if (pickS.has(k) && s.amount > 0.005) {
            const val = h("strong");
            const sl = slider({ cls: "fg-slider", max: s.amount, value: keep.get(k) || 0, label: `Keep in ${s.name}`, onMove: (v, min) => { if (v <= min + 0.5) keep.delete(k); else keep.set(k, snapDollar(v, s.amount)); } });
            live.set(`s:${k}`, { sub: r.sub, slider: sl, val });
            sList.append(h("div", { class: "fg-keep" }, h("span", { class: "fg-keep-t" }, "Keep at least ", val), sl));
          }
        }
        const hasMoney = sources.some((s) => s.amount > 0.005);
        const goalPart = [
          secHead(targetHead, { info: targetInfo }),
          reorder && order.length > 1 ? h("p", { class: "hint", text: "Fills from the top. Drag ⠿ to change the order." }) : "",
          tList,
        ];
        const sourcePart = [secHead("Take money from", { info: sourceInfo }), hasMoney ? sList : h("p", { class: "hint", text: empty })];
        if (autoPick && !choosing) paying = h("div", { class: "fg-pay" });
        const parts = !autoPick ? [...goalPart, ...sourcePart] : choosing ? sourcePart : [...goalPart, secHead("Paying from", { info: sourceInfo }), paying];
        host.replaceChildren(...parts, foot);
        refresh();
      };
      follow();
      paint();
    },
  });
  return sheet;
}
