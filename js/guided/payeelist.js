// Guide payee list and merge suggestions.
import { row, link, primary, say, sub } from "./parts.js";
import { h, textInput } from "../ui.js";
import { openPicker } from "../ui/picker.js";
import { displayName, originalsForCanonical, payeeDirectory, getSharedWordsDefault } from "../payees.js";
import { rejectMerge, setCanonical } from "../mutate.js";
import { loadPlaces, placeCounts } from "../places.js";
import { PAYEE_FILTERS, payeeStatus } from "../views/payees/status.js";
import { currentSuggestionGroups } from "../views/payees/sheets.js";
import { withUndo } from "../views/budget/move.js";

const FILTERS = [...PAYEE_FILTERS, ["location", "Has location"]];

function countsOf(budget) {
  const n = new Map();
  for (const t of budget.transactions || []) {
    if (t.subtype === "starting_balance") continue;
    const name = displayName(budget, t.originalPayee || t.payee);
    if (name) n.set(name, (n.get(name) || 0) + 1);
  }
  return n;
}

export const PAYEE_LIST = {
  plist(ctx, s, p) {
    const counts = countsOf(s.budget);
    const added = new Set((s.budget.payees || []).filter((x) => x.added).map((x) => displayName(s.budget, x.name)));
    const spots = placeCounts(s.budget, loadPlaces(s.budget.id));
    const filter = p.filter || "all";
    const names = payeeDirectory(s.budget).filter((n) => counts.get(n) || added.has(n))
      .filter((n) => filter === "all" || (filter === "location" ? spots.has(n) : payeeStatus(s.budget, n).mode === filter))
      .sort((a, b) => a.localeCompare(b));
    const groups = s.ro ? [] : currentSuggestionGroups(ctx);
    const input = textInput({ value: p.q || "", placeholder: "Search payees" });
    input.setAttribute("aria-label", "Search payees");
    const list = h("div");
    const paint = () => {
      const q = (p.q || "").toLowerCase();
      const shown = names.filter((n) => n.toLowerCase().includes(q));
      list.replaceChildren(...(shown.length ? shown.map((n) => row(n, String(counts.get(n) || 0), () => ctx.guideTo({ id: "payee", name: n }), payeeStatus(s.budget, n).text)) : [say("No payees here.")]));
    };
    input.addEventListener("input", () => { p.q = input.value; paint(); });
    paint();
    return {
      tab: "Payees",
      title: "Payees",
      body: [
        groups.length ? row(`${groups.length} possible duplicate${groups.length === 1 ? "" : "s"}`, "Review", () => ctx.guideTo({ id: "psug" })) : null,
        input,
        row("Show", FILTERS.find(([k]) => k === filter)[1], () => openPicker({ title: "Show", options: FILTERS.map(([value, label]) => ({ value, label })), value: filter, noKeyboard: true, onPick: (v) => { p.filter = v; ctx.render(); } })),
        list,
        link(["Reset lists and words to strip", () => ctx.guideTo({ id: "resets" })]),
      ].filter(Boolean),
    };
  },

  psug(ctx, s, p) {
    const groups = currentSuggestionGroups(ctx);
    const names = groups[0];
    if (!names || s.ro) {
      return { tab: "Duplicates", bar: "back", title: "No duplicates left", body: [primary("Done", () => ctx.guideBack())] };
    }
    const key = names.join("|");
    if (p.key !== key) Object.assign(p, { key, off: new Set(), keep: getSharedWordsDefault(names) });
    const counts = countsOf(s.budget);
    const picked = names.filter((n) => !p.off.has(n));
    const input = textInput({ value: p.keep, placeholder: picked[0] || "Name to keep" });
    input.setAttribute("aria-label", "Name to keep");
    input.addEventListener("input", () => { p.keep = input.value; });
    const merge = () => {
      const to = p.keep.trim() || picked[0];
      const originals = [...new Set(picked.flatMap((n) => originalsForCanonical(ctx.budget(), n)))];
      const left = names.filter((n) => p.off.has(n));
      withUndo(ctx, `Merged into ${to}`, () => ctx.updateBudget((b) => left.reduce((next, n) => rejectMerge(next, [n, to]), setCanonical(b, originals, to))));
    };
    return {
      tab: "Duplicates",
      bar: "back",
      tight: true,
      kicker: groups.length > 1 ? `${groups.length} to review` : "Last one",
      title: "Same payee?",
      body: [
        ...names.map((n) => {
          const on = !p.off.has(n);
          return h("button", { type: "button", class: `gd-row gd-tick${on ? " on" : ""}`, "aria-pressed": String(on), onclick: () => { if (on) p.off.add(n); else p.off.delete(n); ctx.render(); } },
            h("i", { "aria-hidden": "true" }), h("span", { class: "gd-grow" }, n), h("span", { class: "gd-amt", text: String(counts.get(n) || 0) }));
        }),
        sub("Name to keep"),
        input,
        picked.length > 1 ? primary(`Merge ${picked.length}`, merge) : say("Tick two or more to merge."),
        link(["These are different payees", () => withUndo(ctx, "Kept separate", () => ctx.updateBudget((b) => rejectMerge(b, names)))]),
      ],
    };
  },
};
