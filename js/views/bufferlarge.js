// Days of buffer choices: large purchases to check, what's left out, and always-counted categories.
import { h } from "../ui.js";
import { largeSpends, leftOutSpends, outAmount, isAlways, isLarge } from "../insights.js";
import { setBufferChoice, setAlwaysCounted } from "../mutate.js";
import { displayName } from "../payees.js";
import { fmt } from "../util.js";
import { withUndo } from "./budget/move.js";

const day = (key) => new Date(`${key}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const nameOf = (budget, t) => displayName(budget, t.originalPayee || t.payee) || "No payee";
const top = (name, amount) => h("div", { class: "ins-big-top" }, h("b", { text: name }), h("span", { text: amount }));
const none = (text) => [h("p", { class: "ins-none", text })];

export function largeSummary(budget) {
  const asks = largeSpends(budget).length;
  const out = leftOutSpends(budget).length;
  return asks ? `${asks} to check` : out ? `${out} left out` : "Nothing to check";
}

function choose(ctx, t, choice, after) {
  const budget = ctx.budget();
  const what = `${nameOf(budget, t)} (${fmt(t.amount)})`;
  const label = !choice ? `Undid the days of buffer choice for ${what}` : choice === "out" ? `Left ${what} out of days of buffer` : `Counted ${what} in days of buffer`;
  withUndo(ctx, "Saved", () => ctx.updateBudget((b) => setBufferChoice(b, t.id, choice), { op: { action: "transaction-edited", label } }));
  after();
}

export function alwaysCount(ctx, cat, on, after) {
  const label = on ? `${cat.name} is always counted in days of buffer` : `${cat.name} can be left out of days of buffer`;
  withUndo(ctx, "Saved", () => ctx.updateBudget((b) => setAlwaysCounted(b, cat.id, on), { op: { action: "edit", label } }));
  after();
}

function buttons(ctx, t, name, after) {
  const option = (choice, text, done) => h("button", { type: "button", class: t.buffer === choice ? "on" : "", "aria-pressed": String(t.buffer === choice), text: t.buffer === choice ? done : text, onclick: () => { if (t.buffer !== choice) choose(ctx, t, choice, after); } });
  return h("div", { class: "ins-two", role: "group", "aria-label": `${name} in days of buffer` }, option("in", "Count it", "Counted"), option("out", "Leave out", "Left out"));
}

/** Purchases nobody has answered for. `answered` holds the ids answered during this visit: they stay, with Undo, until the visit ends. */
export function largeList(ctx, repaint, answered) {
  const budget = ctx.budget();
  const kept = (budget.transactions || []).filter((t) => t.buffer && answered.has(t.id) && isLarge(t));
  const list = [...largeSpends(budget), ...kept].sort((a, b) => b.date.localeCompare(a.date));
  if (!list.length) return none("Nothing to check.");
  return list.map((t) => {
    const name = nameOf(budget, t);
    const cat = !t.splits?.length && (budget.categories || []).find((c) => c.id === t.categoryId && !c.creditCardId);
    const after = () => { answered.add(t.id); repaint(); };
    const said = t.buffer === "out" ? "You left this one out." : "You counted this one.";
    return h("div", { class: "ins-big", "data-txid": t.id },
      top(name, fmt(t.amount)),
      h("small", { text: [day(t.date), cat?.name, t.buffer ? null : "Counted until you choose"].filter(Boolean).join(" · ") }),
      ctx.readOnly() ? null : buttons(ctx, t, name, after),
      t.buffer ? h("div", { class: "ins-said", role: "status" }, h("span", { text: said }),
        ctx.readOnly() ? null : h("button", { type: "button", class: "ins-link", text: "Undo", onclick: () => choose(ctx, t, undefined, repaint) })) : null,
      t.buffer || ctx.readOnly() || !cat ? null : h("button", { type: "button", class: "ins-link", text: `Always count ${cat.name}`, onclick: () => alwaysCount(ctx, cat, true, repaint) }));
  });
}

/** Everything that isn't counted, of any age. */
export function outList(ctx, repaint) {
  const budget = ctx.budget();
  const list = leftOutSpends(budget);
  if (!list.length) return none("Every purchase is counted.");
  return list.map((t) => {
    const amount = outAmount(budget, t);
    return h("div", { class: "ins-big", "data-txid": t.id },
      top(nameOf(budget, t), fmt(amount)),
      h("small", { text: amount < t.amount - 0.005 ? `${day(t.date)} · part of ${fmt(t.amount)}` : day(t.date) }),
      ctx.readOnly() ? null : h("button", { type: "button", class: "ins-link", text: "Count it again", onclick: () => choose(ctx, t, "in", repaint) }));
  });
}

export function alwaysList(ctx, repaint) {
  const budget = ctx.budget();
  const cats = (budget.categories || []).filter((c) => !c.archived && !c.creditCardId);
  const groups = [...(budget.categoryGroups || [])].sort((a, b) => (a.sort || 0) - (b.sort || 0));
  return groups.flatMap((g) => cats.filter((c) => c.groupId === g.id).sort((a, b) => (a.sort || 0) - (b.sort || 0))).map((c) => {
    const box = h("input", { type: "checkbox", checked: !!c.bufferAlways, disabled: ctx.readOnly() });
    box.addEventListener("change", () => alwaysCount(ctx, c, box.checked, repaint));
    return h("label", { class: "ins-check" }, h("span", { text: c.name }), box);
  });
}

/** For one transaction's details; null when it isn't a large purchase. */
export function bufferControl(ctx, txId) {
  const host = h("div", { class: "ins-own" });
  const paint = () => {
    const budget = ctx.budget();
    const t = (budget.transactions || []).find((x) => x.id === txId);
    if (!t || !isLarge(t)) return false;
    const always = isAlways(budget, t);
    host.replaceChildren(...[
      h("b", { text: "Days of buffer" }),
      h("small", { text: always ? "Counted: its category is always counted." : t.buffer === "out" ? "Left out" : t.buffer === "in" ? "Counted" : "Counted until you choose" }),
      always || ctx.readOnly() ? null : buttons(ctx, t, nameOf(budget, t), paint),
    ].filter(Boolean));
    return true;
  };
  return paint() ? host : null;
}
