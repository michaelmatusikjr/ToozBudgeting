// Guide payee editing.
import { h, confirmModal, textInput, toast } from "../ui.js";
import { row, link, primary, say, sub } from "./parts.js";
import { openPicker } from "../ui/picker.js";
import { displayName, originalsForCanonical, payeeCategoryState, payeeDirectory, isAccountPayee } from "../payees.js";
import { removePayee, setCanonical, unmergeOriginal } from "../mutate.js";
import { forgetPlaces, loadPlaces, removeSpot, renameSpot, spotsByPayee } from "../places.js";
import { setPayeeMode, payeeCategoryOptions, payeeStatus, MODE_HELP } from "../views/payees/status.js";
import { spenderOwns, spotLocked } from "../spender.js";
import { plain } from "../util.js";
import { withUndo } from "../views/budget/move.js";

const mine = (budget, name) => (budget.transactions || []).filter((t) => t.subtype !== "starting_balance" && displayName(budget, t.originalPayee || t.payee) === name);
const known = (budget, name) => mine(budget, name).length > 0 || payeeDirectory(budget).includes(name);
const spotsOf = (budget, name) => spotsByPayee(budget, loadPlaces(budget)).find(([p]) => p === name)?.[1] || [];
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
        !count && !s.ro && !spenderOwns(ctx.account, s.budget.id) ? link(["Remove payee", async () => {
          if (!await confirmModal({ title: `Remove ${name}?`, body: "No transactions use it.", yes: "Remove", danger: true })) return;
                    withUndo(ctx, `Removed ${name}`, () => ctx.updateBudget((b) => removePayee(forgetPlaces(b, name), name), { op: { action: "payee-deleted", label: `Deleted the payee ${name}` } }));
        }]) : null,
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
      bar: "cancel",
      kicker: name,
      title: "Name",
      body: [input, primary("Save", save),
        others.length ? sub("Also shown under this name") : null,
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
      bar: "back",
      kicker: name,
      title: "New purchases",
      say: mode === "none" ? MODE_HELP.none : MODE_HELP[mode](cat?.label || "The category"),
      body: [option("none", "Don't fill in"), option("suggested", "Suggest, I confirm"),
        mode === "none" ? null : row("Category", cat?.label || "Choose", () => pick(mode))].filter(Boolean),
    };
  }),

  plocs: card((ctx, s, p, name) => {
    const spots = spotsOf(s.budget, name);
    return {
      tab: "Locations",
      bar: "back",
      kicker: name,
      title: "Locations",
      body: [...(spots.length ? spots.map((sp) => row(sp.label, "", () => ctx.guideTo({ id: "pspot", ref: p.ref, at: [sp.lat, sp.lng] })))
        : [say("None saved on this device. Use the pin button on Start to add one.")])],
    };
  }),

  pspot(ctx, s, p) {
    const name = currentPayee(s.budget, p.ref);
    const spot = spotsOf(s.budget, name).find((x) => x.lat === p.at[0] && x.lng === p.at[1]);
    if (!spot) return null;
    const input = textInput({ value: spot.name, placeholder: spot.label });
    input.setAttribute("aria-label", "Location name");
    const save = () => { renameSpot(ctx, s.budget.id, spot, input.value); toast("Saved"); ctx.guideBack(); };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
    const locked = spotLocked(ctx.account, s.budget.id, spot);
    // The coordinates leave the phone only when this is tapped.
    const maps = h("a", { class: "gd-row", target: "_blank", rel: "noopener noreferrer", href: `https://maps.apple.com/?ll=${spot.lat},${spot.lng}&q=${encodeURIComponent(spot.label)}` }, h("span", { text: "Open in Maps" }), h("span", { class: "gd-amt", text: "›" }));
    return {
      tab: spot.label,
      bar: "cancel",
      tight: true,
      kicker: `${name} · saved for this budget`,
      title: spot.label,
      body: locked ? [maps] : [input, primary("Save name", save), maps,
        link(["Remove location", async () => {
          if (!await confirmModal({ title: `Remove ${spot.label}?`, body: `${name} won't be suggested there any more.`, yes: "Remove", danger: true })) return;
          removeSpot(ctx, s.budget.id, spot);
          ctx.guideBack();
        }])],
    };
  },

  pmerge: card((ctx, s, p, name) => {
    const names = payeeDirectory(s.budget).filter((n) => n !== name && !isAccountPayee(s.budget, n));
    const input = textInput({ placeholder: "Find a payee" });
    const list = h("div");
    const counts = new Map();
    for (const t of s.budget.transactions || []) if (t.subtype !== "starting_balance") { const n = displayName(s.budget, t.originalPayee || t.payee); counts.set(n, (counts.get(n) || 0) + 1); }
    const paint = () => {
      const q = plain(input.value.trim());
      list.replaceChildren(...names.filter((n) => plain(n).includes(q)).map((n) => row(n, String(counts.get(n) || 0), () => ctx.guideTo({ id: "pkeep", ref: p.ref, other: n }))));
    };
    input.addEventListener("input", paint);
    paint();
    return { tab: "Merge", bar: "cancel", tight: false, kicker: name, title: "Merge with which?", body: names.length ? [input, list] : [say("There's no other payee yet.")] };
  }),

  pkeep: card((ctx, s, p, name) => {
    const { ref, other } = p;
    if (!known(s.budget, other) || other === name) return { tab: "Keep", title: "Merged", body: [primary("Back", () => ctx.guideBack())] };
    const keep = (to) => row(to, times(mine(s.budget, to).length), () => {
      const total = mine(s.budget, name).length + mine(s.budget, other).length;
      showAs(ctx, ref, [name, other], to, `Merged: ${times(total)} now show ${to}`);
      ctx.guideCut(ctx.guideDepth() - 2);
    });
    return { tab: "Keep", bar: "flow", cancel: () => ctx.guideCut(ctx.guideDepth() - 2), kicker: `${name} + ${other}`, title: "Which name stays?", body: [keep(name), keep(other)] };
  }),
};
