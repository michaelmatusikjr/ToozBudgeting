// Guide payee editing: a short list, one card per thing to change.
import { h, btn, confirmModal, textInput, toast } from "../ui.js";
import { openPicker } from "../ui/picker.js";
import { displayName, originalsForCanonical, payeeCategoryState, payeeDirectory, isAccountPayee } from "../payees.js";
import { removePayee, setCanonical, unmergeOriginal } from "../mutate.js";
import { forgetPlaces, loadPlaces, removeSpot, renameSpot, spotsByPayee } from "../places.js";
import { setPayeeMode, payeeCategoryOptions, payeeStatus, MODE_HELP } from "../views/payees/status.js";
import { spenderOwns } from "../spender.js";
import { withUndo } from "../views/budget/move.js";

const row = (label, value, run) => h("button", { type: "button", class: "gd-row", onclick: run }, h("span", { text: label }), h("span", { class: "gd-amt", text: value ? `${value} ›` : "›" }));
const link = (text, run) => h("div", { class: "gd-mores" }, h("button", { type: "button", class: "gd-more", text, onclick: run }));
const primary = (text, onClick) => h("div", { class: "gd-edit" }, btn(text, { block: true, kind: "primary", onClick }));
const say = (text) => h("p", { class: "gd-say", text });

const mine = (budget, name) => (budget.transactions || []).filter((t) => t.subtype !== "starting_balance" && displayName(budget, t.originalPayee || t.payee) === name);
const known = (budget, name) => mine(budget, name).length > 0 || payeeDirectory(budget).includes(name);
const spotsOf = (budget, name) => spotsByPayee(budget, loadPlaces(budget.id)).find(([p]) => p === name)?.[1] || [];
const times = (n) => `${n} transaction${n === 1 ? "" : "s"}`;

/** The payee card's step is shared by these cards, so a rename (or its Undo) follows through. */
export function currentPayee(budget, ref) {
  if (ref.was && !known(budget, ref.name) && known(budget, ref.was)) ref.name = ref.was;
  return ref.name;
}

/** Every name shown as one of `from` shows as `to`, with Undo. */
function showAs(ctx, ref, from, to, message) {
  const budget = ctx.budget();
  const originals = [...new Set(from.flatMap((n) => originalsForCanonical(budget, n)))];
  ref.was = ref.name;
  ref.name = to;
  withUndo(ctx, message, () => ctx.updateBudget((b) => setCanonical(b, originals, to)));
}

// Each card repaints from the budget and goes away if its payee has.
const card = (build) => (ctx, s, p) => {
  const name = currentPayee(s.budget, p.ref);
  return known(s.budget, name) ? { tight: true, ...build(ctx, s, p, name) } : null;
};

