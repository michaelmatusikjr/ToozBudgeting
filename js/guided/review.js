// Guided review deck.
import { h, btn, toast, searchableSel } from "../ui.js";
import { fmt, monthKey, monthLabel, todayKey, RTA } from "../util.js";
import { available, overspentMonths } from "../calc.js";
import { displayName } from "../payees.js";
import { friendlyDate } from "../friendly.js";
import { isLocked, setTxCategory } from "../mutate.js";
import { opApprove, opCategorize } from "../op.js";
import { needsApproval, collectReminders, canWait } from "../notify.js";
import { askToMe } from "../asks.js";
import { myUserId } from "../spender.js";
import { askLine, sendBack } from "../views/asks.js";
import { openTx } from "../views/transactions.js";
import { openCover, withUndo } from "../views/budget/move.js";
import { openOverrun } from "../views/budget/overrun.js";
import { startMove } from "./move.js";
import { blankTxFilters } from "../views/transactions/filters.js";
import { FIXED_CATEGORY, amountLabel, availableIn, catOptionsForAccount, withAvailable } from "../views/transactions/fields.js";
import { categoryUsage, orderCategoryOptions, seemsCardPayment } from "../views/transactions/catorder.js";
import { applyDraft } from "../views/transactions/reviewdraft.js";
import { runAlertAction } from "../app/panels.js";
import { orderItems } from "./data.js";

const SWIPE = 90; // px sideways that sends a card away

export function reviewItems(budget, focus, me) {
  const txs = (budget.transactions || []).filter(needsApproval)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map((tx) => ({ key: `tx:${tx.id}`, tx }));
  const over = overspentMonths(budget, monthKey()).flatMap(({ month, cats }) => cats
    .map((cat) => ({ key: `over:${month}:${cat.id}`, cat, month, short: -available(budget, cat.id, month) }))
    .filter((o) => o.short > 0.005));
  const alerts = collectReminders(budget, monthKey()).filter((n) => n.kind !== "unconfirmed" && n.kind !== "overspend")
    .map((n) => ({ key: n.id, alert: n }));
  // What someone asked of me comes first. What I asked of someone else stays until it's done.
  const all = [...txs, ...over, ...alerts];
  const asked = (i) => (askToMe(budget, i.key, me) ? 0 : 1);
  return orderItems(all.sort((a, b) => asked(a) - asked(b)), focus);
}

function alertRun(ctx, n) {
  const budget = ctx.budget();
  if (n.kind === "overrun") return openOverrun(ctx, n.catId);
  if (n.kind === "fuzzy") return ctx.guideTo({ id: "txdupes" });
  if (n.kind === "cc") {
    const cat = budget.categories.find((c) => c.creditCardId === n.id.slice(3));
    if (cat) return startMove(ctx, { to: cat.id });
  }
  if (n.kind === "reconcile") {
    const id = n.id.split(":")[1];
    const card = (budget.creditCards || []).find((c) => c.id === id);
    const account = card || budget.accounts.find((a) => a.id === id);
    if (account) return ctx.guideTo({ id: "account", acc: account.id });
  }
  if (n.kind === "moneycheck") return ctx.guideTo({ id: "txlist", f: { ...blankTxFilters(), dateFrom: `${n.targetMonth}-01`, dateTo: `${n.targetMonth}-31` }, locked: true });
  if (n.kind === "merge") return ctx.guideTo({ id: "psug" });
  if (n.kind === "overspend") return openCover(ctx, n.targetMonth || String(n.id || "").split(":")[1] || monthKey());
  return ctx.guideAway(() => runAlertAction(ctx, n));
}

function txCard(ctx, { tx }) {
  const budget = ctx.budget();
  const payee = displayName(budget, tx.originalPayee || tx.payee) || "No payee";
  const account = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === tx.accountId)?.name;
  const ro = !!ctx.txReadOnly(tx);
  const open = h("button", { type: "button", class: "gd-more", text: "Open the whole transaction", onclick: () => openTx(ctx, tx) });
  const kids = [
    h("p", { class: "gd-kicker", text: [friendlyDate(tx.date), account].filter(Boolean).join(" · ") }),
    h("h1", { text: payee }),
    h("p", { class: "gd-big", text: amountLabel(budget, tx) }),
  ];
  if (ro) return [...kids, open];
  if (!tx.accountId) return [...kids, h("p", { class: "gd-say", text: "It has no account yet." }), btn("Pick an account", { block: true, onClick: () => openTx(ctx, tx) })];
  const name = budget.categories.find((c) => c.id === tx.categoryId)?.name || (tx.categoryId === RTA ? "Ready to Assign" : "");
  const save = (categoryId, op) => withUndo(ctx, "Saved", () => ctx.updateBudget((b) => applyDraft(b, { [tx.id]: { categoryId } }), { op }));
  if (name) kids.push(btn(`Approve ${name}`, { block: true, onClick: () => save(tx.categoryId, opApprove(budget, tx)) }));
  const available = availableIn(budget, (tx.date || todayKey()).slice(0, 7));
  const choices = withAvailable(catOptionsForAccount(budget, tx.accountId, [{ value: RTA, label: "Ready to Assign" }]).filter((o) => o.value), available);
  const options = orderCategoryOptions(budget, choices, { payee, cardPayment: seemsCardPayment(tx), available, usage: categoryUsage(budget) });
  const choose = (v) => {
    if (!v) return;
    if (v !== tx.categoryId && setTxCategory(ctx.budget(), tx.id, v) === ctx.budget()) {
      toast(isLocked(ctx.budget(), tx) ? "This transaction is reconciled. Open it and tap Unreconcile first." : FIXED_CATEGORY);
      return;
    }
    save(v, opCategorize(budget, tx, v === RTA ? null : v));
  };
  // The Approve button already offers the filled-in category.
  const usual = options.filter((o) => o.group?.startsWith("Used for ") && !(name && o.value === tx.categoryId)).slice(0, 3);
  if (usual.length) kids.push(h("div", { class: "gd-cats" }, ...usual.map((o) => h("button", { type: "button", text: o.label, onclick: () => choose(o.value) }))));
  kids.push(searchableSel({
    noKeyboard: true,
    value: "",
    placeholder: name ? "Choose a different category" : "Choose a category",
    heading: [h("div", { class: "ssel-head-cap", text: `Category for ${payee} ${amountLabel(budget, tx)}` })],
    options,
    onChange: choose,
  }));
  return [...kids, open];
}

