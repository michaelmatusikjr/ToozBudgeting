// The full app's linked sheet: slide one list, and the other follows by the same amount. Covers what is short, or moves a card's extra (`words`).
import { h, openSheet, btnRow, secHead, toast } from "../../ui.js";
import { linkSlider } from "../../ui/linkslider.js";
import { dragHandle } from "../../ui/draghandle.js";
import { inOrder, refill, settle, total } from "../../coverlink.js";
import { fmt, round2 } from "../../util.js";
import { planGoalFunding } from "../../mutate.js";
import { tickLine } from "./allocate.js";

const WORDS = { up: "Gets", down: "Gives", done: "Cover", rest: (n) => `${fmt(n)} still short`, all: "Covers everything ticked", gone: "Nothing left to cover", head: "Take money from", none: "Nothing has money to cover this yet. Add income or move money in later." };
const SOURCE_INFO = "Ready to Assign and any category with money in it this month. Tick one, then slide what it gives. The categories above fill from the top by the same amount. With two or more ticked, drag ⠿ to change the order.";

/** `read` gives { targets: [{ id, name, need, to (its category, when `id` isn't), note }], sources: [{ id (null = Ready to Assign), name, amount, right }] } as the budget is now. Every amount starts at zero. `onOrder` gets the targets' ids after a drag. */
export function openCoverSheet({ title, lead, read, pickTargets, targetHead, targetInfo, sourceInfo = SOURCE_INFO, words = WORDS, onOrder, onApply }) {
  let now = read();
  const short = new Set(pickTargets || now.targets.map((t) => t.id));
  const from = new Set();
  const gets = new Map();
  const gives = new Map();

  const sheet = openSheet({ title, body: (host) => {
    const foot = h("div", { class: "fg-foot" });

    const draw = () => {
      // Amounts stay by category; only ticked ones take part.
      const rows = (list, ticked, kept, max) => list.filter((x) => ticked.has(x.id)).map((x) => ({ id: x.id, name: x.name, n: kept.get(x.id) || 0, max: max(x) }));
      const up = rows(now.targets, short, gets, (t) => t.need);
      const need = round2(up.reduce((n, r) => n + r.max, 0));
      const down = rows(now.sources, from, gives, (s) => Math.min(s.amount, need));
      settle(up, down);
      const shown = [];

      const paint = () => {
        for (const [kept, list] of [[gets, up], [gives, down]]) { kept.clear(); for (const r of list) kept.set(r.id, r.n); }
        shown.forEach((f) => f());
        const sum = total(up);
        const left = round2(need - sum);
        foot.replaceChildren(
          h("div", { class: "fg-sum" },
            h("span", { text: !up.length ? "Tick at least one" : left > 0.005 ? words.rest(left) : words.all }),
            h("strong", { text: fmt(sum) })),
          btnRow({ label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
            { label: sum ? `${words.done} ${fmt(sum)}` : words.done, kind: "primary", disabled: !(sum > 0), onClick: () => apply(up, down, sum) }));
      };

      const list = (items, ticked, own, other, { amount, says, label, cls, moved }) => {
        const lines = [];
        const move = (from, to) => {
          items.splice(to, 0, ...items.splice(from, 1));
          const next = inOrder(own, items.map((x) => x.id));
          if (next.some((r, i) => r !== own[i])) refill(next); // passing rows that aren't ticked changes no amounts
          for (const r of next) (own === up ? gets : gives).set(r.id, r.n);
          moved?.();
          draw();
        };
        items.forEach((x, i) => {
          const on = ticked.has(x.id);
          const handle = on && ticked.size > 1 ? dragHandle({ name: x.name, cls: "fg-drag", at: i, rows: () => lines, move: (to) => move(i, to) }) : null;
          const row = tickLine({ handle, on, name: x.name, right: x.right || fmt(amount(x)), disabled: amount(x) < 0.005, onTick: (yes) => { if (yes) ticked.add(x.id); else ticked.delete(x.id); draw(); } });
          if (x.note) row.sub.textContent = x.note;
          const k = own.findIndex((r) => r.id === x.id);
          if (k < 0) { lines.push([row.el]); return; }
          const val = h("strong");
          const slider = linkSlider({ name: label(x), cls, own, other, k, paint });
          shown.push(() => { slider.show(); val.textContent = fmt(own[k].n); });
          lines.push([row.el, h("div", { class: "fg-keep" }, h("span", { class: "fg-keep-t" }, `${says} `, val), slider.el)]);
        });
        return h("div", { class: "fg-list" }, ...lines.flat());
      };

      const money = now.sources.some((s) => s.amount > 0.005);
      const tops = list(now.targets, short, up, down, { amount: (t) => t.need, says: words.up, cls: "fg-give", label: (t) => `Amount ${words.up === "Gives" ? "from" : "for"} ${t.name}`, moved: () => onOrder?.(now.targets.map((t) => t.id)) });
      const bottoms = list(now.sources, from, down, up, { amount: (s) => s.amount, says: words.down, cls: "fg-slider", label: (s) => `Amount ${words.down === "Gives" ? "from" : "for"} ${s.name}` });
      host.replaceChildren(
        lead ? h("p", { class: "lede", text: lead }) : "",
        secHead(targetHead, { info: targetInfo }), tops,
        secHead(words.head, { info: sourceInfo }),
        money ? bottoms : h("p", { class: "hint", text: words.none }),
        foot);
      paint();
    };

    /** The budget may have changed under the sheet (a sync), so the limits are read again first. */
    const apply = (up, down, sum) => {
      const was = now;
      now = read();
      for (const side of ["targets", "sources"]) now[side] = inOrder(now[side], was[side].map((x) => x.id));
      if (!now.targets.length) { sheet.close(); toast(words.gone); return; }
      const fits = (rows, list, most) => rows.every((r) => r.n < 0.005 || r.n <= (most(list.find((x) => x.id === r.id)) || 0) + 0.005);
      if (!fits(up, now.targets, (t) => t?.need) || !fits(down, now.sources, (s) => s?.amount)) { toast("Something changed, so check the amounts."); draw(); return; }
      sheet.close();
      const to = new Map(now.targets.map((t) => [t.id, t.to || t.id]));
      const { moves } = planGoalFunding(up.map((r) => ({ id: r.id, need: r.n })), down.map((r) => ({ id: r.id, amount: r.n })));
      onApply(moves.map((m) => ({ ...m, key: m.to, to: to.get(m.to) })), sum);
    };
    draw();
  } });
  return sheet;
}
