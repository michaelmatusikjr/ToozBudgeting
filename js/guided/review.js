// Guided review deck.
import { h, btn, toast, searchableSel } from "../ui.js";
import { fmt, monthKey, monthLabel, todayKey, RTA } from "../util.js";
import { ccMismatches } from "../calc.js";
import { displayName, suggestionFor } from "../payees.js";
import { friendlyDate } from "../friendly.js";
import { isLocked, setTxCategory } from "../mutate.js";
import { opCategorize } from "../op.js";
import { needsApproval, collectReminders, canWait } from "../notify.js";
import { OVER, askByMe, askToMe, asksForMe, isOverKey } from "../asks.js";
import { myUserId } from "../spender.js";
import { askLine, sendBack } from "../views/asks.js";
import { withUndo } from "../views/budget/move.js";
import { openOverrun } from "../views/budget/overrun.js";
import { startCover } from "./cover.js";
import { overspent } from "./coverplan.js";
import { startMoneyMove } from "./movecard.js";
import { blankTxFilters } from "../views/transactions/filters.js";
import { FIXED_CATEGORY, accountSelectOptions, amountLabel, availableIn, catOptionsForAccount, withAvailable } from "../views/transactions/fields.js";
import { categoryUsage, orderCategoryOptions, seemsCardPayment } from "../views/transactions/catorder.js";
import { applyDraft } from "../views/transactions/reviewdraft.js";
import { bulkAccount } from "../views/transactions/bulk.js";
import { openPicker } from "../ui/picker.js";
import { runAlertAction } from "../app/panels.js";
import { howMany, orderItems, urgentFirst } from "./data.js";
import { payeeLink } from "./parts.js";

const SWIPE = 90; // px sideways that sends a card away
/** `mayEdit`, for a Spender: only what is asked of them, and their own transactions. */
export function reviewItems(budget, focus, me, mayEdit) {
  const txs = (budget.transactions || []).filter((t) => needsApproval(t) && (!mayEdit || mayEdit(t)))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map((tx) => ({ key: `tx:${tx.id}`, tx }));
  const short = overspent(budget, monthKey());
  const over = short.length ? [{ key: OVER, over: short }] : [];
  const alerts = collectReminders(budget, monthKey()).filter((n) => n.kind !== "unconfirmed" && n.kind !== "overspend")
    .map((n) => ({ key: n.id, alert: n }));
  // What I asked of someone else stays until it's done.
  const mine = asksForMe(budget, me).map((a) => (isOverKey(a.key) ? OVER : a.key));
  const rest = [...over, ...alerts].filter((i) => !mayEdit || mine.includes(i.key));
  return orderItems(urgentFirst([...txs, ...rest], mine), focus && isOverKey(focus) ? OVER : focus);
}

function alertRun(ctx, n) {
  const budget = ctx.budget();
  if (n.kind === "overrun") return openOverrun(ctx, n.catId);
  if (n.kind === "fuzzy") return ctx.guideTo({ id: "txdupes" });
  if (n.kind === "cc") {
    const cat = budget.categories.find((c) => c.creditCardId === n.id.slice(3));
    const m = ccMismatches(budget, monthKey()).find((x) => x.pay.id === cat?.id);
    if (cat) return startMoneyMove(ctx, { main: cat.id, dir: "from", need: m && m.owed - m.setAside });
  }
  if (n.kind === "reconcile") {
    const id = n.id.split(":")[1];
    const card = (budget.creditCards || []).find((c) => c.id === id);
    const account = card || budget.accounts.find((a) => a.id === id);
    if (account) return ctx.guideTo({ id: "account", acc: account.id });
  }
  if (n.kind === "moneycheck") return ctx.guideTo({ id: "txlist", f: { ...blankTxFilters(), dateFrom: `${n.targetMonth}-01`, dateTo: `${n.targetMonth}-31` }, locked: true });
  if (n.kind === "merge") return ctx.guideTo({ id: "psug" });
  return ctx.guideAway(() => runAlertAction(ctx, n));
}

function txCard(ctx, { tx }) {
  const budget = ctx.budget();
  const payee = displayName(budget, tx.originalPayee || tx.payee) || "No payee";
  const account = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === tx.accountId)?.name;
  const kids = [
    h("p", { class: "gd-kicker", text: [friendlyDate(tx.date), account].filter(Boolean).join(" · ") }),
    h("div", { class: "gd-line" }, h("h1", {}, payeeLink(payee)), h("p", { class: "gd-big", text: amountLabel(budget, tx) })),
  ];
  if (ctx.txReadOnly(tx)) return kids;
  if (!tx.accountId) return [...kids, h("p", { class: "gd-say", text: "It has no account yet." }), btn("Pick an account", { block: true, onClick: () => openPicker({ title: "Account", options: accountSelectOptions(budget).slice(1), onPick: (v) => withUndo(ctx, "Saved", () => bulkAccount(ctx, [tx.id], v)) }) })];
  const save = (categoryId, op) => withUndo(ctx, "Saved", () => ctx.updateBudget((b) => applyDraft(b, { [tx.id]: { categoryId } }), { op }));
  const available = availableIn(budget, (tx.date || todayKey()).slice(0, 7));
  const left = (id) => (id in available ? h("small", { class: available[id] < -0.005 ? "neg" : "", text: `${fmt(available[id])} left` }) : null);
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
  const suggested = options.find((o) => o.value === suggestionFor(budget, tx));
  const usual = options.filter((o) => o.group?.startsWith("Used for ") && o !== suggested).slice(0, suggested ? 2 : 3);
  const all = searchableSel({
    noKeyboard: true,
    value: "",
    placeholder: "All categories",
    heading: [h("div", { class: "ssel-head-cap", text: `Category for ${payee} ${amountLabel(budget, tx)}` })],
    options,
    onChange: choose,
  });
  const tile = (o, tag) => h("button", { type: "button", onclick: () => choose(o.value) }, tag ? h("small", { class: "gd-tag", text: tag }) : null, h("span", { text: o.label }), left(o.value));
  kids.push(h("div", { class: "gd-tiles" },
    suggested ? tile(suggested, "Suggested") : null,
    ...usual.map((o) => tile(o)),
    all));
  return kids;
}