/** A card with its hand-off lines: who asked and why on top, "Ask someone" or "send it back" underneath. */
function cardParts(ctx, item, repaint) {
  const ask = askToMe(ctx.budget(), item.key, myUserId(ctx.account));
  if (!ask) return [...cardBody(ctx, item), item.alert && canWait(item.alert) ? null : askLine(ctx, item.key, { cls: "gd-more", then: repaint })];
  return [
    h("p", { class: "gd-asks", text: ask.note ? `${ask.fromName} asks: “${ask.note}”` : `${ask.fromName} asks you to take care of this` }),
    ...cardBody(ctx, item),
    h("button", { type: "button", class: "gd-more", text: "I don’t know, send it back", onclick: () => { sendBack(ctx, ask); repaint(); } }),
  ];
}

function cardBody(ctx, item) {
  if (item.tx) return txCard(ctx, item);
  if (item.cat) {
    return [
      h("p", { class: "gd-kicker", text: `Overspent in ${monthLabel(item.month)}` }),
      h("h1", { text: item.cat.name }),
      h("p", { class: "gd-big warn", text: `${fmt(item.short)} over` }),
      ctx.readOnly() ? null : btn("Cover it", { block: true, onClick: () => openCover(ctx, item.month, undefined, item.cat.id) }),
    ];
  }
  const n = item.alert;
  return [
    n.tag ? h("p", { class: "gd-kicker", text: n.tag }) : null,
    h("h1", { text: n.title }),
    n.body ? h("p", { class: "gd-say", text: n.body }) : null,
    btn(n.action?.label || "Open", { block: true, onClick: () => alertRun(ctx, n) }),
  ];
}

function draggable(card, away) {
  let start = null, dx = 0, dragged = false;
  card.addEventListener("pointerdown", (e) => { start = { x: e.clientX, y: e.clientY }; dx = 0; dragged = false; });
  card.addEventListener("pointermove", (e) => {
    if (!start) return;
    dx = e.clientX - start.x;
    if (!dragged && (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(e.clientY - start.y))) return;
    if (!dragged) { dragged = true; try { card.setPointerCapture(e.pointerId); } catch { /* gone */ } }
    card.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`;
  });
  const end = (e) => {
    if (!start) return;
    start = null;
    if (!dragged) return;
    if (e.type === "pointerup" && Math.abs(dx) > SWIPE) away(Math.sign(dx));
    else card.style.transform = "";
  };
  card.addEventListener("pointerup", end);
  card.addEventListener("pointercancel", end);
  // The click that ends a drag must not press the button under the finger.
  card.addEventListener("click", (e) => { if (dragged) { e.preventDefault(); e.stopPropagation(); dragged = false; } }, true);
}

/** The stack of cards over the "all reviewed" words on the page behind them. `step` remembers what was set aside. */
export function reviewDeck(ctx, step, home) {
  const skipped = (step.skipped ||= new Set());
  const deck = h("div", { class: "gd-deck" });
  const paint = () => {
    const items = step.loading ? [] : reviewItems(ctx.budget(), step.focus, myUserId(ctx.account)).filter((i) => !skipped.has(i.key));
    const done = h("div", { class: `gd-done${items.length > 1 ? " under" : ""}` }, ...(step.loading
      ? [h("p", { text: step.wait || "Checking the bank…" })]
      : [h("p", { text: "You've reviewed all alerts." }), btn("Back to start", { onClick: home })]));
    if (!items.length) { deck.replaceChildren(done); return; }
    const item = items[0];
    const card = h("article", { class: "gd-card" }, ...cardParts(ctx, item, paint).filter(Boolean));
    const away = (dir) => {
      skipped.add(item.key);
      card.style.transition = "transform .25s ease-in, opacity .25s";
      card.style.transform = `translateX(${dir * 120}%) rotate(${dir * 8}deg)`;
      card.style.opacity = "0";
      setTimeout(paint, 240);
    };
    card.append(h("button", { type: "button", class: "gd-later", text: "Deal with it later", onclick: () => away(-1) }));
    draggable(card, away);
    deck.replaceChildren(done, card, h("p", { class: "gd-count", text: items.length > 1 ? `${items.length - 1} more after this. Swipe to set one aside.` : "Last one." }));
  };
  paint();
  return deck;
}