export const PAYEES = {
  pedit: card((ctx, s, p, name) => {
    const { ref } = p;
    const status = payeeStatus(s.budget, name);
    const count = mine(s.budget, name).length;
    const spots = spotsOf(s.budget, name).length;
    const to = (id) => () => ctx.guideTo({ id, ref });
    return {
      tab: "Edit",
      kicker: "Payee",
      title: name,
      body: [
        s.ro ? null : row("Name", originalsForCanonical(s.budget, name).length > 1 ? "Combined" : "", to("pname")),
        s.ro ? null : row("New purchases", status.mode === "none" ? "Not filled in" : status.text.split(" · ")[1], to("pcat")),
        row("Locations", spots ? `${spots} saved` : "None", to("plocs")),
        s.ro ? null : row("Merge with another", "", to("pmerge")),
        row("Transactions", String(count), () => (count ? ctx.guideTo({ id: "found", go: { ids: mine(s.budget, name).map((t) => t.id), label: name } }) : toast("No transactions yet."))),
        primary("Done", () => ctx.guideBack()),
        !count && !s.ro && !spenderOwns(ctx.account, s.budget.id) ? link("Remove payee", async () => {
          if (!await confirmModal({ title: `Remove ${name}?`, body: "No transactions use it.", yes: "Remove", danger: true })) return;
          forgetPlaces(ctx.budget(), name);
          withUndo(ctx, `Removed ${name}`, () => ctx.updateBudget((b) => removePayee(b, name), { op: { action: "payee-deleted", label: `Deleted the payee ${name}` } }));
        }) : null,
      ].filter(Boolean),
    };
  }),

  pname: card((ctx, s, p, name) => {
    const { ref } = p;
    const input = textInput({ value: name });
    input.setAttribute("aria-label", "Payee name");
    input.setAttribute("autocapitalize", "words");
    const others = originalsForCanonical(s.budget, name).filter((o) => o !== name);
    const save = async () => {
      const next = input.value.trim();
      if (!next || next === name) { ctx.guideBack(); return; }
      const hit = payeeDirectory(ctx.budget()).find((n) => n !== name && n.toLowerCase() === next.toLowerCase());
      if (hit && !await confirmModal({ title: `Merge with ${hit}?`, body: `${hit} is already a payee. Both will show as ${next}.`, yes: "Merge" })) return;
      showAs(ctx, ref, hit ? [name, hit] : [name], next, `Renamed to ${next}`);
      ctx.guideBack();
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
    return {
      tab: "Name",
      kicker: name,
      title: "Name",
      body: [input, primary("Save", save),
        others.length ? h("p", { class: "gd-sub", text: "Also shown under this name" }) : null,
        ...others.map((o) => row(o, "Separate", () => withUndo(ctx, `${o} is separate again`, () => ctx.updateBudget((b) => unmergeOriginal(b, o))))),
      ].filter(Boolean),
    };
  }),

  pcat: card((ctx, s, p, name) => {
    const { mode, catId } = payeeCategoryState(s.budget, name);
    const options = payeeCategoryOptions(s.budget, catId);
    const cat = options.find((o) => o.value === catId);
    const set = (m, id) => withUndo(ctx, "Saved", () => ctx.updateBudget((b) => setPayeeMode(b, name, m, id)));
    const pick = (m) => openPicker({ title: "Category", options, value: cat ? catId : "", noKeyboard: true, onPick: (v) => { if (v) set(m, v); } });
    const choose = (m) => () => {
      if (m === mode) return;
      if (m === "none" || cat) set(m, catId); else pick(m);
    };
    const option = (m, label) => row(label, mode === m ? "✓" : "", choose(m));
    return {
      tab: "Category",
      kicker: name,
      title: "New purchases",
      say: mode === "none" ? MODE_HELP.none : MODE_HELP[mode](cat?.label || "The category"),
      body: [option("none", "Don't fill in"), option("default", "Always fill in"), option("suggested", "Suggest, I confirm"),
        mode === "none" ? null : row("Category", cat?.label || "Choose", () => pick(mode))].filter(Boolean),
    };
  }),

  plocs: card((ctx, s, p, name) => {
    const spots = spotsOf(s.budget, name);
    return {
      tab: "Locations",
      kicker: name,
      title: "Locations",
      body: [...(spots.length ? spots.map((sp) => row(sp.label, "", () => ctx.guideTo({ id: "pspot", ref: p.ref, at: [sp.lat, sp.lng] })))
        : [say("None saved on this phone. Use “I'm at a store” on Start to add one.")])],
    };
  }),

  pspot(ctx, s, p) {
    const name = currentPayee(s.budget, p.ref);
    const spot = spotsOf(s.budget, name).find((x) => x.lat === p.at[0] && x.lng === p.at[1]);
    if (!spot) return null;
    const input = textInput({ value: spot.name, placeholder: spot.label });
    input.setAttribute("aria-label", "Location name");
    const save = () => { renameSpot(s.budget, spot, input.value); toast("Saved"); ctx.guideBack(); };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
    return {
      tab: spot.label,
      tight: true,
      kicker: `${name} · saved on this phone only`,
      title: spot.label,
      body: [input, primary("Save name", save),
        // The coordinates leave the phone only when this is tapped.
        h("a", { class: "gd-row", target: "_blank", rel: "noopener noreferrer", href: `https://maps.apple.com/?ll=${spot.lat},${spot.lng}&q=${encodeURIComponent(spot.label)}` }, h("span", { text: "Open in Maps" }), h("span", { class: "gd-amt", text: "›" })),
        link("Remove location", async () => {
          if (!await confirmModal({ title: `Remove ${spot.label}?`, body: `${name} won't be suggested there any more.`, yes: "Remove", danger: true })) return;
          removeSpot(s.budget, spot);
          ctx.guideBack();
        })],
    };
  },

  pmerge: card((ctx, s, p, name) => {
    const names = payeeDirectory(s.budget).filter((n) => n !== name && !isAccountPayee(s.budget, n));
    const input = textInput({ placeholder: "Find a payee" });
    const list = h("div");
    const counts = new Map();
    for (const t of s.budget.transactions || []) if (t.subtype !== "starting_balance") { const n = displayName(s.budget, t.originalPayee || t.payee); counts.set(n, (counts.get(n) || 0) + 1); }
    const paint = () => {
      const q = input.value.trim().toLowerCase();
      list.replaceChildren(...names.filter((n) => n.toLowerCase().includes(q)).map((n) => row(n, String(counts.get(n) || 0), () => ctx.guideTo({ id: "pkeep", ref: p.ref, other: n }))));
    };
    input.addEventListener("input", paint);
    paint();
    return { tab: "Merge", tight: false, kicker: name, title: "Merge with which?", body: names.length ? [input, list] : [say("There's no other payee yet.")] };
  }),

  pkeep: card((ctx, s, p, name) => {
    const { ref, other } = p;
    if (!known(s.budget, other) || other === name) return { tab: "Keep", title: "Merged", body: [primary("Back", () => ctx.guideBack())] };
    const keep = (to) => row(to, times(mine(s.budget, to).length), () => {
      const total = mine(s.budget, name).length + mine(s.budget, other).length;
      showAs(ctx, ref, [name, other], to, `Merged: ${times(total)} now show ${to}`);
      ctx.guideCut(ctx.guideDepth() - 2);
    });
    return { tab: "Keep", kicker: `${name} + ${other}`, title: "Which name stays?", body: [keep(name), keep(other)] };
  }),
};