/** A card with its hand-off lines: who asked and why on top, "Ask someone" or "send it back" underneath. */
function cardParts(ctx, item, repaint) {
  const budget = ctx.budget(), me = myUserId(ctx.account);
  // Overspending is one card, whichever part of it was asked about.
  const asks = item.over ? asksForMe(budget, me).filter((a) => isOverKey(a.key)) : [askToMe(budget, item.key, me)].filter(Boolean);
  const key = item.over ? (budget.asks || []).find((a) => isOverKey(a.key) && askByMe(budget, a.key, me) === a)?.key || OVER : item.key;
  const details = item.tx ? h("button", { type: "button", class: "gd-key", text: "Details", onclick: () => ctx.guideTo({ id: "tx", tx: item.tx.id }) }) : null;
  const hand = asks.length
    ? h("button", { type: "button", class: "gd-key", text: "Send it back", onclick: () => { asks.forEach((a) => sendBack(ctx, a)); repaint(); } })
    : item.alert && canWait(item.alert) ? null : askLine(ctx, key, { cls: "gd-key", then: repaint });
  // "Ask someone" is a key in the row; "Asked Sam" and "sent this back" are lines above it.
  const line = hand && hand.tagName !== "BUTTON";
  return [
    ...asks.map((ask) => {
      const about = ask.target?.cat?.name;
      return h("p", { class: "gd-asks", text: ask.note ? `${ask.fromName} asks${about ? ` about ${about}` : ""}: “${ask.note}”` : `${ask.fromName} asks you to take care of ${about || "this"}` });
    }),
    ...cardBody(ctx, item),
    line ? hand : null,
    h("div", { class: "gd-keys" }, details, line ? null : hand),
  ];
}

function cardBody(ctx, item) {
  if (item.tx) return txCard(ctx, item);
  if (item.over) {
    const nameOf = (o) => ctx.budget().categories.find((c) => c.id === o.id)?.name || "";
    const since = (o) => (o.since === monthKey() ? "This month" : `Since ${monthLabel(o.since).replace(` ${monthKey().slice(0, 4)}`, "")}`);
    const [first] = item.over;
    const many = item.over.length > 1;
    return [
      h("p", { class: "gd-kicker", text: "Overspent" }),
      h("h1", { text: many ? `${item.over.length} categories` : nameOf(first) }),
      h("p", { class: "gd-big warn", text: `${fmt(item.over.reduce((n, o) => n + o.need, 0))} over` }),
      many ? h("div", { class: "gd-overs" }, ...item.over.map((o) => h("div", {}, h("span", {}, h("b", { text: nameOf(o) }), h("small", { text: since(o) })), h("b", { text: fmt(o.need) }))))
        : h("p", { class: "gd-say", text: since(first) }),
      ctx.readOnly() ? null : btn("Cover it", { block: true, onClick: () => startCover(ctx) }),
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

const reviewNow = (ctx, step) => {
  const items = reviewItems(ctx.budget(), step.focus, myUserId(ctx.account), ctx.readOnly() && ctx.mayEdit);
  const only = isOverKey(step.focus) ? OVER : step.focus;
  return step.only ? items.filter((i) => i.key === only) : items;
};
/** A step opened for one item is over once that item is dealt with. */
export const reviewOver = (ctx, step) => !!step.only && !reviewNow(ctx, step).length;

/** The stack of cards over the "all reviewed" words on the page behind them. `step` remembers what was set aside. */
export function reviewDeck(ctx, step, home) {
  const skipped = (step.skipped ||= new Set());
  const deck = h("div", { class: "gd-deck" });
  const paint = () => {
    const all = step.loading ? [] : reviewNow(ctx, step);
    const items = all.filter((i) => !skipped.has(i.key));
    const done = h("div", { class: `gd-done${items.length > 1 ? " under" : ""}` }, ...(step.loading
      ? [h("p", { text: step.wait || "Checking the bank…" })]
      : [h("p", { text: all.length ? `${all.length} saved for later.` : "You've reviewed all alerts." }), btn("Back to start", { onClick: home })]));
    if (!items.length && step.only) { ctx.guideBack(); return; }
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
    card.querySelector(".gd-keys").append(h("button", { type: "button", class: "gd-key", text: "Later", onclick: () => away(-1) }));
    draggable(card, away);
    deck.replaceChildren(...(step.only ? [card] : [done, card, h("p", { class: "gd-count", text: items.length > 1 ? `${howMany(items)}. Swipe to set one aside.` : "Last one." })]));
  };
  paint();
  return deck;
}
